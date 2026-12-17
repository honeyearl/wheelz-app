import QRCode from 'qrcode';
import { resend } from './clients.js';
import { adminEmails } from './operators.js';
import { waiverLink, checkinLink, portalLink } from './links.js';

const escapeHtml = (v) =>
  String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const money = (n) => `$${Number(n || 0).toFixed(2)}`;
const button = (href, label, color = '#0F3D3E') =>
  `<a href="${escapeHtml(href)}" style="display:inline-block;background:${color};color:#fff;padding:12px 22px;border-radius:999px;text-decoration:none;font-weight:bold">${escapeHtml(label)}</a>`;
const wrap = (inner) => `<div style="font-family:Arial,sans-serif;max-width:560px;margin:0 auto;color:#142324">${inner}</div>`;

// OPERATOR_ALERT_EMAIL may hold one or more addresses. Accepts commas, semicolons or spaces,
// and tolerates pasted formats like [a@x.com](mailto:a@x.com) or <a@x.com>.
const EMAIL_RE = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g;
export function alertEmails() {
  const raw = process.env.OPERATOR_ALERT_EMAIL || '';
  const found = [...new Set((raw.match(EMAIL_RE) || []).map((e) => e.toLowerCase()))];
  if (raw.trim() && found.length === 0) console.warn('OPERATOR_ALERT_EMAIL has no valid email address. Staff alerts are skipped.');
  return found;
}
const alertReplyTo = () => alertEmails()[0];

export const emailConfigured = () => Boolean(resend && process.env.EMAIL_FROM);

/** Sends one email; throws on Resend errors. */
async function send({ to, subject, html, attachments, replyTo, key }) {
  const { error } = await resend.emails.send(
    { from: process.env.EMAIL_FROM, to, subject, html, attachments, replyTo: replyTo || undefined },
    key ? { idempotencyKey: key } : undefined
  );
  if (error) throw new Error(`Resend error: ${error.message}`);
}

// ---------------------------------------------------------------------------
// 1) Booking confirmed (customer receipt with QR) + operator alert
// ---------------------------------------------------------------------------
function customerHtml(b, origin) {
  const fees = (b.fees || [])
    .map((f) => `<tr><td>${escapeHtml(f.name)} (${f.refundable ? 'Refundable' : 'Non-refundable'})</td><td align="right">${money(f.amount)}</td></tr>`)
    .join('');
  return wrap(`
    <h2 style="color:#0F3D3E">You're booked! Wheelz confirmation${b.payment_status === 'cash_due' ? '' : ' &amp; receipt'}</h2>
    ${b.payment_status === 'cash_due'
      ? `<p>Hi ${escapeHtml(b.guest_name)}, your reservation is confirmed.</p>
         <div style="background:#FFF7E6;border:1px solid #F0D49A;border-radius:12px;padding:12px 16px;margin:12px 0"><strong>Pay ${money(b.total_amount)} in cash at check-in.</strong><br/><span style="font-size:13px;color:#5C564E">Exact change is appreciated. You will get a receipt by email once paid.</span></div>`
      : `<p>Hi ${escapeHtml(b.guest_name)}, your payment was received and your reservation is confirmed.</p>`}
    <table cellpadding="0" cellspacing="0" style="margin:16px 0"><tr>
      <td style="padding-right:16px"><img src="cid:wheelz-qr" width="160" height="160" alt="Check-in QR code" style="display:block;border:1px solid #E7E2D8;border-radius:8px"/></td>
      <td style="font-size:14px"><strong style="font-size:18px">${escapeHtml(b.id)}</strong><br/>
        <span style="color:#5C564E">Show this QR code (or booking ID) at check-in.</span></td>
    </tr></table>
    <div style="background:#FDF2EE;border:1px solid #F3C8B8;border-radius:12px;padding:14px 16px;margin:16px 0">
      <strong>Required before departure: ID &amp; safety waiver</strong><br/>
      <span style="font-size:13px;color:#5C564E">Each rider (${escapeHtml(b.quantity)} total) signs once. You can forward this link to your group.</span><br/><br/>
      ${button(waiverLink(origin, b), 'Complete ID & Waiver', '#D95D39')}
    </div>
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
      <tr><td style="border-top:1px solid #ccc"><strong>${b.payment_status === 'cash_due' ? 'Total due in cash at check-in' : 'Total paid'}</strong></td>
          <td align="right" style="border-top:1px solid #ccc"><strong>${money(b.total_amount)} USD</strong></td></tr>
    </table>
    <p style="font-size:13px;color:#5C564E">Please arrive 15 minutes early and bring the same photo ID you upload.
       Reply to this email if you need to make changes.</p>`);
}

