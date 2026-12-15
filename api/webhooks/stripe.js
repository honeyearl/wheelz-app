// POST /api/webhooks/stripe
// Stripe calls this after a payment succeeds or fails. This is the ONLY place a
// booking becomes "paid" and the only place confirmation emails are sent.
import { stripe, supabase } from '../../server/clients.js';
import crypto from 'node:crypto';
import { sendConfirmationEmails } from '../../server/emails.js';
import { siteOrigin } from '../../server/links.js';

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

  const intent = event.data.object;
  const bookingId = intent?.metadata?.bookingId;
  if (!bookingId) return Response.json({ received: true, ignored: 'no bookingId' });

  try {
    if (event.type === 'payment_intent.succeeded') {
      // Mark paid (safe to run more than once — Stripe can retry webhooks)
      const { data: booking, error } = await supabase
        .from('bookings')
        .update({ payment_status: 'paid', paid_at: new Date().toISOString() })
        .eq('id', bookingId)
        .eq('payment_intent_id', intent.id)
        .select()
        .single();
      if (error || !booking) throw new Error(`Booking ${bookingId} not found: ${error?.message}`);

      // Send emails once. If Resend fails we return 500 so Stripe retries later.
      if (!booking.confirmation_email_sent_at) {
        if (!booking.waiver_token) {
          // Bookings made before waivers existed get a waiver link now
          booking.waiver_token = crypto.randomBytes(18).toString('base64url');
          await supabase.from('bookings').update({ waiver_token: booking.waiver_token }).eq('id', bookingId);
        }
        const sent = await sendConfirmationEmails(booking, siteOrigin(request));
        if (sent) {
          await supabase
            .from('bookings')
            .update({ confirmation_email_sent_at: new Date().toISOString() })
            .eq('id', bookingId);
        }
      }
    }

    if (event.type === 'payment_intent.payment_failed' || event.type === 'payment_intent.canceled') {
      await supabase
        .from('bookings')
        .update({ payment_status: event.type === 'payment_intent.canceled' ? 'canceled' : 'payment_failed' })
        .eq('id', bookingId)
        .neq('payment_status', 'paid');
    }
  } catch (err) {
    console.error('Webhook processing error:', err);
    return new Response('Webhook handler failed', { status: 500 });
  }

  return Response.json({ received: true });
}
