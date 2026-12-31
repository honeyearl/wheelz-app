// One kind of code. It can take money off, credit a partner, open a page from a printed QR, or any mix.
// Kept in three tables so history stays intact: promo_codes (discount), partners (commission), qr_codes (name, page, scans).
import { supabase } from './clients.js';
import { normalizeCode, findPartner, isPayable, bookingEndDate, todayInPR } from './partners.js';
import { findPromo, mapPromo } from './promos.js';
import { BookingError } from './pricing.js';
import { MOVED } from '../shared/schedule.js';
import { actor } from './actor.js';

/** What a typed code does: { code, promo, partner }. Throws a message the guest can read. */
export async function findCode(raw, guestEmail = null) {
  const code = normalizeCode(raw);
  if (!code) return { code, promo: null, partner: null };
  const partner = await findPartner(code);
  let promo = null;
  try {
    promo = await findPromo(code, guestEmail);
  } catch (err) {
    if (!(err instanceof BookingError) || !partner) throw err; // a partner code with no discount is still a good code
  }
  return { code, promo, partner };
}

/** True when a code gives a discount or credits a partner, so its link should carry it to checkout. */
export async function codeWorks(raw) {
  return findCode(raw).then((c) => Boolean(c.promo || c.partner), () => false);
}

const PAGE = /^\/([a-z0-9-]{0,40})$/;
const page = (path = '/') => `/${MOVED[path.slice(1)] ?? path.slice(1)}`; // pages that changed address
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const OFFERING = /^[a-z0-9-]{1,60}$/;
const round2 = (n) => Math.round(Number(n) * 100) / 100;

/** Admin: create or change a code. Returns nothing; the caller reloads the lists. */
export async function saveCode(user, input = {}) {
  const code = normalizeCode(input.code);
  const key = code.toLowerCase();
  const name = String(input.name || '').trim().slice(0, 80);
  if (code.length < 3) return { status: 400, error: 'Code needs at least 3 letters or numbers.' };
  if (!name) return { status: 400, error: 'Enter a name.' };
  if (!PAGE.test(input.path || '/')) return { status: 400, error: 'Pick the page it opens.' };

  const d = input.discount || null;
  const value = d ? round2(d.value) : 0;
  const maxUses = !d || d.maxUses === '' || d.maxUses == null ? null : Number(d.maxUses);
  if (d) {
    if (!['percent', 'amount', 'hourly'].includes(d.kind)) return { status: 400, error: 'Pick a discount type.' };
    if (!(value > 0 && value <= (d.kind === 'percent' ? 100 : 10000))) return { status: 400, error: d.kind === 'percent' ? 'Discount must be 1 to 100%.' : 'Discount must be above $0.' };
    if (maxUses !== null && !(Number.isInteger(maxUses) && maxUses > 0)) return { status: 400, error: 'Max uses must be a whole number, or empty.' };
    if (d.expiresOn && !DATE.test(d.expiresOn)) return { status: 400, error: 'Pick a valid end date.' };
  }
  // A different discount on some experiences, e.g. 10% off one and $5 off another
  const rules = (d && Array.isArray(d.rules) ? d.rules : []).map((r) => ({ offeringId: String(r?.offeringId || ''), kind: r?.kind, value: round2(r?.value) }));
  for (const r of rules) {
    if (!OFFERING.test(r.offeringId)) return { status: 400, error: 'Pick an experience for each extra discount.' };
    if (!['percent', 'amount', 'hourly'].includes(r.kind)) return { status: 400, error: 'Pick a discount type for each extra discount.' };
    if (!(r.value > 0 && r.value <= (r.kind === 'percent' ? 100 : 10000))) return { status: 400, error: r.kind === 'percent' ? 'Discount must be 1 to 100%.' : 'Discount must be above $0.' };
  }
  if (rules.length > 50 || new Set(rules.map((r) => r.offeringId)).size !== rules.length) return { status: 400, error: 'Each experience can have one extra discount.' };
  const percent = input.commission === '' || input.commission == null ? 0 : Number(input.commission);
  const email = String(input.email || '').trim().toLowerCase().slice(0, 200) || null;
  if (!(percent >= 0 && percent <= 50)) return { status: 400, error: 'Commission must be 0 to 50%.' };
  if (email && !EMAIL.test(email)) return { status: 400, error: 'Enter a valid email.' };

  const [qr, promo, partner] = await Promise.all([
    supabase.from('qr_codes').select('code').eq('code', key).maybeSingle(),
    supabase.from('promo_codes').select('*').eq('code', code).maybeSingle(),
    supabase.from('partners').select('code').eq('code', code).maybeSingle()
  ]);
  for (const r of [qr, promo, partner]) if (r.error) throw r.error;
  if (input.isNew && (qr.data || promo.data || partner.data)) return { status: 409, error: `${code} already exists.` };

  const active = input.active !== false;
  const put = async (table, exists, row, id = code) => {
    const { error } = exists ? await supabase.from(table).update(row).eq('code', id) : await supabase.from(table).insert({ code: id, ...row });
    if (error) throw error;
  };
  await put('qr_codes', qr.data, { name, path: page(input.path || '/'), active, ...(qr.data ? {} : { created_by: actor(user) }) }, key);
  if (d) {
    await put('promo_codes', promo.data, {
      kind: d.kind, value, expires_on: d.expiresOn || null, max_uses: maxUses, active,
      offering_ids: (Array.isArray(d.offeringIds) ? d.offeringIds : []).filter((id) => OFFERING.test(id)).slice(0, 50),
      ...(rules.length || promo.data?.offering_rules?.length ? { offering_rules: rules } : {}), // left out when unused, so codes save before the column exists
      ...(promo.data ? {} : { created_by: actor(user) })
    });
  } else if (promo.data) {
    const { error } = await supabase.from('promo_codes').delete().eq('code', code);
    if (error) throw error;
  }
  // A partner row is kept once it exists: past bookings and payouts point to it
  if (percent > 0 || partner.data) {
    await put('partners', partner.data, { name, email, commission_percent: percent, payout_method: String(input.payoutMethod || '').trim().slice(0, 200) || null, active });
  }
  return {};
}