function operatorHtml(b, origin) {
  return wrap(`
    <h3>${b.payment_status === 'cash_due' ? `New CASH booking (collect ${money(b.total_amount)} at check-in)` : 'New PAID booking'}: ${escapeHtml(b.id)}</h3>
    <p><strong>Guest:</strong> ${escapeHtml(b.guest_name)} (${escapeHtml(b.guest_email)}${b.guest_phone ? ` • ${escapeHtml(b.guest_phone)}` : ''})<br/>
       <strong>Experience:</strong> ${escapeHtml(b.title)}<br/>
       <strong>Schedule:</strong> ${escapeHtml(b.schedule_summary)}<br/>
       <strong>Qty:</strong> ${escapeHtml(b.quantity)} • <strong>Channel:</strong> ${escapeHtml(b.affiliate_id)}<br/>
       <strong>Total:</strong> ${money(b.total_amount)} USD<br/>
       <strong>Payment:</strong> ${b.payment_intent_id ? `Card (Stripe ${escapeHtml(b.payment_intent_id)})` : 'Cash at check-in'}</p>
    <p>Waivers: 0 of ${escapeHtml(b.quantity)} signed. You'll get an email as each rider completes theirs.</p>
    <p>${button(checkinLink(origin, b.id), 'Open in Operator Portal')}</p>`);
}

/** Sends the customer receipt (with check-in QR) + operator alert. Returns false if email isn't configured. */
export async function sendConfirmationEmails(booking, origin) {
  if (!emailConfigured()) {
    console.warn('Resend not configured; skipping emails for', booking.id);
    return false;
  }
  const qrPng = await QRCode.toBuffer(checkinLink(origin, booking.id), {
    width: 480, margin: 1, color: { dark: '#0F3D3E', light: '#FFFFFF' }
  });

  const sends = [
    send({
      to: booking.guest_email,
      replyTo: alertReplyTo(),
      subject: `Your Wheelz booking is confirmed (${booking.id})`,
      html: customerHtml(booking, origin),
      attachments: [{ filename: `wheelz-${booking.id}.png`, content: qrPng, contentType: 'image/png', contentId: 'wheelz-qr' }],
      key: `customer-v2-${booking.id}`
    })
  ];
  if (alertEmails().length) {
    sends.push(
      send({
        to: alertEmails(),
        subject: `New Wheelz booking: ${booking.id} — ${booking.guest_name} (${money(booking.total_amount)})`,
        html: operatorHtml(booking, origin),
        key: `operator-${booking.id}`
      })
    );
  }
  await Promise.all(sends);
  return true;
}

