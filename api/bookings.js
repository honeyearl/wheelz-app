// POST /api/bookings
// Validates the selection, prices it on the server, holds the seats, creates a
// Stripe PaymentIntent, and returns its clientSecret to the browser.
// Emails are NOT sent here — they go out from the Stripe webhook once payment succeeds.
import crypto from 'node:crypto';
import { stripe, supabase } from '../server/clients.js';
import { buildQuote, BookingError } from '../server/pricing.js';
import { assertCapacity } from '../server/capacity.js';
import { getCatalog, cashEnabled } from '../server/catalog.js';
import { sendConfirmationEmails } from '../server/emails.js';
import { siteOrigin } from '../server/links.js';
import { findPartner, commissionFor } from '../server/partners.js';
import { describeDevice, describeLocation } from '../server/visitor.js';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const clean = (v, max = 200) => String(v ?? '').trim().slice(0, max);

function newBookingId() {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const bytes = crypto.randomBytes(6);
  return 'WLZ-' + Array.from(bytes, (b) => alphabet[b % alphabet.length]).join('');
}

export async function POST(request) {
  let body;
  try {
    body = await request.json();
  } catch {
    return Response.json({ ok: false, error: 'Invalid JSON' }, { status: 400 });
  }

  try {
    const guestName = clean(body.guestName, 120);
    const guestEmail = clean(body.guestEmail, 200).toLowerCase();
    const guestPhone = clean(body.guestPhone, 40) || null;
    if (!guestName) throw new BookingError('Please enter your name');
    if (!EMAIL_RE.test(guestEmail)) throw new BookingError('Please enter a valid email');
    const payCash = body.paymentMethod === 'cash';
    if (payCash && !cashEnabled()) throw new BookingError('Cash payments are not available right now.');
    if (payCash && String(guestPhone || '').replace(/\D/g, '').length < 7) throw new BookingError('Please add a mobile number for cash bookings.');

    const { offerings } = await getCatalog();
    const quote = buildQuote(body, offerings);
    await assertCapacity(body.offeringId, quote);

    // Partner code (from a ?ref= link or typed at checkout). Unknown codes are ignored.
    const partner = await findPartner(body.partnerCode || body.affiliateId);
    const affiliateId = partner ? partner.code : 'direct';

    const bookingId = newBookingId();
    const waiverToken = crypto.randomBytes(18).toString('base64url'); // private link for the waiver form
    const amountInCents = Math.round(quote.totalAmount * 100);

    // 1. Card: create the PaymentIntent (charged only when the customer confirms on the page).
    //    Cash: no Stripe at all; the booking is confirmed now and paid at check-in.
    const paymentIntent = payCash ? null : await stripe.paymentIntents.create(
      {
        amount: amountInCents,
        currency: 'usd',
        automatic_payment_methods: { enabled: true }, // cards + Apple Pay / Google Pay
        receipt_email: guestEmail,
        description: `${quote.title} — ${quote.scheduleSummary}`,
        metadata: { bookingId, offeringId: body.offeringId, affiliateId }
      },
      { idempotencyKey: `booking-${bookingId}` }
    );

    // 2. Save the booking. Card = "pending_payment" (holds seats for 30 minutes). Cash = "cash_due".
    const row = {
      id: bookingId,
      offering_id: body.offeringId,
      offering_type: quote.offering.type,
      title: quote.title,
      meeting_point: quote.offering.meetingPoint,
      lang: quote.lang,
      guest_name: guestName,
      guest_email: guestEmail,
      guest_phone: guestPhone,
      quantity: quote.quantity,
      schedule_summary: quote.scheduleSummary,
      ...quote.schedule,
      base_subtotal: quote.baseSubtotal,
      tax1_amount: quote.tax1Amount,
      tax2_amount: quote.tax2Amount,
      fees: quote.fees,
      refundable_fees_total: quote.refundableTotal,
      non_refundable_fees_total: quote.nonRefundableTotal,
      total_amount: quote.totalAmount,
      affiliate_id: affiliateId,
      partner_code: partner?.code || null,
      commission_percent: partner ? partner.commission_percent : null,
      commission_amount: partner ? commissionFor(quote.baseSubtotal, partner.commission_percent) : null,
      payment_intent_id: paymentIntent?.id || null,
      payment_method: payCash ? 'cash' : 'card',
      payment_status: payCash ? 'cash_due' : 'pending_payment',
      waiver_token: waiverToken,
      booked_device: describeDevice(request.headers.get('user-agent')),
      booked_location: describeLocation(request.headers)
    };
    let { error: dbError } = await supabase.from('bookings').insert(row);
    if (dbError && /booked_(device|location)/.test(dbError.message || '')) {
      // The database hasn't been updated with the new columns yet (re-run supabase/schema.sql). Save without them.
      console.warn('bookings.booked_device/booked_location missing: re-run supabase/schema.sql');
      delete row.booked_device;
      delete row.booked_location;
      ({ error: dbError } = await supabase.from('bookings').insert(row));
    }

    if (dbError) {
      console.error('Supabase insert error:', dbError);
      if (paymentIntent) await stripe.paymentIntents.cancel(paymentIntent.id).catch(() => {});
      return Response.json({ ok: false, error: 'Could not save booking. Please try again.' }, { status: 500 });
    }

    // Cash bookings are confirmed right away (card bookings get their emails from the Stripe webhook)
    if (payCash) {
      const sent = await sendConfirmationEmails({ ...row, created_at: new Date().toISOString() }, siteOrigin(request)).catch((e) => {
        console.error('Cash booking email failed:', e);
        return false;
      });
      if (sent) await supabase.from('bookings').update({ confirmation_email_sent_at: new Date().toISOString() }).eq('id', bookingId);
    }

    // 3. Return the server-calculated totals so the page shows exactly what will be charged
    return Response.json({
      ok: true,
      bookingId,
      waiverToken,
      clientSecret: paymentIntent?.client_secret || null,
      paymentMethod: row.payment_method,
      title: quote.title,
      meetingPoint: quote.offering.meetingPoint,
      scheduleSummary: quote.scheduleSummary,
      baseSubtotal: quote.baseSubtotal,
      taxAmount: quote.taxAmount,
      fees: quote.fees,
      totalAmount: quote.totalAmount,
      partner: partner ? { code: partner.code, name: partner.name } : null
    });
  } catch (err) {
    if (err instanceof BookingError) {
      return Response.json({ ok: false, error: err.message }, { status: err.status });
    }
    console.error('/api/bookings error:', err);
    return Response.json({ ok: false, error: 'Server error. Please try again.' }, { status: 500 });
  }
}
