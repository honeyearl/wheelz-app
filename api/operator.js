// /api/operator — Operator Portal
//   POST { email }                      → emails a one-time sign-in link (allow-listed emails only)
//   GET  (Bearer)                       → { role, bookings (with waivers), catalog, requests }
//   POST (Bearer) { action, ... }       → see ACTIONS below
//
// Roles are explained in server/operators.js. Anyone with user.operatorCode set must only ever
// receive that operator's data: every query here goes through onlyMine() or filters by operatorCode.
import { supabase, resend } from '../server/clients.js';
import { emailSettings, emailActions } from '../server/emailSettings.js';
import { accessFor, operatorFromRequest, createOperatorSignInLink, isMissingTable, runs, loadTeam, teamActions } from '../server/operators.js';
import { getCatalog, publishCatalog, getLocations, locationActions, owns } from '../server/catalog.js';
import { waiversForBookings, parseImageDataUrl } from '../server/waivers.js';
import {
  sendChangeRequestEmail, sendChangeDecisionEmail, sendPayoutStatement, sendCashReceipt, sendCancellationEmails, send, wrap, button
} from '../server/emails.js';
import { normalizeCode, isPayable } from '../server/partners.js';
import { siteOrigin, portalLink } from '../server/links.js';
import { openCarts, sendOffer } from '../server/carts.js';
import { saveCode, deleteCode, loadCodes } from '../server/codes.js';
import { catchMissedPayments } from '../server/payments.js';
import { loadFleet, fleetActions } from '../server/fleet.js';
import { cancelActions } from '../server/cancellations.js';
import { returnActions, returnsFor } from '../server/returns.js';
import { lateActions, lateQuote, mapLate } from '../server/late.js';
import { depositHeld } from '../shared/pricing.js';
import { runReport } from '../server/report.js';
import { transferActions, transferRides } from '../server/transfers.js';
import { sanitizeOfferings, describeCatalogChanges, mergeOperatorOfferings, keepServiceSettings } from '../shared/catalog.js';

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
const mapBooking = (b, waivers, user, returnInfo = null, offerings = []) => ({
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
  isTest: Boolean(b.is_test),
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
  deposit: Number(b.refundable_fees_total || 0),
  depositHeld: b.deposit_returned_at ? 0 : depositHeld({ paid: b.payment_status === 'paid', deposit: Number(b.refundable_fees_total || 0), refunded: Number(b.amount_refunded || 0) }),
  depositReturned: b.deposit_returned == null ? null : Number(b.deposit_returned),
  depositSettledAt: b.deposit_returned_at || null,
  depositSettledBy: b.deposit_returned_by || null,
  depositNote: b.deposit_note || null,
  returnedAt: b.returned_at || null,
  returnInfo,
  late: mapLate(b),
  lateQuote: b.returned_at ? null : lateQuote(b, offerings), // what late time would cost, for the return screen
  source: b.source || null,
  transfer: b.transfer_from ? { from: b.transfer_from, ref: b.transfer_ref || '', paid: Number(b.transfer_paid || 0) } : null,
  cancelReason: b.cancel_reason || null,
  cancelRequestedBy: b.cancel_requested_by || null,
  cancelRequestNote: b.cancel_request_note || null,
  paymentStatus: b.payment_status,
  paymentMethod: b.payment_method || 'card',
  cashCollectedBy: b.cash_collected_by,
  paidAt: b.paid_at,
  waiverToken: b.waiver_token,
  jumpSeats: b.jump_seats || 0,
  // waivers = the riders (one per scooter); secondRiders = the people on jump seats
  waivers: (waivers || []).filter((w) => w.kind !== 'second_rider'),
  secondRiders: (waivers || []).filter((w) => w.kind === 'second_rider')
});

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

async function loadOperators() {
  const { data, error } = await supabase.from('operators').select('*').order('name', { ascending: true });
  if (error) throw error;
  return data.map((o) => ({ code: o.code, name: o.name, active: o.active, share: o.share == null ? null : Number(o.share), feesSplit: Boolean(o.fees_split), logo: o.logo_url || '', page: o.page || o.code, tagline: o.tagline || '', taglineEs: o.tagline_es || '' }));
}

