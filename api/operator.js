// /api/operator — Operator Portal
//   POST { email }                      → emails a one-time sign-in link (allow-listed emails only)
//   GET  (Bearer)                       → { role, bookings (with waivers), catalog, requests }
//   POST (Bearer) { action, ... }       → see ACTIONS below
//
// Roles are explained in server/operators.js. Partner operators (user.operatorCode set) must only ever
// receive their own data: every query here goes through onlyMine() or filters by operatorCode.
import { supabase, resend } from '../server/clients.js';
import { accessFor, operatorFromRequest, createOperatorSignInLink, isMissingTable, adminEmails } from '../server/operators.js';
import { getCatalog, publishCatalog, getLocations, locationActions } from '../server/catalog.js';
import { waiversForBookings } from '../server/waivers.js';
import {
  sendChangeRequestEmail, sendChangeDecisionEmail, sendPayoutStatement, sendCashReceipt, sendCancellationEmails, send, wrap, button
} from '../server/emails.js';
import { normalizeCode, isPayable, bookingEndDate, todayInPR, DEFAULT_COMMISSION_PERCENT } from '../server/partners.js';
import { siteOrigin, portalLink } from '../server/links.js';
import { openCarts } from '../server/carts.js';
import { mapPromo, promoUses } from '../server/promos.js';
import { catchMissedPayments } from '../server/payments.js';
import { loadFleet, fleetActions } from '../server/fleet.js';
import { cancelActions } from '../server/cancellations.js';
import { returnActions, returnsFor } from '../server/returns.js';
import { qrActions, loadQrCodes } from '../server/qr.js';
import { depositHeld } from '../shared/pricing.js';
import { sanitizeOfferings, describeCatalogChanges, mergeOperatorOfferings } from '../shared/catalog.js';

const onlyMine = (query, user) => (user.operatorCode ? query.contains('operator_codes', [user.operatorCode]) : query);
const fail = (error, status = 400) => Response.json({ ok: false, error }, { status });

// ---------------------------------------------------------------------------
// Sign-in link
// ---------------------------------------------------------------------------
async function sendSignInLink(request, email) {
  const normalized = String(email || '').trim().toLowerCase();
  // Same reply either way, so the page never reveals who is on the list.
  const reply = Response.json({ ok: true, message: 'If this email is authorized, a sign-in link is on its way.' });
  try {
    if (!(await accessFor(normalized))) return reply;
    // Send them back to the same site they asked from (localhost while testing, the live site in production).
    const link = await createOperatorSignInLink(normalized, portalLink(new URL(request.url).origin));
    if (!resend || !process.env.EMAIL_FROM) throw new Error('Resend is not configured');
    await send({
      to: normalized,
      subject: 'Your Wheelz Operator Portal sign-in link',
      html: wrap(`
        <h2>Sign in to the Wheelz Operator Portal</h2>
        <p>Click the button below to sign in. The link works once and expires in 1 hour.</p>
        <p>${button(link, 'Open Operator Portal')}</p>
        <p style="font-size:12px;color:#636368">If you didn't request this, you can ignore this email.</p>`)
    });
  } catch (err) {
    console.error('/api/operator sign-in error:', err);
    return fail('Could not send the sign-in link. Please try again.', 500);
  }
  return reply;
}

