// Marking card bookings paid. Used by the Stripe webhook and by the safety check that
// catches payments whose webhook never arrived.
import crypto from 'node:crypto';
import { stripe, supabase } from './clients.js';
import { sendConfirmationEmails } from './emails.js';
import { bookingEndDate, todayInPR } from './partners.js';
import { isAuthorized } from './holds.js';

export const UNPAID = ['pending_payment', 'payment_failed'];

/** Safe to run more than once: a canceled or refunded booking is never reopened and emails go out once. */
export async function confirmPayment(bookingId, intentId, origin) {
  const { data: found, error } = await supabase.from('bookings').select('*').eq('id', bookingId).eq('payment_intent_id', intentId).maybeSingle();
  if (error || !found) throw new Error(`Booking ${bookingId} not found: ${error?.message || 'no match'}`);

  let booking = found;
  const open = UNPAID.includes(found.payment_status) || (found.payment_status === 'canceled' && !found.canceled_by);
  if (open) {
    const { data, error: updateError } = await supabase
      .from('bookings')
      .update({ payment_status: 'paid', paid_at: new Date().toISOString() })
      .eq('id', bookingId)
      .eq('payment_status', found.payment_status)
      .select()
      .maybeSingle();
    if (updateError) throw updateError;
    if (!data) return false; // someone else just updated it
    booking = data;
  } else if (found.payment_status !== 'paid') {
    return false;
  }

  // If Resend fails this throws, so Stripe retries later. Rides already over don't get a "you're booked" email.
  if (!booking.confirmation_email_sent_at && bookingEndDate(booking) >= todayInPR()) {
    if (!booking.waiver_token) {
      booking.waiver_token = crypto.randomBytes(18).toString('base64url');
      await supabase.from('bookings').update({ waiver_token: booking.waiver_token }).eq('id', bookingId);
    }
    if (await sendConfirmationEmails(booking, origin)) {
      await supabase.from('bookings').update({ confirmation_email_sent_at: new Date().toISOString() }).eq('id', bookingId);
    }
  }
  return open;
}

/** Asks Stripe about unpaid checkouts from the last `days` days and confirms the ones that were really paid. */
export async function catchMissedPayments(origin, days = 3) {
  const { data, error } = await supabase
    .from('bookings')
    .select('id, payment_intent_id, created_at')
    .in('payment_status', UNPAID)
    .not('payment_intent_id', 'is', null)
    .gte('created_at', new Date(Date.now() - days * 86400000).toISOString())
    .lte('created_at', new Date(Date.now() - 5 * 60000).toISOString())
    .order('created_at', { ascending: false })
    .limit(200);
  if (error) throw error;
  const fixed = [];
  let failed = 0;
  for (let i = 0; i < data.length; i += 10) {
    await Promise.all(
      data.slice(i, i + 10).map(async (b) => {
        try {
          const intent = await stripe.paymentIntents.retrieve(b.payment_intent_id);
          if ((intent.status === 'succeeded' || isAuthorized(intent)) && (await confirmPayment(b.id, intent.id, origin))) fixed.push(b.id);
        } catch (err) {
          failed += 1; // e.g. a test-mode payment checked with a live key
          console.warn(`Payment check failed for ${b.id}:`, err.message);
        }
      })
    );
  }
  return { checked: data.length, fixed, failed };
}
