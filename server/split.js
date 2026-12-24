// Operator shares. An operator with a share (Team tab) earns that % of their own sales:
// before tax, after refunds and card fees. Fees such as damage waivers stay with Wheelz unless they are split too.
import { stripe, supabase } from './clients.js';
import { isMissingTable } from './operators.js';
import { rideRefundShare } from './partners.js';

const r2 = (n) => Math.round(n * 100) / 100;

/** Sales, tax and fees (deposits given back are left out) for a report row. A canceled booking counts only what was really kept. */
export function amounts(b) {
  const price = Number(b.base_subtotal);
  const stateIvu = Number(b.tax1_amount);
  const municipalIvu = Number(b.tax2_amount);
  const fees = Number(b.refundable_fees_total || 0) + Number(b.non_refundable_fees_total || 0);
  if (b.payment_status !== 'canceled') return { price, stateIvu, municipalIvu, fees: fees - Number(b.deposit_returned || 0) };
  const kept = Number(b.total_amount) - Number(b.amount_refunded || 0);
  const ride = price + stateIvu + municipalIvu;
  return kept + 0.009 >= ride ? { price, stateIvu, municipalIvu, fees: r2(kept - ride) } : { price: 0, stateIvu: 0, municipalIvu: 0, fees: r2(kept) };
}

/** What Stripe kept on each card payment. Looked up once, then saved on the booking. */
async function cardFees(rows) {
  const todo = rows.filter((b) => b.payment_intent_id && b.paid_at && b.stripe_fee == null).slice(0, 100);
  for (let i = 0; i < todo.length; i += 10) {
    await Promise.all(todo.slice(i, i + 10).map(async (b) => {
      try {
        const intent = await stripe.paymentIntents.retrieve(b.payment_intent_id, { expand: ['latest_charge.balance_transaction'] });
        const cents = intent.latest_charge?.balance_transaction?.fee;
        if (!Number.isFinite(cents)) return;
        b.stripe_fee = cents / 100;
        await supabase.from('bookings').update({ stripe_fee: b.stripe_fee }).eq('id', b.id);
      } catch (err) {
        console.warn(`Card fee lookup failed for ${b.id}:`, err.message);
      }
    }));
  }
}

/** One line per operator with a share, for the bookings given (a report period). */
export async function splits(rows, offerings) {
  const { data: ops, error } = await supabase.from('operators').select('code, name, share, fees_split').gt('share', 0).order('name', { ascending: true });
  if (error) {
    if (isMissingTable(error)) return [];
    throw error;
  }
  // Rides shared with another company (the two-town tour) are left out
  const runBy = (b) => {
    const o = offerings.find((x) => x.id === b.offering_id);
    return o ? o.operatorCode : b.operator_codes?.length === 1 ? b.operator_codes[0] : null;
  };
  const mine = ops.map((op) => rows.filter((b) => b.paid_at && runBy(b) === op.code));
  await cardFees(mine.flat());
  return ops.map((op, i) => {
    const t = { bookings: 0, sales: 0, cardFees: 0, fees: 0, unknown: 0 };
    for (const b of mine[i]) {
      const kept = b.payment_status === 'refunded' ? { price: 0, fees: 0 } : amounts(b);
      const share = b.payment_status === 'paid' ? 1 - rideRefundShare(b, Number(b.amount_refunded || 0)) : 1;
      t.bookings += 1;
      t.sales += kept.price * share;
      t.fees += Math.min(Number(b.non_refundable_fees_total || 0), Math.max(0, kept.fees)) * share;
      t.cardFees += Number(b.stripe_fee || 0);
      if (b.payment_intent_id && b.stripe_fee == null) t.unknown += 1;
    }
    const pool = r2(t.sales - t.cardFees + (op.fees_split ? t.fees : 0));
    const theirs = r2((pool * Number(op.share)) / 100);
    return {
      code: op.code, name: op.name, share: Number(op.share), feesSplit: op.fees_split, bookings: t.bookings,
      sales: r2(t.sales), cardFees: r2(t.cardFees), fees: r2(t.fees), pool, theirs, ours: r2(pool - theirs + (op.fees_split ? 0 : t.fees)), unknown: t.unknown
    };
  });
}