// ---------------------------------------------------------------------------
// Dashboard data
// ---------------------------------------------------------------------------
const mapBooking = (b, waivers, user, returnInfo = null) => ({
  id: b.id,
  offeringId: b.offering_id,
  title: b.title,
  meetingPoint: b.meeting_point,
  quantity: b.quantity,
  baseSubtotal: Number(b.base_subtotal),
  taxAmount: Number(b.tax1_amount) + Number(b.tax2_amount),
  activeFees: b.fees || [],
  totalAmount: Number(b.total_amount),
  scheduleSummary: b.schedule_summary,
  date: b.booking_date,
  time: b.booking_time,
  leg1Date: b.leg1_date,
  leg1Time: b.leg1_time,
  leg2Date: b.leg2_date,
  leg2Time: b.leg2_time,
  dropoffDate: b.dropoff_date,
  dropoffTime: b.dropoff_time,
  offeringType: b.offering_type,
  createdAt: b.created_at,
  bookedDevice: b.booked_device || null,
  bookedLocation: b.booked_location || null,
  canceledBy: b.canceled_by || null,
  amountRefunded: Number(b.amount_refunded || 0),
  guestName: b.guest_name,
  guestEmail: b.guest_email,
  guestPhone: b.guest_phone,
  affiliateId: user.operatorCode ? null : b.affiliate_id,
  partnerCode: user.operatorCode ? null : b.partner_code,
  commissionAmount: user.role !== 'admin' || b.commission_amount == null ? null : Number(b.commission_amount),
  operatorCodes: user.operatorCode ? [] : b.operator_codes || [],
  promoCode: b.promo_code || null,
  discountAmount: Number(b.discount_amount || 0),
  nonRefundableFees: Number(b.non_refundable_fees_total || 0),
  depositHeld: b.deposit_returned_at ? 0 : depositHeld({ paid: b.payment_status === 'paid', deposit: Number(b.refundable_fees_total || 0), refunded: Number(b.amount_refunded || 0) }),
  depositReturned: b.deposit_returned == null ? null : Number(b.deposit_returned),
  depositSettledAt: b.deposit_returned_at || null,
  depositSettledBy: b.deposit_returned_by || null,
  depositNote: b.deposit_note || null,
  returnedAt: b.returned_at || null,
  returnInfo,
  source: b.source || null,
  cancelReason: b.cancel_reason || null,
  cancelRequestedBy: b.cancel_requested_by || null,
  cancelRequestNote: b.cancel_request_note || null,
  paymentStatus: b.payment_status,
  paymentMethod: b.payment_method || 'card',
  cashCollectedBy: b.cash_collected_by,
  paidAt: b.paid_at,
  waiverToken: b.waiver_token,
  waivers: waivers || []
});

// Admin-only partner summary: what each partner is owed, upcoming, and already paid
async function loadPartners() {
  const [partners, bookings, payouts] = await Promise.all([
    supabase.from('partners').select('*').order('created_at', { ascending: true }),
    supabase
      .from('bookings')
      .select('id, partner_code, title, guest_name, base_subtotal, commission_amount, payment_status, payout_id, booking_date, leg2_date, dropoff_date')
      .not('partner_code', 'is', null)
      .in('payment_status', ['paid', 'refunded'])
      .order('booking_date', { ascending: false })
      .limit(2000),
    supabase.from('partner_payouts').select('*').order('created_at', { ascending: false }).limit(500)
  ]);
  for (const r of [partners, bookings, payouts]) if (r.error) throw r.error;

  const today = todayInPR();
  return {
    partners: partners.data.map((p) => {
      const mine = bookings.data.filter((b) => b.partner_code === p.code);
      const sum = (list) => Math.round(list.reduce((s, b) => s + Number(b.commission_amount || 0), 0) * 100) / 100;
      const owed = mine.filter((b) => isPayable(b, today));
      const upcoming = mine.filter((b) => b.payment_status === 'paid' && !b.payout_id && bookingEndDate(b) >= today);
      return {
        code: p.code,
        name: p.name,
        email: p.email,
        commissionPercent: Number(p.commission_percent),
        payoutMethod: p.payout_method,
        active: p.active,
        paidBookings: mine.filter((b) => b.payment_status === 'paid').length,
        sales: Math.round(mine.filter((b) => b.payment_status === 'paid').reduce((s, b) => s + Number(b.base_subtotal), 0) * 100) / 100,
        owed: sum(owed),
        owedCount: owed.length,
        upcoming: sum(upcoming),
        upcomingCount: upcoming.length,
        paidOut: Math.round(payouts.data.filter((x) => x.partner_code === p.code).reduce((s, x) => s + Number(x.amount), 0) * 100) / 100
      };
    }),
    payouts: payouts.data.map((x) => ({
      id: x.id,
      createdAt: x.created_at,
      partnerCode: x.partner_code,
      amount: Number(x.amount),
      bookingCount: x.booking_count,
      paidBy: x.paid_by,
      reference: x.reference
    }))
  };
}