// ---------------------------------------------------------------------------
// 2) Waiver completed (copy to the booking's guest + operator alert)
// ---------------------------------------------------------------------------
export async function sendWaiverEmails({ booking, waiver, signedCount, signaturePng, origin }) {
  if (!emailConfigured()) return false;
  const progress = `${signedCount} of ${booking.quantity}`;
  const allDone = signedCount >= booking.quantity;
  const signedAt = new Date(waiver.created_at).toLocaleString('en-US', { timeZone: 'America/Puerto_Rico' });

  const customer = send({
    to: booking.guest_email,
    replyTo: alertReplyTo(),
    subject: `Waiver received: ${waiver.signer_name} (${booking.id})`,
    html: wrap(`
      <h2 style="color:#0F3D3E">Signed waiver received</h2>
      <p><strong>${escapeHtml(waiver.signer_name)}</strong> signed the Wheelz safety waiver and uploaded a photo ID for booking
         <strong>${escapeHtml(booking.id)}</strong> (${escapeHtml(booking.title)}, ${escapeHtml(booking.schedule_summary)}).</p>
      <p>Riders signed: <strong>${progress}</strong>.
         ${allDone ? 'Your group is all set.' : `Riders still to sign can use this link: ${button(waiverLink(origin, booking), 'Complete ID & Waiver', '#D95D39')}`}</p>
      <div style="background:#FAF8F5;border:1px solid #E7E2D8;border-radius:12px;padding:14px 16px;font-size:12px;color:#5C564E;white-space:pre-line">${escapeHtml(waiver.terms_text)}</div>
      <p style="font-size:12px;color:#5C564E">Signed ${escapeHtml(signedAt)} (Puerto Rico time) • Version ${escapeHtml(waiver.waiver_version)}</p>
      <img src="cid:wheelz-signature" alt="Signature" width="270" style="border:1px solid #E7E2D8;border-radius:8px"/>
      <p style="font-size:12px;color:#5C564E">Keep this email as your copy of the signed waiver.</p>`),
    attachments: [{ filename: 'signature.png', content: signaturePng, contentType: 'image/png', contentId: 'wheelz-signature' }],
    key: `waiver-customer-${waiver.id}`
  });

  const sends = [customer];
  if (alertEmails().length) {
    sends.push(
      send({
        to: alertEmails(),
        subject: `${allDone ? 'All waivers complete' : 'Waiver signed'}: ${booking.id} — ${waiver.signer_name} (${progress})`,
        html: wrap(`
          <h3>Waiver + ID received for ${escapeHtml(booking.id)}</h3>
          <p><strong>Rider:</strong> ${escapeHtml(waiver.signer_name)}<br/>
             <strong>Booking:</strong> ${escapeHtml(booking.guest_name)} • ${escapeHtml(booking.title)} • ${escapeHtml(booking.schedule_summary)}<br/>
             <strong>Progress:</strong> ${progress} riders signed</p>
          <p>The ID photo is stored privately. View it in the portal:</p>
          <p>${button(checkinLink(origin, booking.id), 'View ID & Waiver')}</p>`),
        key: `waiver-operator-${waiver.id}`
      })
    );
  }
  await Promise.all(sends);
  return true;
}

// ---------------------------------------------------------------------------
// 3) Operator suggestions → admins, and the decision → the operator
// ---------------------------------------------------------------------------
const changeList = (lines) => `<ul>${lines.map((l) => `<li>${escapeHtml(l)}</li>`).join('')}</ul>`;

export async function sendChangeRequestEmail({ request, changes, origin }) {
  const admins = adminEmails();
  if (admins.length === 0) console.warn('Change request email skipped: ADMIN_EMAILS is empty in .env.local / Vercel');
  if (!emailConfigured() || admins.length === 0) return false;
  await send({
    to: admins,
    replyTo: request.requested_by,
    subject: `Wheelz change request from ${request.requested_by}`,
    html: wrap(`
      <h3>An operator suggested catalog changes</h3>
      <p><strong>From:</strong> ${escapeHtml(request.requested_by)}</p>
      ${request.note ? `<p><strong>Note:</strong> ${escapeHtml(request.note)}</p>` : ''}
      ${changeList(changes)}
      <p>${button(portalLink(origin, 'requests'), 'Review in Operator Portal')}</p>`),
    key: `change-request-${request.id}`
  });
  return true;
}

