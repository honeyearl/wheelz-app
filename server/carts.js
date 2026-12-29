// Abandoned carts = card checkouts that were started but never paid.
// Each guest gets at most one reminder, about an hour later, with a personal 10% code.
import crypto from 'node:crypto';
import { stripe, supabase } from './clients.js';
import { UNPAID } from './payments.js';
import { todayInPR } from './partners.js';
import { sendCartReminder, emailConfigured } from './emails.js';
import { emailSettings } from './emailSettings.js';
import { guestOn } from '../shared/emails.js';
import { getLocations } from './catalog.js';

const HOUR = 3600000;
const REMINDER_PERCENT = 10;
const CODE_DAYS = 7;

/** Newest unpaid checkout per guest, leaving out guests who went on to book. */
export async function openCarts({ days = 14, operatorCode = null } = {}) {
  const since = new Date(Date.now() - days * 24 * HOUR).toISOString();
  let query = supabase.from('bookings').select('*').in('payment_status', UNPAID).gte('created_at', since).order('created_at', { ascending: false }).limit(500);
  if (operatorCode) query = query.contains('operator_codes', [operatorCode]);
  const [carts, booked] = await Promise.all([
    query,
    supabase.from('bookings').select('guest_email, created_at').in('payment_status', ['paid', 'cash_due']).gte('created_at', since).limit(5000)
  ]);
  if (carts.error) throw carts.error;
  if (booked.error) throw booked.error;
  const seen = new Set();
  return carts.data.filter((c) => {
    if (seen.has(c.guest_email)) return false;
    seen.add(c.guest_email);
    const stillPaying = c.payment_status === 'pending_payment' && Date.now() - new Date(c.created_at).getTime() < 30 * 60000;
    return !stillPaying && !booked.data.some((b) => b.guest_email === c.guest_email && b.created_at > c.created_at);
  });
}

/** The postal address US law (CAN-SPAM) requires in promotional email. */
export async function mailingAddress() {
  if (process.env.BUSINESS_ADDRESS) return process.env.BUSINESS_ADDRESS;
  const [place] = await getLocations();
  return place?.address ? `Wheelz, ${place.address}` : '';
}

/** Emails one cart a personal, single-use code. Returns false when another run got there first. */
async function remind(cart, { percent, origin, address, by, again = false }) {
  const stamp = { cart_reminder_sent_at: new Date().toISOString() };
  let claim = supabase.from('bookings').update(stamp).eq('id', cart.id);
  if (!again) claim = claim.is('cart_reminder_sent_at', null); // so two runs can't both send
  const { data: claimed, error } = await claim.select('id').maybeSingle();
  if (error) throw error;
  if (!claimed) return false;
  try {
    const code = `BACK-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
    const expiresOn = todayInPR(new Date(Date.now() + CODE_DAYS * 24 * HOUR));
    const { error: codeError } = await supabase.from('promo_codes').insert({
      code, kind: 'percent', value: percent, expires_on: expiresOn, max_uses: 1, guest_email: cart.guest_email, offering_ids: [cart.offering_id], created_by: by
    });
    if (codeError) throw codeError;
    await sendCartReminder({ cart, code, percent, expiresOn, origin, address, past: cart.booking_date < todayInPR() });
    return true;
  } catch (err) {
    await supabase.from('bookings').update({ cart_reminder_sent_at: again ? cart.cart_reminder_sent_at : null }).eq('id', cart.id);
    throw err;
  }
}

/** Portal: send one cart an offer right now. */
export async function sendOffer(cart, percent, origin, by) {
  if (!(Number.isInteger(percent) && percent >= 1 && percent <= 100)) return { status: 400, error: 'Enter a discount from 1 to 100%.' };
  if (!emailConfigured()) return { status: 503, error: 'Email is not set up.' };
  if (!UNPAID.includes(cart.payment_status)) return { status: 409, error: 'This guest already booked.' };
  const { data: out } = await supabase.from('email_optouts').select('email').eq('email', cart.guest_email).maybeSingle();
  if (out) return { status: 409, error: 'This guest unsubscribed.' };
  const address = await mailingAddress();
  if (!address) return { status: 503, error: 'Add an address under Scooters → Locations first.' };
  await remind(cart, { percent, origin, address, by, again: true });
  return {};
}

export async function sendCartReminders(origin) {
  if (!emailConfigured()) return { sent: 0, skipped: 'email is not set up' };
  if (!guestOn(await emailSettings(), 'cartReminder')) return { sent: 0, skipped: 'switched off' };
  const address = await mailingAddress();
  if (!address) return { sent: 0, skipped: 'no mailing address' };

  const today = todayInPR();
  const due = (await openCarts({ days: 1 })).filter((c) => Date.now() - new Date(c.created_at).getTime() >= HOUR && c.booking_date >= today);
  if (!due.length) return { sent: 0 };

  const emails = due.map((c) => c.guest_email);
  const [optouts, reminded] = await Promise.all([
    supabase.from('email_optouts').select('email').in('email', emails),
    supabase.from('bookings').select('guest_email').in('guest_email', emails).not('cart_reminder_sent_at', 'is', null).gte('cart_reminder_sent_at', new Date(Date.now() - 30 * 24 * HOUR).toISOString())
  ]);
  if (optouts.error) throw optouts.error;
  if (reminded.error) throw reminded.error;
  const skip = new Set([...optouts.data.map((x) => x.email), ...reminded.data.map((x) => x.guest_email)]);

  let sent = 0;
  for (const cart of due) {
    if (skip.has(cart.guest_email)) continue;
    try {
      const intent = await stripe.paymentIntents.retrieve(cart.payment_intent_id);
      if (['succeeded', 'processing', 'requires_capture'].includes(intent.status)) continue; // never nudge someone who paid
      if (await remind(cart, { percent: REMINDER_PERCENT, origin, address, by: 'cart reminder' })) sent += 1;
    } catch (err) {
      console.error(`Cart reminder failed for ${cart.id}:`, err.message);
    }
  }
  return { sent };
}
