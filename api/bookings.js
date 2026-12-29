// POST /api/bookings
// Validates the selection, prices it on the server, holds the seats, creates a
// Stripe PaymentIntent, and returns its clientSecret to the browser.
// Emails are NOT sent here — they go out from the Stripe webhook once payment succeeds.
import { stripe, supabase } from '../server/clients.js';
import { buildQuote, BookingError, guestOf, pickupFor, rowOf } from '../server/pricing.js';
import { assertCapacity } from '../server/capacity.js';
import { getCatalog, cashEnabled } from '../server/catalog.js';
import { sendConfirmationEmails } from '../server/emails.js';
import { siteOrigin } from '../server/links.js';
import { knownSource } from '../server/qr.js';
import { findCode } from '../server/codes.js';
import { tokenMatches } from '../server/waivers.js';
import { UNPAID, confirmPayment } from '../server/payments.js';
import { holdsDeposit, isAuthorized, cardOptions } from '../server/holds.js';
import { operatorsOf } from '../shared/catalog.js';
import { findPartner, commissionFor } from '../server/partners.js';
import { describeDevice, describeLocation } from '../server/visitor.js';

// Columns added over time. If the database hasn't been updated yet (re-run supabase/schema.sql), save without them.
const NEWER_COLUMNS = ['booked_device', 'booked_location', 'operator_codes', 'promo_code', 'discount_amount', 'source', 'pickup'];
async function insertBooking(row) {
  for (;;) {
    const { error } = await supabase.from('bookings').insert(row);
    const missing = error && NEWER_COLUMNS.find((c) => c in row && String(error.message).includes(c));
    if (!missing) return error;
    console.warn(`bookings.${missing} missing: re-run supabase/schema.sql`);
    delete row[missing];
  }
}

/** The guest went back and changed something: drop their earlier unpaid checkout so it doesn't hold seats twice. */
async function dropEarlierCheckout(replaces) {
  if (!replaces?.id) return;
  const { data: old } = await supabase.from('bookings').select('id, waiver_token, payment_status, payment_intent_id').eq('id', String(replaces.id).slice(0, 40)).maybeSingle();
  if (!old || !tokenMatches(old.waiver_token, replaces.token) || !UNPAID.includes(old.payment_status)) return;
  try {
    const { status } = await stripe.paymentIntents.cancel(old.payment_intent_id);
    if (status !== 'canceled') return;
  } catch (err) {
    console.warn(`Could not cancel earlier checkout ${old.id}:`, err.message); // e.g. it was just paid: leave it alone
    return;
  }
  await supabase.from('bookings').update({ payment_status: 'canceled' }).eq('id', old.id).in('payment_status', UNPAID);
}

/** A Stripe customer to keep the card under. null when Stripe refuses: the booking goes on without a saved card. */
async function customerFor(guest, bookingId) {
  try {
    const customer = await stripe.customers.create(
      { name: guest.name, email: guest.email, ...(guest.phone ? { phone: guest.phone } : {}), metadata: { bookingId } },
      { idempotencyKey: `customer-${bookingId}` }
    );
    return customer.id;
  } catch (err) {
    console.error(`Customer not created for ${bookingId}, the card will not be saved:`, err.message);
    return null;
  }
}

/** The page reports a hold the customer just placed. Stripe is asked before anything is marked paid. */
async function confirmHold({ bookingId, paymentIntentId }, request) {
  try {
    const intent = await stripe.paymentIntents.retrieve(String(paymentIntentId || ''));
    if (intent.metadata?.bookingId !== bookingId || !isAuthorized(intent)) return Response.json({ ok: false }, { status: 409 });
    await confirmPayment(bookingId, intent.id, siteOrigin(request));
    return Response.json({ ok: true });
  } catch (err) {
    console.error('/api/bookings confirm error:', err.message);
    return Response.json({ ok: false }, { status: 500 });
  }
}

