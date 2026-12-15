// /api/operator — Operator Portal
//   POST { email }                      → emails a one-time sign-in link (allow-listed emails only)
//   GET  (Bearer)                       → { role, bookings (with waivers), catalog, requests }
//   POST (Bearer) { action, ... }       → see ACTIONS below
//
// Roles (env vars):  ADMIN_EMAILS = full control  •  OPERATOR_ALLOWED_EMAILS = view + suggest
import { supabase, resend } from '../server/clients.js';
import { isOperatorEmail, operatorFromRequest, createOperatorSignInLink } from '../server/operators.js';
import { getCatalog, publishCatalog } from '../server/catalog.js';
import { waiversForBookings } from '../server/waivers.js';
import { sendChangeRequestEmail, sendChangeDecisionEmail } from '../server/emails.js';
import { siteOrigin, portalLink } from '../server/links.js';
import { sanitizeOfferings, describeCatalogChanges } from '../shared/catalog.js';

const fail = (error, status = 400) => Response.json({ ok: false, error }, { status });

// ---------------------------------------------------------------------------
// Sign-in link
// ---------------------------------------------------------------------------
async function sendSignInLink(request, email) {
  const normalized = String(email || '').trim().toLowerCase();
  // Same reply either way, so the page never reveals who is on the list.
  const reply = Response.json({ ok: true, message: 'If this email is authorized, a sign-in link is on its way.' });
  if (!isOperatorEmail(normalized)) return reply;

  try {
    const link = await createOperatorSignInLink(normalized, portalLink(siteOrigin(request)));
    if (!resend || !process.env.EMAIL_FROM) throw new Error('Resend is not configured');
    const { error } = await resend.emails.send({
      from: process.env.EMAIL_FROM,
      to: normalized,
      subject: 'Your Wheelz Operator Portal sign-in link',
      html: `
        <div style="font-family:Arial,sans-serif;max-width:480px;margin:0 auto;color:#142324">
          <h2 style="color:#0F3D3E">Sign in to the Wheelz Operator Portal</h2>
          <p>Click the button below to sign in. The link works once and expires in 1 hour.</p>
          <p><a href="${link}" style="display:inline-block;background:#0F3D3E;color:#fff;padding:12px 22px;border-radius:999px;text-decoration:none;font-weight:bold">Open Operator Portal</a></p>
          <p style="font-size:12px;color:#6E675F">If you didn't request this, you can ignore this email.</p>
        </div>`
    });
    if (error) throw new Error(error.message);
  } catch (err) {
    console.error('/api/operator sign-in error:', err);
    return fail('Could not send the sign-in link. Please try again.', 500);
  }
  return reply;
}

// ---------------------------------------------------------------------------
// Dashboard data
// ---------------------------------------------------------------------------
const mapBooking = (b, waivers) => ({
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
  guestName: b.guest_name,
  guestEmail: b.guest_email,
  guestPhone: b.guest_phone,
  affiliateId: b.affiliate_id,
  paymentStatus: b.payment_status,
  paidAt: b.paid_at,
  waiverToken: b.waiver_token,
  waivers: waivers || []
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

export async function GET(request) {
  const user = await operatorFromRequest(request);
  if (!user) return fail('Not authorized', 403);

  try {
    const { data, error } = await supabase
      .from('bookings')
      .select('*')
      .eq('payment_status', 'paid')
      .order('booking_date', { ascending: false })
      .limit(500);
    if (error) throw error;

    let requestsQuery = supabase.from('change_requests').select('*').order('created_at', { ascending: false }).limit(100);
    if (user.role !== 'admin') requestsQuery = requestsQuery.eq('requested_by', user.email); // operators see their own
    const [waivers, catalog, requests] = await Promise.all([
      waiversForBookings(data.map((b) => b.id)),
      getCatalog(),
      requestsQuery
    ]);
    if (requests.error) throw requests.error;

    return Response.json({
      ok: true,
      operator: user.email,
      role: user.role,
      bookings: data.map((b) => mapBooking(b, waivers[b.id])),
      catalog,
      requests: requests.data.map(mapRequest)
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
    const proposed = sanitizeOfferings(body.offerings);
    const { offerings: live } = await getCatalog();
    const summary = describeCatalogChanges(live, proposed);
    if (!summary.length) return { status: 400, error: 'There are no changes to submit.' };
    const { data, error } = await supabase
      .from('change_requests')
      .insert({ requested_by: user.email, note: String(body.note || '').trim().slice(0, 1000) || null, summary, proposed_offerings: proposed })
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
    if (decision === 'approved') catalog = { offerings: await publishCatalog(existing.proposed_offerings, user.email) };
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

export async function POST(request) {
  const body = await request.json().catch(() => ({}));
  if (!body.action) return sendSignInLink(request, body.email);

  const user = await operatorFromRequest(request);
  if (!user) return fail('Not authorized', 403);
  const action = ACTIONS[body.action];
  if (!action) return fail('Unknown action');

  try {
    const { status, error, ...result } = await action(user, body, request);
    if (error) return fail(error, status);
    return Response.json({ ok: true, ...result });
  } catch (err) {
    if (err.expose) return fail(err.message, 400); // catalog validation messages
    console.error(`/api/operator ${body.action} error:`, err);
    return fail('Something went wrong. Please try again.', 500);
  }
}