export async function sendChangeDecisionEmail({ request, origin }) {
  if (!emailConfigured()) return false;
  const approved = request.status === 'approved';
  await send({
    to: request.requested_by,
    subject: `Your Wheelz change request was ${approved ? 'approved' : 'declined'}`,
    html: wrap(`
      <h3>Change request ${approved ? 'approved and published' : 'declined'}</h3>
      <p>Reviewed by ${escapeHtml(request.reviewed_by)}.</p>
      ${request.review_note ? `<p><strong>Note:</strong> ${escapeHtml(request.review_note)}</p>` : ''}
      ${changeList(request.summary || [])}
      <p>${button(portalLink(origin, 'requests'), 'Open Operator Portal')}</p>`),
    key: `change-decision-${request.id}-${request.status}`
  });
  return true;
}

// ---------------------------------------------------------------------------
// Partner payout statement
// ---------------------------------------------------------------------------
export async function sendPayoutStatement({ partner, payout, bookings }) {
  if (!emailConfigured() || !partner.email) return false;
  const rows = bookings
    .map((b) => `<tr><td>${escapeHtml(b.id)}</td><td>${escapeHtml(b.title)}</td><td>${escapeHtml(b.booking_date)}</td><td align="right">${money(b.base_subtotal)}</td><td align="right">${money(b.commission_amount)}</td></tr>`)
    .join('');
  await send({
    to: partner.email,
    subject: `Wheelz commission payment: ${money(payout.amount)}`,
    html: wrap(`
      <h2 style="color:#0F3D3E">Your Wheelz commission payment</h2>
      <p>Hi ${escapeHtml(partner.name)}, we sent you <strong>${money(payout.amount)}</strong> for ${payout.booking_count} completed booking(s) with code <strong>${escapeHtml(partner.code)}</strong>.</p>
      ${payout.reference ? `<p><strong>Payment reference:</strong> ${escapeHtml(payout.reference)}</p>` : ''}
      <table width="100%" cellpadding="4" style="border-collapse:collapse;font-size:13px">
        <tr style="text-align:left;border-bottom:1px solid #ccc"><th>Booking</th><th>Experience</th><th>Date</th><th align="right">Price</th><th align="right">Commission</th></tr>
        ${rows}
      </table>
      <p style="font-size:13px;color:#5C564E">Commission is ${escapeHtml(partner.commission_percent)}% of the experience price (taxes and deposits excluded). Thank you for sending riders our way.</p>`),
    key: `payout-${payout.id}`
  });
  return true;
}

// ---------------------------------------------------------------------------
// Cash collected at the dock → customer receipt
// ---------------------------------------------------------------------------
export async function sendCashReceipt(b) {
  if (!emailConfigured()) return false;
  await send({
    to: b.guest_email,
    replyTo: alertReplyTo(),
    subject: `Wheelz receipt: ${money(b.total_amount)} paid in cash (${b.id})`,
    html: wrap(`
      <h2 style="color:#0F3D3E">Payment received, thank you</h2>
      <p>Hi ${escapeHtml(b.guest_name)}, we received your cash payment for booking <strong>${escapeHtml(b.id)}</strong>.</p>
      <table width="100%" cellpadding="4" style="border-collapse:collapse;font-size:14px">
        <tr><td>${escapeHtml(b.title)} (${escapeHtml(b.schedule_summary)})</td><td align="right">${money(b.base_subtotal)}</td></tr>
        <tr><td>PR State IVU (10.5%)</td><td align="right">${money(b.tax1_amount)}</td></tr>
        <tr><td>Municipal IVU (1%)</td><td align="right">${money(b.tax2_amount)}</td></tr>
        ${(b.fees || []).map((f) => `<tr><td>${escapeHtml(f.name)}</td><td align="right">${money(f.amount)}</td></tr>`).join('')}
        <tr><td style="border-top:1px solid #ccc"><strong>Total paid (cash)</strong></td><td align="right" style="border-top:1px solid #ccc"><strong>${money(b.total_amount)} USD</strong></td></tr>
      </table>
      <p style="font-size:13px;color:#5C564E">Paid ${new Date(b.paid_at).toLocaleString('en-US', { timeZone: 'America/Puerto_Rico' })}.</p>`),
    key: `cash-receipt-${b.id}`
  });
  return true;
}