const mapRequest = (r) => ({
  id: r.id,
  createdAt: r.created_at,
  requestedBy: r.requested_by,
  note: r.note,
  summary: r.summary || [],
  proposedOfferings: r.proposed_offerings,
  status: r.status,
  reviewedBy: r.reviewed_by,
  reviewedAt: r.reviewed_at,
  reviewNote: r.review_note
});

/** A partner operator's request holds only their offerings; admins review it merged into today's live catalog. */
const forAdmin = (r, live) => (r.operator_code && r.status === 'pending' ? { ...r, proposed_offerings: mergeOperatorOfferings(live, r.proposed_offerings, r.operator_code) } : r);

const mapCart = (c) => ({
  id: c.id, createdAt: c.created_at, guestName: c.guest_name, guestEmail: c.guest_email, guestPhone: c.guest_phone, title: c.title,
  scheduleSummary: c.schedule_summary, date: c.booking_date, quantity: c.quantity, totalAmount: Number(c.total_amount), paymentStatus: c.payment_status, reminderSentAt: c.cart_reminder_sent_at || null
});

async function loadPromos() {
  const { data, error } = await supabase.from('promo_codes').select('*').order('created_at', { ascending: false }).limit(500);
  if (error) throw error;
  const shown = data.filter((p) => !p.guest_email); // one-person reminder codes would flood the list
  const uses = await promoUses(shown.map((p) => p.code));
  return shown.map((p) => ({ ...mapPromo(p), uses: uses[p.code] || 0 }));
}

async function loadOperators() {
  const { data, error } = await supabase.from('operators').select('*').order('name', { ascending: true });
  if (error) throw error;
  return data.map((o) => ({ code: o.code, name: o.name, emails: o.emails || [], active: o.active }));
}

/** Newer features stay empty (with a notice) until supabase/schema.sql is re-run, instead of blocking the dashboard. */
async function loadExtras(user, bookings) {
  const isAdmin = user.role === 'admin';
  let needsUpdate = false;
  const safe = (promise) =>
    promise.catch((err) => {
      if (!isMissingTable(err)) throw err;
      needsUpdate = true;
      return [];
    });
  const [carts, fleet, promos, operators, qrCodes, returns, locations] = await Promise.all([
    safe(openCarts({ operatorCode: user.operatorCode })),
    safe(loadFleet(user.operatorCode)),
    isAdmin ? safe(loadPromos()) : [],
    user.operatorCode ? [] : safe(loadOperators()),
    isAdmin ? safe(loadQrCodes()) : [],
    safe(returnsFor(bookings.filter((b) => b.returned_at).map((b) => b.id))),
    getLocations()
  ]);
  return { carts: carts.map(mapCart), fleet, promos, qrCodes, returns, locations: isAdmin ? locations : locations.map(({ operatorCode, ...l }) => l), operators: isAdmin ? operators : operators.map(({ code, name }) => ({ code, name })), databaseNeedsUpdate: needsUpdate };
}

export async function GET(request) {
  const user = await operatorFromRequest(request);
  if (!user) return fail('Not authorized', 403);

  try {
    // Active bookings drive the dashboard; canceled/refunded ones are only for search and history
    const [active, closed] = await Promise.all([
      onlyMine(supabase.from('bookings').select('*').in('payment_status', ['paid', 'cash_due']), user).order('booking_date', { ascending: false }).limit(1000),
      onlyMine(supabase.from('bookings').select('*').or('payment_status.eq.refunded,and(payment_status.eq.canceled,canceled_by.not.is.null)'), user)
        .order('booking_date', { ascending: false })
        .limit(300)
    ]);
    if (active.error) throw active.error;
    const data = active.data;
    const closedRows = closed.error ? [] : closed.data; // never block the dashboard on history

    let requestsQuery = supabase.from('change_requests').select('*').order('created_at', { ascending: false }).limit(100);
    if (user.role !== 'admin') requestsQuery = requestsQuery.eq('requested_by', user.email); // operators see their own
    const [waivers, catalog, requests, { returns, ...extras }] = await Promise.all([
      waiversForBookings(data.map((b) => b.id)),
      getCatalog(),
      requestsQuery,
      loadExtras(user, data)
    ]);
    if (requests.error) throw requests.error;
    const partnerData = user.role === 'admin' ? await loadPartners() : { partners: [], payouts: [] };

    return Response.json({
      ok: true,
      operator: user.email,
      role: user.role,
      operatorCode: user.operatorCode,
      operatorName: user.operatorName,
      bookings: data.map((b) => mapBooking(b, waivers[b.id], user, returns[b.id])),
      closedBookings: closedRows.map((b) => mapBooking(b, [], user)),
      catalog: user.operatorCode ? { offerings: catalog.offerings.filter((o) => o.operatorCode === user.operatorCode) } : catalog,
      requests: requests.data.map((r) => mapRequest(user.role === 'admin' ? forAdmin(r, catalog.offerings) : r)),
      ...extras,
      ...partnerData
    });
  } catch (err) {
    console.error('/api/operator load error:', err);
    return fail('Could not load the dashboard', 500);
  }
}

