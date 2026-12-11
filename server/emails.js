import { resend } from './clients.js';

const escapeHtml = (v) =>
  String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const money = (n) => `$${Number(n || 0).toFixed(2)}`;

function customerHtml(b) {
  const fees = (b.fees || [])
    .map((f) => `<tr><td>${escapeHtml(f.name)} (${f.refundable ? 'Refundable' : 'Non-refundable'})</td><td align="right">${money(f.amount)}</td></tr>`)
    .join('');
  return `
  <div style="font-family:Arial,sans-serif;max-width:560px;margin:0 auto;color:#142324">
    <h2 style="color:#0F3D3E">You're booked! Wheelz confirmation &amp; receipt</h2>
    <p>Hi ${escapeHtml(b.guest_name)}, your payment was received and your reservation is confirmed.</p>
    <p style="font-size:18px"><strong>Booking ID: ${escapeHtml(b.id)}</strong><br/>
       <span style="font-size:13px;color:#5C564E">Show this ID at check-in.</span></p>
    <p><strong>Experience:</strong> ${escapeHtml(b.title)}<br/>
       <strong>Schedule:</strong> ${escapeHtml(b.schedule_summary)}<br/>
       <strong>Meeting point:</strong> ${escapeHtml(b.meeting_point)}<br/>
       <strong>Guests / units:</strong> ${escapeHtml(b.quantity)}</p>
    <h3>Receipt</h3>
    <table width="100%" cellpadding="4" style="border-collapse:collapse;font-size:14px">
      <tr><td>Experience subtotal</td><td align="right">${money(b.base_subtotal)}</td></tr>
      <tr><td>PR State IVU (10.5%)</td><td align="right">${money(b.tax1_amount)}</td></tr>
      <tr><td>Municipal IVU (1%)</td><td align="right">${money(b.tax2_amount)}</td></tr>
      ${fees}
      <tr><td style="border-top:1px solid #ccc"><strong>Total paid</strong></td>
          <td align="right" style="border-top:1px solid #ccc"><strong>${money(b.total_amount)} USD</strong></td></tr>
    </table>
    <p style="font-size:13px;color:#5C564E">Please arrive 15 minutes early and bring a valid photo ID.
       Reply to this email if you need to make changes.</p>
  </div>`;
}

function operatorHtml(b) {
  return `
  <div style="font-family:Arial,sans-serif;color:#142324">
    <h3>New PAID booking: ${escapeHtml(b.id)}</h3>
    <p><strong>Guest:</strong> ${escapeHtml(b.guest_name)} (${escapeHtml(b.guest_email)}${b.guest_phone ? ` • ${escapeHtml(b.guest_phone)}` : ''})<br/>
       <strong>Experience:</strong> ${escapeHtml(b.title)}<br/>
       <strong>Schedule:</strong> ${escapeHtml(b.schedule_summary)}<br/>
       <strong>Qty:</strong> ${escapeHtml(b.quantity)} • <strong>Channel:</strong> ${escapeHtml(b.affiliate_id)}<br/>
       <strong>Total:</strong> ${money(b.total_amount)} USD<br/>
       <strong>Stripe:</strong> ${escapeHtml(b.payment_intent_id)}</p>
  </div>`;
}

/** Sends the customer receipt + operator alert. Throws if Resend rejects either. */
export async function sendConfirmationEmails(booking) {
  if (!resend || !process.env.EMAIL_FROM) {
    console.warn('Resend not configured; skipping emails for', booking.id);
    return false;
  }

  const sends = [
    resend.emails.send(
      {
        from: process.env.EMAIL_FROM,
        to: booking.guest_email,
        replyTo: process.env.OPERATOR_ALERT_EMAIL || undefined,
        subject: `Your Wheelz booking is confirmed (${booking.id})`,
        html: customerHtml(booking)
      },
      { idempotencyKey: `customer-${booking.id}` }
    )
  ];

  if (process.env.OPERATOR_ALERT_EMAIL) {
    sends.push(
      resend.emails.send(
        {
          from: process.env.EMAIL_FROM,
          to: process.env.OPERATOR_ALERT_EMAIL,
          subject: `New Wheelz booking: ${booking.id} — ${booking.guest_name} (${money(booking.total_amount)})`,
          html: operatorHtml(booking)
        },
        { idempotencyKey: `operator-${booking.id}` }
      )
    );
  }

  const results = await Promise.all(sends);
  const failed = results.find((r) => r.error);
  if (failed) throw new Error(`Resend error: ${failed.error.message}`);
  return true;
}