/** Newer features stay empty (with a notice) until supabase/schema.sql is re-run, instead of blocking the dashboard. */
async function loadExtras(user, bookings) {
  const isAdmin = user.role === 'admin';
  let needsUpdate = false;
  const safe = (promise, empty = []) =>
    promise.catch((err) => {
      if (!isMissingTable(err)) throw err;
      needsUpdate = true;
      return empty;
    });
  const [carts, fleet, codes, operators, returns, locations, team, cron, emails] = await Promise.all([
    runs(user) ? safe(openCarts({ operatorCode: user.operatorCode })) : [],
    safe(loadFleet(user.operatorCode)),
    isAdmin ? safe(loadCodes(), { codes: [], payouts: [] }) : { codes: [], payouts: [] },
    user.operatorCode ? [] : safe(loadOperators()),
    safe(returnsFor(bookings.filter((b) => b.returned_at).map((b) => b.id))),
    getLocations(),
    runs(user) ? loadTeam(user) : null,
    isAdmin ? supabase.from('catalog').select('updated_at, updated_by').eq('id', 'cron').maybeSingle() : { data: null },
    isAdmin ? emailSettings() : null
  ]);
  return {
    carts: carts.map(mapCart), fleet, ...codes, returns, team, emails,
    locations: isAdmin ? locations : locations.map(({ operatorCode, ...l }) => l),
    operators: isAdmin ? operators : operators.map(({ code, name }) => ({ code, name })),
    reminders: cron.data ? { at: cron.data.updated_at, note: cron.data.updated_by } : null,
    databaseNeedsUpdate: needsUpdate
  };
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
    // Admins see every request, operators their company's, staff their own
    if (user.role === 'operator') requestsQuery = user.operatorCode ? requestsQuery.eq('operator_code', user.operatorCode) : requestsQuery.is('operator_code', null);
    else if (user.role !== 'admin') requestsQuery = requestsQuery.eq('requested_by', user.email);
    const [waivers, catalog, requests, { returns, ...extras }] = await Promise.all([
      waiversForBookings(data.map((b) => b.id)),
      getCatalog(),
      requestsQuery,
      loadExtras(user, data)
    ]);
    if (requests.error) throw requests.error;

    return Response.json({
      ok: true,
      operator: user.email,
      role: user.role,
      operatorCode: user.operatorCode,
      operatorName: user.operatorName,
      operatorLogo: user.operatorLogo || null,
      bookings: data.map((b) => mapBooking(b, waivers[b.id], user, returns[b.id], catalog.offerings)),
      closedBookings: closedRows.map((b) => mapBooking(b, [], user)),
      rides: user.operatorCode ? transferRides(catalog.offerings, user.operatorCode) : [],
      catalog: user.operatorCode ? { offerings: catalog.offerings.filter((o) => o.operatorCode === user.operatorCode) } : catalog,
      requests: requests.data.map((r) => mapRequest(user.role === 'admin' ? forAdmin(r, catalog.offerings) : r)),
      ...extras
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

  // Admins publish anything; operators publish their own offerings; a Wheelz operator leaves the admin-only settings as they are
  async publishCatalog(user, body) {
    if (!runs(user)) return { status: 403, error: 'Staff send changes for approval instead.' };
    const mine = (list) => (user.operatorCode ? list.filter((o) => o.operatorCode === user.operatorCode) : list);
    let next = body.offerings;
    if (user.operatorCode) next = mergeOperatorOfferings((await getCatalog()).offerings, Array.isArray(body.offerings) ? body.offerings : [], user.operatorCode);
    else if (user.role !== 'admin') next = keepServiceSettings((await getCatalog()).offerings, body.offerings);
    return { catalog: { offerings: mine(await publishCatalog(next, user.email)) } };
  },

  // Admins and operators: a photo for an offering (homepage card and booking page). Answers with its public link;
  // the link is saved with the offering when the catalog is published.
  async uploadOfferingImage(user, body) {
    if (!runs(user)) return { status: 403, error: 'Only admins and operators can add photos.' };
    const image = parseImageDataUrl(body.image, { maxBytes: 3_000_000 });
    if (!image) return { status: 400, error: 'Choose a JPEG, PNG or WebP photo under 3 MB.' };
    const bucket = supabase.storage.from('offerings');
    const path = `${Date.now()}-${crypto.randomUUID().slice(0, 8)}.${image.ext}`;
    const { error } = await bucket.upload(path, image.buffer, { contentType: image.contentType, cacheControl: '31536000' });
    if (error) throw error;
    return { url: bucket.getPublicUrl(path).data.publicUrl };
  },

  // Staff: propose changes for their operator (or an admin) to approve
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

  // Approve (publishes) or decline a suggestion. Operators decide on their own company's.
  async reviewRequest(user, body, request) {
    if (!runs(user)) return { status: 403, error: 'Only admins and operators can approve changes.' };
    const decision = body.decision === 'approve' ? 'approved' : 'rejected';
    const { data: existing } = await supabase.from('change_requests').select('*').eq('id', String(body.requestId || '')).maybeSingle();
    if (!existing || (user.role !== 'admin' && (existing.operator_code || null) !== user.operatorCode)) return { status: 404, error: 'Request not found' };
    if (existing.status !== 'pending') return { status: 409, error: `This request was already ${existing.status}.` };

    let catalog;
    if (decision === 'approved') {
      const { offerings: live } = await getCatalog();
      const proposed = forAdmin(existing, live).proposed_offerings;
      const offerings = await publishCatalog(user.role === 'admin' || user.operatorCode ? proposed : keepServiceSettings(live, proposed), user.email);
      catalog = { offerings: user.operatorCode ? offerings.filter((o) => o.operatorCode === user.operatorCode) : offerings };
    }
    const { data, error } = await supabase
      .from('change_requests')
      .update({ status: decision, reviewed_by: user.email, reviewed_at: new Date().toISOString(), review_note: String(body.note || '').trim().slice(0, 1000) || null })
      .eq('id', existing.id)
      .select()
      .single();
    if (error) throw error;
    await sendChangeDecisionEmail({ request: data, origin: siteOrigin(request) }).catch((e) => console.error(e));
    return { request: mapRequest(user.operatorCode ? data : forAdmin(data, catalog?.offerings || [])), catalog };
  }
};

// Cash at the dock (anyone signed in) + reports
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

  // Money that moved within [from, to] (PR dates), for the Reports tab
  report: (user, body) => runReport(user, body),

  // Admin: a test booking stays on the list and is left out of reports, the Collected tile, partner commissions and operator shares
  async markTest(user, body) {
    if (user.role !== 'admin') return { status: 403, error: 'Only admins can mark test bookings.' };
    const { data: b, error } = await supabase.from('bookings').update({ is_test: body.test === true }).eq('id', String(body.bookingId || '')).select('id, is_test').maybeSingle();
    if (error) throw error;
    if (!b) return { status: 404, error: 'Booking not found.' };
    return { booking: { id: b.id, isTest: Boolean(b.is_test) }, ...(await loadCodes()) };
  }
});