// ---------------------------------------------------------------------------
// Actions
// ---------------------------------------------------------------------------
const ACTIONS = {
  // Anyone signed in: mark a rider's ID as checked at the dock (or undo)
  async verifyDock(user, body) {
    if (user.operatorCode) {
      const { data: waiver } = await supabase.from('booking_waivers').select('booking_id').eq('id', String(body.waiverId || '')).maybeSingle();
      const { data: mine } = await onlyMine(supabase.from('bookings').select('id').eq('id', waiver?.booking_id || ''), user).maybeSingle();
      if (!mine) return { status: 404, error: 'Waiver not found.' };
    }
    const { error } = await supabase
      .from('booking_waivers')
      .update(body.verified ? { dock_verified_at: new Date().toISOString(), dock_verified_by: user.email } : { dock_verified_at: null, dock_verified_by: null })
      .eq('id', String(body.waiverId || ''));
    if (error) throw error;
    return {};
  },

  // Admin only: publish offerings/prices directly
  async publishCatalog(user, body) {
    if (user.role !== 'admin') return { status: 403, error: 'Only admins can publish changes. Submit them for approval instead.' };
    const offerings = await publishCatalog(body.offerings, user.email);
    return { catalog: { offerings } };
  },

  // Operators (or admins): propose changes for an admin to approve
  async suggestChanges(user, body, request) {
    const { offerings: live } = await getCatalog();
    // Partner operators can only touch their own offerings; merging also enforces their operator code and type of service
    const after = user.operatorCode ? sanitizeOfferings(mergeOperatorOfferings(live, Array.isArray(body.offerings) ? body.offerings : [], user.operatorCode)) : sanitizeOfferings(body.offerings);
    const summary = describeCatalogChanges(live, after);
    if (!summary.length) return { status: 400, error: 'There are no changes to submit.' };
    const proposed = user.operatorCode ? after.filter((o) => o.operatorCode === user.operatorCode) : after;
    const { data, error } = await supabase
      .from('change_requests')
      .insert({ requested_by: user.email, note: String(body.note || '').trim().slice(0, 1000) || null, summary, proposed_offerings: proposed, ...(user.operatorCode ? { operator_code: user.operatorCode } : {}) })
      .select()
      .single();
    if (error) throw error;
    await sendChangeRequestEmail({ request: data, changes: summary, origin: siteOrigin(request) }).catch((e) => console.error(e));
    return { request: mapRequest(data) };
  },

  // Admin only: approve (publishes) or decline a suggestion
  async reviewRequest(user, body, request) {
    if (user.role !== 'admin') return { status: 403, error: 'Only admins can approve changes.' };
    const decision = body.decision === 'approve' ? 'approved' : 'rejected';
    const { data: existing } = await supabase.from('change_requests').select('*').eq('id', String(body.requestId || '')).maybeSingle();
    if (!existing) return { status: 404, error: 'Request not found' };
    if (existing.status !== 'pending') return { status: 409, error: `This request was already ${existing.status}.` };

    let catalog;
    if (decision === 'approved') {
      const { offerings: live } = await getCatalog();
      catalog = { offerings: await publishCatalog(forAdmin(existing, live).proposed_offerings, user.email) };
    }
    const { data, error } = await supabase
      .from('change_requests')
      .update({ status: decision, reviewed_by: user.email, reviewed_at: new Date().toISOString(), review_note: String(body.note || '').trim().slice(0, 1000) || null })
      .eq('id', existing.id)
      .select()
      .single();
    if (error) throw error;
    await sendChangeDecisionEmail({ request: data, origin: siteOrigin(request) }).catch((e) => console.error(e));
    return { request: mapRequest(data), catalog };
  }
};

