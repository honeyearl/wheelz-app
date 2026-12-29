// Security deposits as card holds. A card booking with a deposit is authorized, not charged:
// the money is taken once, at return or cancellation, for what is really kept. Stripe charges
// its fee on that amount only. Bookings that cannot be held are charged and refunded as before.
import { stripe, supabase } from './clients.js';
import { wallMs, nowWall } from '../shared/schedule.js';

const DAY = 86400000;
const HOLD_DAYS = 5;           // a hold lasts about 7 days, so longer waits are charged up front
const CAPTURE_MARGIN = DAY;    // an unsettled hold is charged in full this long before it expires
const cents = (n) => Math.round(Number(n) * 100);

/** True when the deposit can sit as a hold until the ride is over. */
export function holdsDeposit(quote, now = nowWall()) {
  if (!(quote.refundableTotal > 0)) return false;
  const s = quote.schedule;
  const end = s.dropoff_date ? wallMs(s.dropoff_date, s.dropoff_time) : wallMs(s.leg2_date || s.booking_date, null) + DAY;
  return end - now <= HOLD_DAYS * DAY;
}

/** Card settings for a checkout: a deposit hold, a card saved for late return charges, or both. */
export const cardOptions = ({ hold, save }) =>
  hold || save ? { payment_method_options: { card: { ...(hold ? { capture_method: 'manual' } : {}), ...(save ? { setup_future_usage: 'off_session' } : {}) } } } : {};

/** A hold placed by the customer counts as paid. */
export const isAuthorized = (intent) => intent.status === 'requires_capture' && intent.amount_capturable >= intent.amount;

/**
 * Gives money back on a card booking. `totalRefunded` is everything returned so far, this time included.
 * Held payment: takes only what is kept and releases the rest (no refund, no fee on it).
 * Charged payment: refunds `refund` as before.
 */
export async function returnMoney(b, { refund, totalRefunded, key, metadata }) {
  if (!(refund > 0) && !(Number(b.refundable_fees_total) > 0)) return 'none'; // no deposit = never a hold: Stripe isn't needed, as before
  const intent = await stripe.paymentIntents.retrieve(b.payment_intent_id);
  if (intent.status === 'requires_capture') {
    const keep = Math.min(intent.amount_capturable, cents(b.total_amount) - cents(totalRefunded));
    if (keep <= 0) await stripe.paymentIntents.cancel(intent.id);
    else await stripe.paymentIntents.capture(intent.id, { amount_to_capture: keep }); // no fixed key: a failed try must not block the next one
    return 'released';
  }
  if (!(refund > 0)) return 'none';
  await stripe.refunds.create(
    { payment_intent: b.payment_intent_id, amount: cents(refund), reason: 'requested_by_customer', metadata },
    { idempotencyKey: key }
  );
  return 'refunded';
}

/** After a Stripe error: did the money go back anyway? true / false, or null when Stripe can't be reached. */
export async function moneyReturned(b, expectedTotal) {
  try {
    const intent = await stripe.paymentIntents.retrieve(b.payment_intent_id);
    if (intent.status === 'requires_capture') return false;
    if (intent.status === 'canceled') return true;
    const released = intent.status === 'succeeded' ? Math.max(0, intent.amount - intent.amount_received) : 0;
    const { data } = await stripe.refunds.list({ payment_intent: b.payment_intent_id, limit: 100 });
    const refunded = data.filter((r) => r.status !== 'failed' && r.status !== 'canceled').reduce((s, r) => s + r.amount, 0);
    return released + refunded >= cents(expectedTotal);
  } catch {
    return null;
  }
}

/** Holds about to expire with the deposit still open are charged in full, so the payment is never lost. */
export async function captureExpiringHolds(now = Date.now()) {
  const { data, error } = await supabase
    .from('bookings')
    .select('id, payment_intent_id, paid_at')
    .eq('payment_status', 'paid')
    .not('payment_intent_id', 'is', null)
    .gt('refundable_fees_total', 0)
    .is('deposit_returned_at', null)
    .gte('paid_at', new Date(now - 9 * DAY).toISOString())
    .lte('paid_at', new Date(now - 2 * DAY).toISOString())
    .limit(200);
  if (error) throw error;
  const captured = [];
  let failed = 0;
  for (const b of data) {
    try {
      const intent = await stripe.paymentIntents.retrieve(b.payment_intent_id, { expand: ['latest_charge'] });
      if (intent.status !== 'requires_capture') continue;
      const until = intent.latest_charge?.payment_method_details?.card?.capture_before;
      const deadline = until ? until * 1000 : new Date(b.paid_at).getTime() + 4 * DAY;
      if (deadline - now > CAPTURE_MARGIN) continue;
      await stripe.paymentIntents.capture(intent.id);
      captured.push(b.id);
    } catch (err) {
      failed += 1;
      console.error(`Hold capture failed for ${b.id}:`, err.message);
    }
  }
  return { checked: data.length, captured, failed };
}
