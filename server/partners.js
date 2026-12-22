// Partner (affiliate) codes and commissions.
// A partner shares ?ref=CODE links or the code itself. The server checks the code,
// stores the commission on the booking, and admins pay out monthly for completed tours.
import { supabase } from './clients.js';

export const DEFAULT_COMMISSION_PERCENT = 10;
const round2 = (n) => Math.round(n * 100) / 100;

export const normalizeCode = (code) =>
  String(code || '').trim().toUpperCase().replace(/[^A-Z0-9-]/g, '').slice(0, 30);

/** Active partner for a code, or null. */
export async function findPartner(code) {
  const c = normalizeCode(code);
  if (c.length < 3) return null;
  const { data, error } = await supabase.from('partners').select('*').eq('code', c).eq('active', true).maybeSingle();
  if (error) console.error('Partner lookup failed:', error.message);
  return data || null;
}

/** Commission is a % of the experience price only (no taxes, fees or deposits). */
export const commissionFor = (baseSubtotal, percent, refundedShare = 0) =>
  round2(Number(baseSubtotal) * (Number(percent) / 100) * Math.max(0, 1 - refundedShare));

/** Last day of the booking (rentals and two-leg tours end later than they start). */
export const bookingEndDate = (b) => b.dropoff_date || b.leg2_date || b.booking_date;

export const todayInPR = (at = new Date()) => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Puerto_Rico' }).format(at);

/** Paid, not yet paid out, and the tour is over. */
export const isPayable = (b, today = todayInPR()) =>
  b.payment_status === 'paid' && !b.payout_id && Number(b.commission_amount) > 0 && bookingEndDate(b) < today;