/** Sales, tax and fees (deposits given back are left out) for a report row. A canceled booking counts only what was really kept. */
function amounts(b) {
  const price = Number(b.base_subtotal);
  const stateIvu = Number(b.tax1_amount);
  const municipalIvu = Number(b.tax2_amount);
  const fees = Number(b.refundable_fees_total || 0) + Number(b.non_refundable_fees_total || 0);
  if (b.payment_status !== 'canceled') return { price, stateIvu, municipalIvu, fees: fees - Number(b.deposit_returned || 0) };
  const kept = Number(b.total_amount) - Number(b.amount_refunded || 0);
  const ride = price + stateIvu + municipalIvu;
  const round = (n) => Math.round(n * 100) / 100;
  return kept + 0.009 >= ride ? { price, stateIvu, municipalIvu, fees: round(kept - ride) } : { price: 0, stateIvu: 0, municipalIvu: 0, fees: round(kept) };
}

// Cash at the dock + reports (any signed-in staff)
Object.assign(ACTIONS, {
  async collectCash(user, body) {
    const update = { payment_status: 'paid', paid_at: new Date().toISOString(), cash_collected_by: user.email };
    const { data: b, error } = await onlyMine(supabase.from('bookings').update(update).eq('id', String(body.bookingId || '')).eq('payment_status', 'cash_due'), user)
      .select()
      .maybeSingle();
    if (error) throw error;
    if (!b) return { status: 409, error: 'This booking is not waiting for cash (it may already be paid).' };
    await sendCashReceipt(b).catch((e) => console.error('Cash receipt email failed:', e));
    return { booking: { id: b.id, paymentStatus: b.payment_status, paidAt: b.paid_at, cashCollectedBy: b.cash_collected_by } };
  },

  // Frees the seats of an unpaid cash booking (no-show or duplicate)
  async cancelCashBooking(user, body) {
    const update = { payment_status: 'canceled', canceled_by: user.email };
    const { data: b, error } = await onlyMine(supabase.from('bookings').update(update).eq('id', String(body.bookingId || '')).eq('payment_status', 'cash_due'), user)
      .select('*')
      .maybeSingle();
    if (error) throw error;
    if (!b) return { status: 409, error: 'Only unpaid cash bookings can be canceled this way. Refresh and try again.' };
    await sendCancellationEmails(b, { kind: 'canceled', by: user.email }).catch((e) => console.error('Cancellation email failed:', e));
    return { canceled: { id: b.id, paymentStatus: 'canceled', amountRefunded: 0, canceledBy: user.email } };
  },

  // Bookings whose tour starts within [from, to] (PR dates), for the Reports tab
  async report(user, body) {
    const DATE = /^\d{4}-\d{2}-\d{2}$/;
    if (!DATE.test(body.from || '') || !DATE.test(body.to || '') || body.from > body.to) return { status: 400, error: 'Pick a valid date range.' };
    // Paid bookings that were canceled count too: money may have been kept
    const { data, error } = await onlyMine(supabase.from('bookings').select('*').or('payment_status.in.(paid,cash_due,refunded),and(payment_status.eq.canceled,paid_at.not.is.null,canceled_by.not.is.null)'), user)
      .gte('booking_date', body.from)
      .lte('booking_date', body.to)
      .order('booking_date', { ascending: true })
      .limit(5000);
    if (error) throw error;
    const isAdmin = user.role === 'admin';
    return {
      rows: data.filter((b) => b.booking_date >= body.from && b.booking_date <= body.to).map((b) => ({
        id: b.id,
        date: b.booking_date,
        time: b.booking_time || b.leg1_time || '',
        experience: b.title,
        guest: b.guest_name,
        email: b.guest_email,
        phone: b.guest_phone || '',
        guests: b.quantity,
        status: b.payment_status,
        method: b.payment_method || 'card',
        ...amounts(b),
        total: Number(b.total_amount),
        refunded: Number(b.amount_refunded || 0),
        partner: user.operatorCode ? '' : b.partner_code || '',
        commission: isAdmin ? Number(b.commission_amount || 0) : null,
        depositReturned: Number(b.deposit_returned || 0),
        source: b.source || '',
        discount: Number(b.discount_amount || 0),
        promo: b.promo_code || '',
        operator: user.operatorCode ? user.operatorName : (b.operator_codes || []).join(', ') || 'Wheelz',
        bookedAt: b.created_at
      }))
    };
  }
});

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