export async function POST(request) {
  let body;
  try {
    body = await request.json();
  } catch {
    return Response.json({ ok: false, error: 'Invalid JSON' }, { status: 400 });
  }

  if (body.confirm) return confirmHold(body.confirm, request);

  try {
    const guest = guestOf(body);
    const payCash = body.paymentMethod === 'cash';
    if (payCash && !cashEnabled()) throw new BookingError('Cash payments are not available right now.');
    if (payCash && String(guest.phone || '').replace(/\D/g, '').length < 7) throw new BookingError('Please add a mobile number for cash bookings.');

    const { offerings } = await getCatalog();
    // One code can discount, credit a partner, or both. `ref` is the partner link that brought the guest; older pages send promoCode/partnerCode.
    const typed = await findCode(body.code ?? body.promoCode, guest.email);
    const promo = typed.promo;
    const partner = typed.partner || (await findPartner(body.ref || body.partnerCode || body.affiliateId));
    const quote = buildQuote(body, offerings, promo);
    const place = await pickupFor(quote.offering, body.pickup);
    quote.pickup = place?.id || null;
    await dropEarlierCheckout(body.replaces);
    await assertCapacity(body.offeringId, quote, offerings);
    const affiliateId = partner ? partner.code : 'direct';

    const base = rowOf(quote, guest, place);
    const { id: bookingId, waiver_token: waiverToken, meeting_point: meetingPoint } = base;
    const amountInCents = Math.round(quote.totalAmount * 100);

    // 1. Card: create the PaymentIntent (charged only when the customer confirms on the page).
    //    Cash: no Stripe at all; the booking is confirmed now and paid at check-in.
    //    A deposit is held on the card instead of charged when the ride ends soon enough (server/holds.js).
    const intentFor = (extra, key) => stripe.paymentIntents.create(
      {
        amount: amountInCents,
        currency: 'usd',
        automatic_payment_methods: { enabled: true }, // cards + Apple Pay / Google Pay
        receipt_email: guest.email,
        description: `${quote.title} — ${quote.scheduleSummary}`,
        metadata: { bookingId, offeringId: body.offeringId, affiliateId },
        ...extra
      },
      { idempotencyKey: key }
    );
    const hold = !payCash && body.holds === true && holdsDeposit(quote);
    // A rental's card is saved, with the guest's consent on the page, so a late return can be charged to it (server/late.js)
    const customerId = !payCash && body.savesCard === true && quote.offering.type === 'duration_rental' ? await customerFor(guest, bookingId) : null;
    // Each try drops one extra, so an option Stripe refuses never stops a booking
    const tries = [
      customerId && [`booking-${bookingId}`, { customer: customerId, ...cardOptions({ hold, save: true }) }],
      hold && [customerId ? `booking-${bookingId}-nosave` : `booking-${bookingId}`, cardOptions({ hold })],
      [hold || customerId ? `booking-${bookingId}-charge` : `booking-${bookingId}`, {}]
    ].filter(Boolean);
    let paymentIntent = null;
    for (const [key, extra] of payCash ? [] : tries) {
      try {
        paymentIntent = await intentFor(extra, key);
        break;
      } catch (err) {
        if (err?.type !== 'StripeInvalidRequestError' || key === tries.at(-1)[0]) throw err;
        console.error(`Stripe refused ${JSON.stringify(extra)} for ${bookingId}, trying without:`, err.message);
      }
    }

    // 2. Save the booking. Card = "pending_payment" (holds seats for 30 minutes). Cash = "cash_due".
    const row = {
      ...base,
      promo_code: promo?.code || null,
      discount_amount: quote.discountAmount,
      operator_codes: operatorsOf(quote.offering, offerings),
      source: await knownSource(body.source),
      affiliate_id: affiliateId,
      partner_code: partner?.code || null,
      commission_percent: partner ? partner.commission_percent : null,
      commission_amount: partner ? commissionFor(quote.baseSubtotal, partner.commission_percent) : null,
      payment_intent_id: paymentIntent?.id || null,
      payment_method: payCash ? 'cash' : 'card',
      payment_status: payCash ? 'cash_due' : 'pending_payment',
      booked_device: describeDevice(request.headers.get('user-agent')),
      booked_location: describeLocation(request.headers)
    };
    const dbError = await insertBooking(row);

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
      savesCard: Boolean(paymentIntent?.customer),
      title: quote.title,
      meetingPoint,
      scheduleSummary: quote.scheduleSummary,
      baseSubtotal: quote.baseSubtotal,
      jumpSeats: quote.jumpSeats,
      jumpSeatAmount: quote.jumpSeatAmount,
      discountAmount: quote.discountAmount,
      promoCode: promo?.code || '',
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
