// POST /api/webhooks/stripe
// Stripe calls this after a payment succeeds or fails. Card bookings become
// "paid" here (server/payments.js); /api/cron catches any payment this webhook misses.
import { stripe, supabase } from '../../server/clients.js';
import { confirmPayment, UNPAID } from '../../server/payments.js';
import { isAuthorized } from '../../server/holds.js';
import { sendCancellationEmails } from '../../server/emails.js';
import { siteOrigin } from '../../server/links.js';
import { commissionFor, rideRefundShare } from '../../server/partners.js';
import { stampRefund } from '../../server/report.js';

export async function POST(request) {
  const signature = request.headers.get('stripe-signature');
  if (!signature || !process.env.STRIPE_WEBHOOK_SECRET) {
    return new Response('Missing Stripe signature or webhook secret', { status: 400 });
  }

  let event;
  try {
    const rawBody = await request.text(); // raw body is required for signature checks
    event = stripe.webhooks.constructEvent(rawBody, signature, process.env.STRIPE_WEBHOOK_SECRET);
  } catch (err) {
    console.error('Webhook signature verification failed:', err.message);
    return new Response(`Webhook Error: ${err.message}`, { status: 400 });
  }

  // Refunds made in the Stripe dashboard: update the booking and its partner commission
  if (event.type === 'charge.refunded') {
    try {
      await handleRefund(event.data.object);
    } catch (err) {
      console.error('Refund processing error:', err);
      return new Response('Webhook handler failed', { status: 500 });
    }
    return Response.json({ received: true });
  }

  const intent = event.data.object;
  const bookingId = intent?.metadata?.bookingId;
  if (!bookingId) return Response.json({ received: true, ignored: 'no bookingId' });

  try {
    // A deposit hold counts as paid once the card is authorized (server/holds.js)
    if (event.type === 'payment_intent.succeeded' || (event.type === 'payment_intent.amount_capturable_updated' && isAuthorized(intent))) {
      await confirmPayment(bookingId, intent.id, siteOrigin(request)); // Stripe retries if this throws
    }

    if (event.type === 'payment_intent.payment_failed' || event.type === 'payment_intent.canceled') {
      await supabase
        .from('bookings')
        .update({ payment_status: event.type === 'payment_intent.canceled' ? 'canceled' : 'payment_failed' })
        .eq('id', bookingId)
        .in('payment_status', UNPAID);
    }
  } catch (err) {
    console.error('Webhook processing error:', err);
    return new Response('Webhook handler failed', { status: 500 });
  }

  return Response.json({ received: true });
}

async function handleRefund(charge) {
  const { data: booking } = await supabase.from('bookings').select('*').eq('payment_intent_id', charge.payment_intent).maybeSingle();
  if (!booking) return;
  const refunded = charge.amount_refunded / 100;
  const previouslyRefunded = Number(booking.amount_refunded || 0);
  const fullRefund = charge.refunded || charge.amount_refunded >= charge.amount;
  const update = { amount_refunded: refunded };
  if (fullRefund) update.payment_status = 'refunded';
  if (booking.commission_percent != null) {
    update.commission_amount = fullRefund || booking.payment_status === 'canceled' ? 0 : commissionFor(booking.base_subtotal, booking.commission_percent, rideRefundShare(booking, refunded));
  }
  await supabase.from('bookings').update(update).eq('id', booking.id);

  // Tell the customer and staff only when the refunded amount went up: retries don't resend, and refunds made
  // in the portal are recorded before Stripe is called (their email is sent there).
  const newlyRefunded = Math.round((refunded - previouslyRefunded) * 100) / 100;
  if (newlyRefunded > 0) {
    await stampRefund(booking.id);
    await sendCancellationEmails({ ...booking, ...update }, {
      kind: fullRefund ? 'refunded' : 'partial_refund',
      refundAmount: newlyRefunded,
      totalRefunded: refunded
    }).catch((e) => console.error('Refund email failed:', e));
  }
  if (booking.payout_id) console.warn(`Booking ${booking.id} was refunded after its partner commission was paid out`);
}
