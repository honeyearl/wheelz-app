// Late return charges. Collected from the deposit first, then the card saved at checkout, then cash.
import { stripe, supabase } from './clients.js';
import { getCatalog, TAXES } from './catalog.js';
import { loadFor } from './cancellations.js';
import { depositHeld } from '../shared/pricing.js';
import { lateMinutes, lateRate, lateCharge, lateOwed } from '../shared/late.js';
import { actor } from './actor.js';

const round2 = (n) => Math.round(n * 100) / 100;
const N = (v) => Number(v || 0);
const idOf = (x) => (typeof x === 'string' ? x : x?.id);
const isMissingColumn = (e) => e?.code === '42703' || e?.code === 'PGRST204' || /column .* does not exist|could not find the .* column/i.test(e?.message || '');
const NEEDS_SQL = 'The late charge was not saved. The database needs an update first: re-run supabase/schema.sql in Supabase.';

/** What late time costs on this booking: { rate, quantity, tax1, tax2 }, or null when it is not a rental. */
export function lateQuote(b, offerings) {
  if (b.offering_type !== 'duration_rental') return null;
  const offering = offerings.find((o) => o.id === b.offering_id);
  const rate = lateRate(b, offering);
  if (!(rate > 0)) return null;
  const taxed = offering ? offering.taxable !== false : N(b.tax1_amount) + N(b.tax2_amount) > 0;
  return { rate, quantity: Number(b.quantity) || 1, tax1: taxed ? TAXES.tax1.ratePercent : 0, tax2: taxed ? TAXES.tax2.ratePercent : 0 };
}

/** The late charge as the portal shows it. */
export const mapLate = (b) =>
  b.late_at && b.late
    ? {
        minutes: N(b.late.minutes), billed: N(b.late.billed), rate: N(b.late.rate), charge: N(b.late.charge), tax: round2(N(b.late.tax1) + N(b.late.tax2)), total: N(b.late.total),
        deposit: N(b.late.deposit), card: N(b.late.card), cash: N(b.late.cash), owed: lateOwed(b.late), cardError: b.late.cardError || null, by: b.late.by || null, at: b.late_at
      }
    : null;

/** Charges the card saved at checkout. Returns { card, intentId } or { cardError }; never throws. */
async function chargeSavedCard(b, amount, user) {
  let open = null;
  let cardError = 'The saved card could not be charged.';
  try {
    const first = await stripe.paymentIntents.retrieve(b.payment_intent_id);
    if (!first.customer || !first.payment_method) return { cardError: 'No card was saved for this booking.' };
    const intent = await stripe.paymentIntents.create(
      {
        amount: Math.round(amount * 100),
        currency: 'usd',
        customer: idOf(first.customer),
        payment_method: idOf(first.payment_method),
        off_session: true,
        confirm: true,
        receipt_email: b.guest_email,
        description: `Late return — ${b.id}`,
        metadata: { lateFor: b.id, by: actor(user) } // no bookingId: the webhook must not take this for the booking's own payment
      },
      { idempotencyKey: `late-${b.id}` }
    );
    if (intent.status === 'succeeded') return { card: amount, intentId: intent.id };
    open = intent.id;
  } catch (err) {
    console.error(`Late charge on the card failed for ${b.id}:`, err.message);
    open = err.payment_intent?.id || err.raw?.payment_intent?.id || null;
    if (err.type === 'StripeCardError') cardError = err.message || 'The card was declined.';
    else if (err.type !== 'StripeInvalidRequestError') return { cardError: 'Stripe did not answer. Check Stripe for this charge before taking cash.' };
  }
  if (open) await stripe.paymentIntents.cancel(open).catch(() => {});
  return { cardError };
}

/**
 * Records a late charge on a returned booking and collects what the deposit does not cover from the saved card.
 * The deposit part is taken when the deposit is settled (server/returns.js keeps it back).
 * Returns { late } or { lateFailed: message }.
 */
export async function chargeLate(user, b, minutes, at = new Date().toISOString()) {
  const quote = lateQuote(b, (await getCatalog()).offerings);
  const charge = lateCharge(quote, minutes);
  if (!charge) return { lateFailed: 'No late charge applies to this booking.' };
  const held = b.deposit_returned_at ? 0 : depositHeld({ paid: b.payment_status === 'paid', deposit: N(b.refundable_fees_total), refunded: N(b.amount_refunded) });
  const deposit = round2(Math.min(charge.total, held));
  const late = { minutes: lateMinutes(b, at), ...charge, rate: quote.rate, deposit, card: 0, cash: 0, by: actor(user) };

  // Recorded first, so it can never be charged twice
  const { data, error } = await supabase.from('bookings').update({ late, late_at: at }).eq('id', b.id).is('late_at', null).select();
  if (error) {
    if (isMissingColumn(error)) return { lateFailed: NEEDS_SQL };
    throw error;
  }
  if (!data?.length) return { lateFailed: 'A late charge was already recorded for this booking.' };

  const rest = round2(charge.total - deposit);
  if (rest > 0 && b.payment_method !== 'cash' && b.payment_intent_id) {
    Object.assign(late, await chargeSavedCard(b, rest, user));
    const { error: saveError } = await supabase.from('bookings').update({ late }).eq('id', b.id);
    if (saveError) console.error(`Late charge result not saved for ${b.id}:`, saveError.message, JSON.stringify(late));
  }
  return { late: mapLate({ late, late_at: at }) };
}

export const lateActions = {
  /** Staff took the rest of a late charge in cash. */
  async lateCash(user, body) {
    const b = await loadFor(user, body.bookingId);
    if (!b) return { status: 404, error: 'Booking not found' };
    const owed = lateOwed(b.late_at ? b.late : null);
    if (!(owed > 0)) return { status: 409, error: 'Nothing is owed on this late charge. Refresh the page.' };
    const late = { ...b.late, cash: round2(N(b.late.cash) + owed), cashBy: actor(user), cashAt: new Date().toISOString() };
    const { data, error } = await supabase.from('bookings').update({ late }).eq('id', b.id).eq('late_at', b.late_at).select();
    if (error) throw error;
    if (!data?.length) return { status: 409, error: 'This booking was just changed by someone else. Refresh the page.' };
    return { patch: { id: b.id, late: mapLate({ late, late_at: b.late_at }) } };
  }
};
