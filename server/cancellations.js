// Canceling bookings from the portal. Nothing is ever deleted: the record keeps who, why and how much was refunded.
import { stripe, supabase } from './clients.js';
import { sendCancellationEmails, sendCancelRequestEmail, sendCancelDeclinedEmail } from './emails.js';
import { siteOrigin } from './links.js';
import { runs } from './operators.js';
import { owns } from './catalog.js';
import { refundFor } from '../shared/pricing.js';

const round2 = (n) => Math.round(n * 100) / 100;
const text = (v) => String(v || '').trim().slice(0, 500);

const refundAmountFor = (b, choice) =>
  refundFor({ total: Number(b.total_amount), refunded: Number(b.amount_refunded || 0), fees: Number(b.non_refundable_fees_total || 0) }, choice);

/** A booking this user is allowed to touch, or null. */
export async function loadFor(user, bookingId) {
  let q = supabase.from('bookings').select('*').eq('id', String(bookingId || ''));
  if (user.operatorCode) q = q.contains('operator_codes', [user.operatorCode]);
  const { data, error } = await q.maybeSingle();
  if (error) throw error;
  return data;
}

const SHARED = { status: 403, error: 'This booking is shared with another company. Ask an admin.' };

export const cancelActions = {
  // Admins, and operators for their own bookings: cancel a paid booking and choose the refund
  async cancelPaidBooking(user, body) {
    if (!runs(user)) return { status: 403, error: 'Staff send a cancellation request instead.' };
    const b = await loadFor(user, body.bookingId);
    if (!b) return { status: 404, error: 'Booking not found' };
    if (!(await owns(user, b))) return SHARED;
    if (b.payment_status !== 'paid') return { status: 409, error: 'This booking is no longer active. Refresh the page.' };
    const refund = refundAmountFor(b, body.refund);
    if (refund === null) return { status: 400, error: 'Pick a refund option.' };
    if (Math.abs(refund - Number(body.expectedRefund)) > 0.009) return { status: 409, error: 'The refund amount changed. Refresh and try again.' };
    const isCard = b.payment_method !== 'cash';
    if (isCard && refund > 0 && !b.payment_intent_id) return { status: 409, error: 'No Stripe payment is linked to this booking.' };

    // 1. Record the cancellation first (only one person can win), so the Stripe webhook sees it and stays quiet
    const before = Number(b.amount_refunded || 0);
    const total = round2(before + refund);
    const status = total >= Number(b.total_amount) - 0.009 ? 'refunded' : 'canceled';
    const { data: canceled, error } = await supabase
      .from('bookings')
      .update({
        payment_status: status, amount_refunded: total, canceled_by: user.email, cancel_reason: text(body.reason) || null,
        ...(b.commission_amount == null ? {} : { commission_amount: 0 })
      })
      .eq('id', b.id).eq('payment_status', 'paid').select().maybeSingle();
    if (error) throw error;
    if (!canceled) return { status: 409, error: 'This booking was just changed by someone else. Refresh the page.' };

    // 2. Refund the card. If Stripe says no, put the booking back exactly as it was.
    if (isCard && refund > 0) {
      try {
        await stripe.refunds.create(
          { payment_intent: b.payment_intent_id, amount: Math.round(refund * 100), reason: 'requested_by_customer', metadata: { bookingId: b.id, canceledBy: user.email } },
          { idempotencyKey: `cancel-${b.id}-${Math.round(before * 100)}-${Math.round(refund * 100)}` }
        );
      } catch (err) {
        console.error(`Refund failed for ${b.id}:`, err);
        // A lost connection can hide a refund that went through, so ask Stripe before undoing anything
        const done = await refundWentThrough(b, total);
        if (done === null) return { status: 502, error: 'Stripe did not answer. The booking is canceled here; check the payment in Stripe to confirm the refund.' };
        if (!done) {
          await supabase
            .from('bookings')
            .update({ payment_status: 'paid', amount_refunded: before, canceled_by: null, cancel_reason: null, commission_amount: b.commission_amount ?? null })
            .eq('id', b.id);
          return { status: 502, error: `Stripe could not refund this payment, so the booking is still active. ${err.message || ''}`.trim() };
        }
      }
    }
    await sendCancellationEmails(canceled, { kind: status === 'refunded' ? 'refunded' : 'canceled_paid', refundAmount: refund, totalRefunded: total, by: user.email, reason: text(body.reason) })
      .catch((e) => console.error('Cancellation email failed:', e));
    if (b.payout_id) console.warn(`Booking ${b.id} was canceled after its partner commission was paid out`);
    return { canceled: { id: b.id, paymentStatus: status, amountRefunded: total, canceledBy: user.email, cancelRequestedBy: null } };
  },

  // Staff: ask their operator (or an admin) to cancel a paid booking
  async requestCancel(user, body, request) {
    const note = text(body.note);
    if (note.length < 3) return { status: 400, error: 'Add a short reason.' };
    const b = await loadFor(user, body.bookingId);
    if (!b) return { status: 404, error: 'Booking not found' };
    if (b.payment_status !== 'paid') return { status: 409, error: 'This booking is no longer active.' };
    if (b.cancel_requested_by) return { status: 409, error: 'A cancellation was already requested for this booking.' };
    const fields = { cancel_requested_by: user.email, cancel_requested_at: new Date().toISOString(), cancel_request_note: note };
    const { error } = await supabase.from('bookings').update(fields).eq('id', b.id);
    if (error) throw error;
    await sendCancelRequestEmail({ booking: { ...b, ...fields }, operatorCode: (await owns(user, b)) ? user.operatorCode : null, origin: siteOrigin(request) }).catch((e) => console.error('Cancel request email failed:', e));
    return { cancelRequest: { id: b.id, cancelRequestedBy: user.email, cancelRequestNote: note } };
  },

  async declineCancel(user, body) {
    if (!runs(user)) return { status: 403, error: 'Only admins and operators can review cancellation requests.' };
    const b = await loadFor(user, body.bookingId);
    if (!b?.cancel_requested_by) return { status: 404, error: 'No open request for this booking.' };
    if (!(await owns(user, b))) return SHARED;
    const { error } = await supabase.from('bookings').update({ cancel_requested_by: null, cancel_requested_at: null, cancel_request_note: null }).eq('id', b.id);
    if (error) throw error;
    await sendCancelDeclinedEmail({ booking: b, to: b.cancel_requested_by, note: text(body.note), by: user.email }).catch((e) => console.error('Decline email failed:', e));
    return { cancelRequest: { id: b.id, cancelRequestedBy: null, cancelRequestNote: null } };
  }
};

/** true / false, or null when Stripe can't be reached. */
export async function refundWentThrough(b, expectedTotal) {
  try {
    const { data } = await stripe.refunds.list({ payment_intent: b.payment_intent_id, limit: 100 });
    const refunded = data.filter((r) => r.status !== 'failed' && r.status !== 'canceled').reduce((s, r) => s + r.amount, 0);
    return refunded >= Math.round(expectedTotal * 100);
  } catch {
    return null;
  }
}
