// Transfers in: a guest who paid another operator (e.g. on Booqable) rides with Wheelz instead.
// Wheelz collects the difference at the dock; the operator owes Wheelz what the guest paid them.
import { supabase } from './clients.js';
import { getCatalog } from './catalog.js';
import { assertCapacity } from './capacity.js';
import { buildQuote, BookingError, guestOf, pickupFor, rowOf } from './pricing.js';
import { sendConfirmationEmails } from './emails.js';
import { siteOrigin } from './links.js';
import { operatorsOf } from '../shared/catalog.js';

const r2 = (n) => Math.round(n * 100) / 100;

/** Paid transfers the operators have not settled yet, oldest first. */
export async function loadOwed() {
  const { data, error } = await supabase
    .from('bookings')
    .select('id, booking_date, guest_name, title, transfer_from, transfer_ref, transfer_paid')
    .not('transfer_from', 'is', null)
    .is('transfer_settled_at', null)
    .eq('payment_status', 'paid')
    .order('booking_date', { ascending: true });
  if (error) throw error;
  return data.filter((b) => Number(b.transfer_paid) > 0).map((b) => ({ id: b.id, date: b.booking_date, guest: b.guest_name, title: b.title, from: b.transfer_from, ref: b.transfer_ref || '', amount: Number(b.transfer_paid) }));
}

export const transferActions = {
  // Wheelz people: book the guest in. `review: true` only prices it.
  async transferIn(user, body, request) {
    if (user.operatorCode) return { status: 403, error: 'Only Wheelz can take transfers.' };
    try {
      const { data: from } = await supabase.from('operators').select('code').eq('code', String(body.from || '')).maybeSingle();
      if (!from) throw new BookingError('Choose who the guest booked with.');
      const paid = r2(Number(body.paid));
      if (!(paid >= 0)) throw new BookingError('Enter what the guest already paid.');
      const guest = guestOf(body);
      const { offerings } = await getCatalog();
      const quote = buildQuote(body, offerings);
      if (operatorsOf(quote.offering, offerings).length) throw new BookingError('Transfers go to Wheelz rides only.');
      const place = await pickupFor(quote.offering, body.pickup);
      quote.pickup = place?.id || null;
      await assertCapacity(quote.offering.id, quote, offerings);
      const credit = Math.min(paid, quote.totalAmount);
      const due = r2(quote.totalAmount - credit);
      if (body.review) return { quote: { title: quote.title, schedule: quote.scheduleSummary, total: quote.totalAmount, credit, due } };

      const row = {
        ...rowOf(quote, guest, place),
        payment_method: 'cash', payment_status: 'paid', paid_at: new Date().toISOString(), cash_collected_by: user.email,
        transfer_from: from.code, transfer_ref: String(body.ref || '').trim().slice(0, 60) || null, transfer_paid: credit
      };
      const { error } = await supabase.from('bookings').insert(row);
      if (error) throw error;
      const sent = await sendConfirmationEmails({ ...row, created_at: row.paid_at }, siteOrigin(request)).catch((e) => console.error('Transfer email failed:', e));
      if (sent) await supabase.from('bookings').update({ confirmation_email_sent_at: new Date().toISOString() }).eq('id', row.id);
      return { bookingId: row.id, due };
    } catch (err) {
      if (err instanceof BookingError) return { status: err.status, error: err.message };
      throw err;
    }
  },

  // Admin: the operator paid Wheelz everything they owed
  async settle(user, body) {
    if (user.role !== 'admin') return { status: 403, error: 'Only admins can settle transfers.' };
    const due = (await loadOwed()).filter((t) => t.from === body.from);
    const amount = r2(due.reduce((s, t) => s + t.amount, 0));
    if (!due.length) return { status: 400, error: 'Nothing is owed right now.' };
    if (Math.abs(amount - Number(body.expected)) > 0.009) return { status: 409, error: 'The amount owed changed. Refresh and try again.' };
    const { error } = await supabase.from('bookings').update({ transfer_settled_at: new Date().toISOString() }).in('id', due.map((t) => t.id)).is('transfer_settled_at', null);
    if (error) throw error;
    return { owed: await loadOwed() };
  }
};