// Cancellations, scooters, promo codes, operators, payment check
Object.assign(ACTIONS, cancelActions, fleetActions, returnActions, qrActions, locationActions, {
  async savePromo(user, body) {
    if (user.role !== 'admin') return { status: 403, error: 'Only admins can manage promo codes.' };
    const p = body.promo || {};
    const code = normalizeCode(p.code);
    const value = Math.round(Number(p.value) * 100) / 100;
    const maxUses = p.maxUses === '' || p.maxUses == null ? null : Number(p.maxUses);
    if (code.length < 3) return { status: 400, error: 'Code must be at least 3 letters or numbers (for example SUMMER15).' };
    if (!['percent', 'amount', 'hourly'].includes(p.kind)) return { status: 400, error: 'Pick a discount type.' };
    if (!(value > 0 && value <= (p.kind === 'percent' ? 100 : 10000))) return { status: 400, error: p.kind === 'percent' ? 'Enter a percentage from 1 to 100.' : 'Enter a dollar amount above 0.' };
    if (maxUses !== null && !(Number.isInteger(maxUses) && maxUses > 0)) return { status: 400, error: 'Maximum uses must be a whole number, or leave it empty.' };
    if (p.expiresOn && !/^\d{4}-\d{2}-\d{2}$/.test(p.expiresOn)) return { status: 400, error: 'Pick a valid end date.' };
    const row = {
      code, kind: p.kind, value, expires_on: p.expiresOn || null, max_uses: maxUses, active: p.active !== false,
      offering_ids: (Array.isArray(p.offeringIds) ? p.offeringIds : []).filter((id) => /^[a-z0-9-]{1,60}$/.test(id)).slice(0, 50)
    };
    const { error } = p.isNew ? await supabase.from('promo_codes').insert({ ...row, created_by: user.email }) : await supabase.from('promo_codes').update(row).eq('code', code);
    if (error?.code === '23505') return { status: 409, error: `The code ${code} already exists.` };
    if (error) throw error;
    return { promos: await loadPromos() };
  },

  async saveOperator(user, body) {
    if (user.role !== 'admin') return { status: 403, error: 'Only admins can manage operators.' };
    const o = body.operator || {};
    const name = String(o.name || '').trim().slice(0, 80);
    const code = String(o.isNew ? name : o.code || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 30);
    const emails = [...new Set((Array.isArray(o.emails) ? o.emails : []).map((e) => String(e).trim().toLowerCase()).filter(Boolean))].slice(0, 20);
    if (!name || code.length < 2) return { status: 400, error: 'Enter the operator name.' };
    const bad = emails.find((e) => !EMAIL.test(e));
    if (bad) return { status: 400, error: `"${bad}" is not a valid email.` };
    const admin = emails.find((e) => adminEmails().includes(e));
    if (admin) return { status: 400, error: `${admin} is a Wheelz admin and already sees everything.` };
    const clash = (await loadOperators()).find((x) => x.code !== code && x.emails.some((e) => emails.includes(e)));
    if (clash) return { status: 409, error: `One of these emails already belongs to ${clash.name}.` };
    const row = { code, name, emails, active: o.active !== false };
    const { error } = o.isNew ? await supabase.from('operators').insert(row) : await supabase.from('operators').update(row).eq('code', code);
    if (error?.code === '23505') return { status: 409, error: `${name} already exists.` };
    if (error) throw error;
    return { operators: await loadOperators() };
  },

  // Admin: compare unpaid checkouts from the last 30 days with Stripe
  async syncPayments(user, _body, request) {
    if (user.role !== 'admin') return { status: 403, error: 'Only admins can check payments.' };
    return catchMissedPayments(siteOrigin(request), 30);
  }
});

