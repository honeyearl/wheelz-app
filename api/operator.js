// /api/operator
//   POST { email }  → emails a one-time sign-in link, but only to OPERATOR_ALLOWED_EMAILS
//   GET  (Bearer)   → returns live paid bookings for the signed-in operator
import { supabase, resend } from '../server/clients.js';
import { isOperatorEmail, operatorFromRequest, createOperatorSignInLink } from '../server/operators.js';

export async function POST(request) {
  const { email } = await request.json().catch(() => ({}));
  const normalized = String(email || '').trim().toLowerCase();
  // Same reply either way, so the page never reveals who is on the list.
  const reply = Response.json({ ok: true, message: 'If this email is authorized, a sign-in link is on its way.' });
  if (!isOperatorEmail(normalized)) return reply;

  try {
    const origin = new URL(request.url).origin;
    const link = await createOperatorSignInLink(normalized, `${origin}/?operator=1`);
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
    return Response.json({ ok: false, error: 'Could not send the sign-in link. Please try again.' }, { status: 500 });
  }
  return reply;
}

export async function GET(request) {
  const operator = await operatorFromRequest(request);
  if (!operator) return Response.json({ ok: false, error: 'Not authorized' }, { status: 403 });

  const { data, error } = await supabase
    .from('bookings')
    .select('*')
    .eq('payment_status', 'paid')
    .order('booking_date', { ascending: false })
    .limit(500);

  if (error) {
    console.error('/api/operator bookings error:', error);
    return Response.json({ ok: false, error: 'Could not load bookings' }, { status: 500 });
  }

  // Same shape the manifest already uses
  const bookings = data.map((b) => ({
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
    waiverRecord: null
  }));

  return Response.json({ ok: true, operator, bookings });
}
