// Transfers in: an operator moves a guest from their own system (e.g. Booqable) into this one.
// What the guest paid there stays with the operator. Only the rest is a sale here, with its IVU.
import { supabase } from './clients.js';
import { getCatalog } from './catalog.js';
import { assertCapacity } from './capacity.js';
import { buildQuote, BookingError, creditQuote, guestOf, pickupFor, rowOf } from './pricing.js';
import { sendConfirmationEmails } from './emails.js';
import { siteOrigin } from './links.js';
import { operatorsOf, isBookable } from '../shared/catalog.js';

/** What an operator can move guests to: their own offerings and the ones Wheelz runs. */
export const transferRides = (offerings, code) =>
  offerings.filter((o) => ['', code].includes(o.operatorCode || '') && o.mode !== 'track_only' && o.type !== 'multi_leg_bundle' && isBookable(o));

export const transferActions = {
  // `review: true` only prices it
  async transferIn(user, body, request) {
    if (!user.operatorCode) return { status: 403, error: 'Transfers are for operators.' };
    try {
      const paid = Number(body.paid);
      if (body.paid === '' || body.paid == null || !(paid >= 0)) throw new BookingError('Enter what the guest already paid.');
      const ref = String(body.ref || '').trim().slice(0, 60);
      if (!ref) throw new BookingError('Enter the order number.');
      const guest = guestOf(body);
      const { offerings } = await getCatalog();
      if (!transferRides(offerings, user.operatorCode).some((o) => o.id === body.offeringId)) throw new BookingError('Choose a ride.');
      const quote = creditQuote(buildQuote(body, offerings), Math.round(paid * 100) / 100);
      const place = await pickupFor(quote.offering, body.pickup);
      quote.pickup = place?.id || null;

      const { data: same, error: lookup } = await supabase.from('bookings').select('id').eq('transfer_from', user.operatorCode).eq('transfer_ref', ref).in('payment_status', ['paid', 'cash_due']).limit(1);
      if (lookup) throw lookup;
      if (same.length) throw new BookingError(`Order ${ref} is already booked as ${same[0].id}.`, 409);
      await assertCapacity(quote.offering.id, quote, offerings);
      if (body.review) return { quote: { title: quote.title, price: quote.fullPrice, credit: quote.credit, fees: quote.fees.map((f) => ({ name: f.name, amount: f.amount })), due: quote.totalAmount } };

      const now = new Date().toISOString();
      const row = {
        ...rowOf(quote, guest, place),
        operator_codes: operatorsOf(quote.offering, offerings),
        payment_method: 'cash', ...(quote.totalAmount > 0 ? { payment_status: 'cash_due' } : { payment_status: 'paid', paid_at: now }),
        transfer_from: user.operatorCode, transfer_ref: ref, transfer_paid: quote.credit
      };
      const { error } = await supabase.from('bookings').insert(row);
      if (error) throw error;
      const sent = await sendConfirmationEmails({ ...row, created_at: now }, siteOrigin(request)).catch((e) => console.error('Transfer email failed:', e));
      if (sent) await supabase.from('bookings').update({ confirmation_email_sent_at: new Date().toISOString() }).eq('id', row.id);
      return { bookingId: row.id, due: quote.totalAmount };
    } catch (err) {
      if (err instanceof BookingError) return { status: err.status, error: err.message };
      throw err;
    }
  }
};
