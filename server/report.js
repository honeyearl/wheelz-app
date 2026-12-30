// The revenue report (Reports tab): every booking whose money moved within [from, to], by Puerto Rico day.
// The math is in shared/report.js; this file finds the bookings and adds what only the server knows.
import { supabase } from './clients.js';
import { runs } from './operators.js';
import { getCatalog } from './catalog.js';
import { splits, cardFacts, lateFees } from './split.js';
import { todayInPR } from './partners.js';
import { periodAmounts, unearnedOn, eventDays, prDay, dayStart, dayEnd, rideEnd } from '../shared/report.js';

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const PAGE = 1000; // the database hands back at most this many rows per request
const r2 = (n) => Math.round(n * 100) / 100;
const isMissingColumn = (e) => e?.code === '42703' || e?.code === 'PGRST204' || /column .* does not exist|could not find the .* column/i.test(e?.message || '');

/** All rows of a query, page by page. Test bookings are left out. */
async function every(build) {
  const rows = [];
  for (let at = 0; at < 50 * PAGE; at += PAGE) {
    const { data, error } = await build().order('id', { ascending: true }).range(at, at + PAGE - 1);
    if (error) throw error;
    rows.push(...data.filter((b) => !b.is_test));
    if (data.length < PAGE) break;
  }
  return rows;
}

/** Notes when money went back, for the report. Never stops a refund: the column is added by supabase/schema.sql. */
export async function stampRefund(bookingId, at = new Date().toISOString()) {
  const { error } = await supabase.from('bookings').update({ refunded_at: at }).eq('id', bookingId);
  if (error && !isMissingColumn(error)) console.warn(`Refund date not saved for ${bookingId}:`, error.message);
}

export async function runReport(user, body) {
  if (!runs(user)) return { status: 403, error: 'Reports are for admins and operators.' };
  const { from, to } = body;
  if (!DATE.test(from || '') || !DATE.test(to || '') || from > to) return { status: 400, error: 'Pick a valid date range.' };
  const today = todayInPR();
  const asOf = to < today ? to : today; // rides after this day are not earned yet
  const isAdmin = user.role === 'admin';
  const mine = (q) => (user.operatorCode ? q.contains('operator_codes', [user.operatorCode]) : q);
  const moved = (column) => every(() => mine(supabase.from('bookings').select('*')).not('paid_at', 'is', null).gte(column, dayStart(from)).lte(column, dayEnd(to)));

  const [paid, settled, refunded, late, lateCash, due, ahead] = await Promise.all([
    moved('paid_at'),
    moved('deposit_returned_at'),
    moved('refunded_at').catch((e) => {
      if (isMissingColumn(e)) return null; // before the SQL is run: refunds fall on the payment day
      throw e;
    }),
    moved('late_at').catch((e) => {
      if (isMissingColumn(e)) return []; // before the SQL is run: there are no late charges
      throw e;
    }),
    moved('late->>cashAt').catch((e) => {
      console.warn('Late charges paid in cash on a later day were not looked up:', e.message);
      return [];
    }),
    every(() => mine(supabase.from('bookings').select('*')).eq('payment_status', 'cash_due').gte('created_at', dayStart(from)).lte('created_at', dayEnd(to))),
    every(() => mine(supabase.from('bookings').select('*')).not('paid_at', 'is', null).lte('paid_at', dayEnd(asOf)).or(`booking_date.gt.${asOf},dropoff_date.gt.${asOf},leg2_date.gt.${asOf}`))
  ]);
  const all = [...new Map([...paid, ...settled, ...(refunded || []), ...late, ...lateCash].map((b) => [b.id, b])).values()];
  await cardFacts(all);

  const period = { from, to, asOf };
  const lines = all
    .map((b) => ({ b, p: periodAmounts(b, period) }))
    .filter((x) => x.p)
    .sort((x, y) => (prDay(x.b.paid_at) + x.b.id < prDay(y.b.paid_at) + y.b.id ? -1 : 1));
  const paidNow = lines.filter((x) => x.p.inPaid).map((x) => x.b);
  // Late charges collected in the period, with the card fee of the ones charged to a card
  const lateNow = lines.filter((x) => x.p.lateCharge > 0).map((x) => ({ b: x.b, charge: x.p.lateCharge, card: x.p.lateCard > 0 }));
  const lateFee = isAdmin ? await lateFees(lateNow) : new Map();
  const feeOf = (b) => lateFee.get(b.id) || 0;

  // The same money, day by day
  const byDay = new Map();
  for (const { b } of lines) {
    for (const day of eventDays(b)) {
      const p = day >= from && day <= to ? periodAmounts(b, { from: day, to: day, asOf }) : null;
      if (!p) continue;
      const d = byDay.get(day) || { day, bookings: 0, guests: 0, received: 0, netReceipts: 0, netRevenue: 0 };
      if (p.counted) {
        d.bookings += 1;
        d.guests += Number(b.quantity) || 0;
      }
      for (const k of ['received', 'netReceipts', 'netRevenue']) d[k] = r2(d[k] + p[k]);
      byDay.set(day, d);
    }
  }

  return {
    from, to, asOf,
    refundDates: refunded !== null,
    unearnedBalance: r2(ahead.reduce((s, b) => s + unearnedOn(b, asOf), 0)),
    cashDue: { count: due.length, total: r2(due.reduce((s, b) => s + Number(b.total_amount || 0), 0)) },
    pending: isAdmin ? paidNow.filter((b) => b.payment_intent_id && b.stripe_fee == null).length + lateNow.filter((x) => x.card && !lateFee.has(x.b.id)).length : 0, // fees not known yet, open holds included
    split: isAdmin ? await splits(paidNow, (await getCatalog()).offerings, lateNow.map((x) => ({ ...x, fee: feeOf(x.b) }))) : [],
    days: [...byDay.values()].sort((a, b) => (a.day < b.day ? -1 : 1)),
    rows: lines.map(({ b, p }) => ({
      id: b.id,
      paidOn: prDay(b.paid_at),
      date: b.booking_date,
      ends: rideEnd(b),
      time: b.booking_time || b.leg1_time || '',
      experience: b.title,
      guest: b.guest_name,
      email: b.guest_email,
      phone: b.guest_phone || '',
      guests: b.quantity,
      status: b.payment_status,
      method: b.payment_method || 'card',
      ...p,
      total: Number(b.total_amount),
      stripeFee: isAdmin ? r2((p.inPaid ? Number(b.stripe_fee || 0) : 0) + (p.lateCard > 0 ? feeOf(b) : 0)) : null,
      commission: isAdmin ? (p.inPaid ? Number(b.commission_amount || 0) : 0) : null,
      discount: p.inPaid ? Number(b.discount_amount || 0) : 0,
      jumpSeat: p.inPaid ? Number(b.jump_seat_total || 0) : 0,
      partner: user.operatorCode ? '' : b.partner_code || '',
      promo: b.promo_code || '',
      source: b.source || '',
      operator: user.operatorCode ? user.operatorName : (b.operator_codes || []).join(', ') || 'Descubre',
      transfer: b.transfer_from ? [b.transfer_from, b.transfer_ref].filter(Boolean).join(' ') : '',
      transferFrom: b.transfer_from || '',
      paidElsewhere: Number(b.transfer_paid || 0),
      bookedAt: b.created_at
    }))
  };
}
