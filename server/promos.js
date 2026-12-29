// Promo codes: looked up and priced on the server; the browser only shows what the server will charge.
import { supabase } from './clients.js';
import { normalizeCode, todayInPR } from './partners.js';
import { BookingError } from './pricing.js';

export const mapPromo = (p) => ({
  code: p.code,
  kind: p.kind,
  value: Number(p.value),
  expiresOn: p.expires_on,
  maxUses: p.max_uses,
  offeringIds: p.offering_ids || [],
  rules: Array.isArray(p.offering_rules) ? p.offering_rules.map((r) => ({ offeringId: r.offeringId, kind: r.kind, value: Number(r.value) })) : [], // a different discount on some experiences
  active: p.active
});

/** How often each code is in use. Unpaid checkouts count while they hold a seat (30 min), except the same guest's own. */
export async function promoUses(codes, exceptEmail = '') {
  if (!codes.length) return {};
  const { data, error } = await supabase
    .from('bookings')
    .select('promo_code, payment_status, created_at, guest_email')
    .in('promo_code', codes)
    .in('payment_status', ['paid', 'cash_due', 'pending_payment']);
  if (error) throw error;
  const cutoff = Date.now() - 30 * 60000;
  const uses = {};
  for (const b of data) {
    if (b.payment_status === 'pending_payment' && (b.guest_email === exceptEmail || new Date(b.created_at).getTime() < cutoff)) continue;
    uses[b.promo_code] = (uses[b.promo_code] || 0) + 1;
  }
  return uses;
}

/** Returns a usable promo or throws a message the customer can read. Empty code = null. */
export async function findPromo(rawCode, guestEmail = null) {
  const code = normalizeCode(rawCode);
  if (!code) return null;
  const { data: p, error } = await supabase.from('promo_codes').select('*').eq('code', code).maybeSingle();
  if (error) console.error('Promo lookup failed:', error.message);
  if (!p || !p.active) throw new BookingError('That code was not found.');
  if (p.expires_on && p.expires_on < todayInPR()) throw new BookingError('That code has expired.');
  if (p.guest_email && guestEmail !== null && p.guest_email !== guestEmail) throw new BookingError('That code belongs to another email address.');
  if (p.max_uses) {
    const uses = await promoUses([code], guestEmail || '');
    if ((uses[code] || 0) >= p.max_uses) throw new BookingError('That code has been fully used.');
  }
  return mapPromo(p);
}