// Cancellations, scooters, returns, locations, team, codes, operators, payment check
Object.assign(ACTIONS, cancelActions, fleetActions, returnActions, lateActions, locationActions, teamActions, emailActions, transferActions, {
  async saveCode(user, body) {
    if (user.role !== 'admin') return { status: 403, error: 'Only admins can manage codes.' };
    const result = await saveCode(user, body.code);
    return result.error ? result : loadCodes();
  },

  async deleteCode(user, body) {
    if (user.role !== 'admin') return { status: 403, error: 'Only admins can manage codes.' };
    const result = await deleteCode(body.code);
    return result.error ? result : loadCodes();
  },

  // Emails one guest a personal discount for the booking they left unfinished
  async sendOffer(user, body, request) {
    if (!runs(user)) return { status: 403, error: 'Only admins and operators can send offers.' };
    const cart = (await openCarts({ operatorCode: user.operatorCode })).find((c) => c.id === body.cartId); // only carts the tab shows
    if (!cart) return { status: 404, error: 'Cart not found.' };
    if (!(await owns(user, cart))) return { status: 403, error: 'This ride is shared with another company. Ask an admin.' };
    const result = await sendOffer(cart, Number(body.percent), siteOrigin(request), user.email);
    return result.error ? result : { carts: (await openCarts({ operatorCode: user.operatorCode })).map(mapCart) };
  },

  async saveOperator(user, body) {
    if (user.role !== 'admin') return { status: 403, error: 'Only admins can manage operators.' };
    const o = body.operator || {};
    const name = String(o.name || '').trim().slice(0, 80);
    const code = String(o.isNew ? name : o.code || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 30);
    if (!name || code.length < 2) return { status: 400, error: 'Enter the operator name.' };
    const share = o.share === '' || o.share == null ? null : Number(o.share);
    if (share !== null && !(share >= 0 && share <= 100)) return { status: 400, error: 'Share is a percent from 0 to 100.' };
    // The operator's logo, shown next to Descubre's in their back office: a link from the photo upload, or empty for none
    const logo = String(o.logo || '').trim();
    if ('logo' in o && logo && !/^(https:\/\/|\/)[^\s"'<>]{1,490}$/.test(logo)) return { status: 400, error: 'That logo could not be saved.' };
    // An optional line under the operator's name on its page, in English and Spanish
    const line = (v) => String(v || '').replace(/\s+/g, ' ').trim().slice(0, 120) || null;
    const tagline = 'tagline' in o ? { tagline: line(o.tagline), tagline_es: line(o.taglineEs) } : {};
    const row = { code, name, active: o.active !== false, ...('share' in o ? { share, fees_split: Boolean(o.feesSplit) } : {}), ...('logo' in o ? { logo_url: logo || null } : {}), ...tagline };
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

// Partner payouts (admin only)
Object.assign(ACTIONS, {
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
    return loadCodes();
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