/** Admin: remove a code for good. One that brought in bookings or was paid out stays, so history keeps its name. */
export async function deleteCode(raw) {
  const code = normalizeCode(raw);
  const { codes, payouts } = await loadCodes();
  const c = codes.find((x) => x.code === code);
  if (!c) return { status: 404, error: 'Code not found.' };
  if (c.bookings || c.owed || c.upcoming || payouts.some((x) => x.partnerCode === code)) return { status: 409, error: `${code} has bookings. Turn it off instead.` };
  for (const [table, id] of [['partners', code], ['promo_codes', code], ['qr_codes', code.toLowerCase()]]) { // scans go with the qr row
    const { error } = await supabase.from(table).delete().eq('code', id);
    if (error) throw error;
  }
  return {};
}

const sum = (rows, field) => round2(rows.reduce((s, b) => s + Number(b[field] || 0), 0));

/** Admin list: every code with what it does and what it brought in, plus payouts made. */
export async function loadCodes() {
  const [qr, promos, partners, bookings, payouts, scans] = await Promise.all([
    supabase.from('qr_codes').select('*').order('created_at', { ascending: false }).limit(500),
    supabase.from('promo_codes').select('*').is('guest_email', null).limit(500), // one-person reminder codes would flood the list
    supabase.from('partners').select('*').limit(500),
    supabase
      .from('bookings')
      .select('id, source, promo_code, partner_code, base_subtotal, commission_amount, payment_status, payout_id, booking_date, leg2_date, dropoff_date, is_test')
      .in('payment_status', ['paid', 'cash_due', 'refunded'])
      .or('source.not.is.null,promo_code.not.is.null,partner_code.not.is.null')
      .order('booking_date', { ascending: false })
      .limit(5000),
    supabase.from('partner_payouts').select('*').order('created_at', { ascending: false }).limit(500),
    supabase.from('qr_scans').select('code').limit(20000)
  ]);
  for (const r of [qr, promos, partners, bookings, payouts, scans]) if (r.error) throw r.error;
  const counted = bookings.data.filter((b) => !b.is_test); // test bookings bring nothing in and earn no commission

  const today = todayInPR();
  const keys = [...new Set([...qr.data.map((q) => q.code.toUpperCase()), ...promos.data.map((p) => p.code), ...partners.data.map((p) => p.code)])];
  const codes = keys.map((code) => {
    const q = qr.data.find((x) => x.code.toUpperCase() === code);
    const promo = promos.data.find((x) => x.code === code);
    const partner = partners.data.find((x) => x.code === code);
    const live = counted.filter((b) => b.payment_status !== 'refunded' && (b.source?.toUpperCase() === code || b.promo_code === code || b.partner_code === code));
    const credited = counted.filter((b) => b.partner_code === code);
    const owed = credited.filter((b) => isPayable(b, today));
    const upcoming = credited.filter((b) => b.payment_status === 'paid' && !b.payout_id && bookingEndDate(b) >= today);
    return {
      code,
      name: q?.name || partner?.name || code,
      path: page(q?.path),
      active: (q || promo || partner).active,
      link: Boolean(q),
      scans: scans.data.filter((x) => x.code.toUpperCase() === code).length,
      bookings: live.length,
      sales: sum(live, 'base_subtotal'),
      discount: promo ? { ...mapPromo(promo), uses: bookings.data.filter((b) => b.promo_code === code && b.payment_status !== 'refunded').length } : null,
      commission: partner ? Number(partner.commission_percent) : 0,
      email: partner?.email || '',
      payoutMethod: partner?.payout_method || '',
      owed: sum(owed, 'commission_amount'),
      owedCount: owed.length,
      upcoming: sum(upcoming, 'commission_amount'),
      paidOut: sum(payouts.data.filter((x) => x.partner_code === code), 'amount')
    };
  });
  return {
    codes,
    payouts: payouts.data.map((x) => ({ id: x.id, createdAt: x.created_at, partnerCode: x.partner_code, amount: Number(x.amount), bookingCount: x.booking_count, paidBy: x.paid_by, reference: x.reference }))
  };
}