// Partner management (admin only)
Object.assign(ACTIONS, {
  async savePartner(user, body) {
    if (user.role !== 'admin') return { status: 403, error: 'Only admins can manage partners.' };
    const p = body.partner || {};
    const code = normalizeCode(p.code);
    const name = String(p.name || '').trim().slice(0, 120);
    const email = String(p.email || '').trim().toLowerCase().slice(0, 200) || null;
    const percent = p.commissionPercent === '' || p.commissionPercent == null ? DEFAULT_COMMISSION_PERCENT : Number(p.commissionPercent);
    if (code.length < 3) return { status: 400, error: 'Code must be at least 3 letters or numbers (for example MARIA10).' };
    if (!name) return { status: 400, error: 'Enter the partner name.' };
    if (email && !EMAIL.test(email)) return { status: 400, error: 'Enter a valid partner email.' };
    if (!(percent >= 0 && percent <= 50)) return { status: 400, error: 'Commission must be between 0% and 50%.' };

    const row = { code, name, email, commission_percent: percent, payout_method: String(p.payoutMethod || '').trim().slice(0, 200) || null, active: p.active !== false };
    const { error } = p.isNew
      ? await supabase.from('partners').insert(row)
      : await supabase.from('partners').update(row).eq('code', code);
    if (error?.code === '23505') return { status: 409, error: `The code ${code} is already taken.` };
    if (error) throw error;
    return loadPartners();
  },

  // Records that the admin paid a partner everything owed for completed tours
  async recordPayout(user, body) {
    if (user.role !== 'admin') return { status: 403, error: 'Only admins can record payouts.' };
    const code = normalizeCode(body.partnerCode);
    const { data: partner } = await supabase.from('partners').select('*').eq('code', code).maybeSingle();
    if (!partner) return { status: 404, error: 'Partner not found' };

    const { data: rows, error } = await supabase
      .from('bookings')
      .select('*')
      .eq('partner_code', code)
      .eq('payment_status', 'paid')
      .is('payout_id', null);
    if (error) throw error;
    const due = rows.filter((b) => isPayable(b));
    const amount = Math.round(due.reduce((s, b) => s + Number(b.commission_amount), 0) * 100) / 100;
    if (!due.length || amount <= 0) return { status: 400, error: 'Nothing is owed to this partner right now.' };
    if (Math.abs(amount - Number(body.expectedAmount)) > 0.009) {
      return { status: 409, error: 'The amount owed changed. Refresh and try again.' };
    }

    const { data: payout, error: payoutError } = await supabase
      .from('partner_payouts')
      .insert({ partner_code: code, amount, booking_count: due.length, paid_by: user.email, reference: String(body.reference || '').trim().slice(0, 200) || null })
      .select()
      .single();
    if (payoutError) throw payoutError;
    const { error: linkError } = await supabase.from('bookings').update({ payout_id: payout.id }).in('id', due.map((b) => b.id)).is('payout_id', null);
    if (linkError) throw linkError;

    await sendPayoutStatement({ partner, payout, bookings: due }).catch((e) => console.error('Payout statement email failed:', e));
    return loadPartners();
  }
});

export async function POST(request) {
  const body = await request.json().catch(() => ({}));
  if (!body.action) return sendSignInLink(request, body.email);

  const user = await operatorFromRequest(request);
  if (!user) return fail('Not authorized', 403);
  const action = Object.hasOwn(ACTIONS, body.action) && ACTIONS[body.action];
  if (!action) return fail('Unknown action');

  try {
    const { status, error, ...result } = await action(user, body, request);
    if (error) return fail(error, status);
    return Response.json({ ok: true, ...result });
  } catch (err) {
    if (err.expose) return fail(err.message, 400); // catalog validation messages
    console.error(`/api/operator ${body.action} error:`, err);
    if (isMissingTable(err)) return fail('The database needs an update first: re-run supabase/schema.sql in Supabase.', 503);
    return fail('Something went wrong. Please try again.', 500);
  }
}
