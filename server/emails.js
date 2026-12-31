import QRCode from 'qrcode';
import { resend } from './clients.js';
import { alertsFor, deciders, replyEmails } from './operators.js';
import { emailSettings } from './emailSettings.js';
import { guestOn } from '../shared/emails.js';
import { WAIVER_BUCKET } from './waivers.js';
import { supabase } from './clients.js';
import { waiverLink, checkinLink, portalLink, resumeLink, unsubscribeLink } from './links.js';
import { feeLabel } from '../shared/pricing.js';
import { locationNames, locationIds } from '../shared/capacity.js';
import { getCatalog, getLocations } from './catalog.js';
import { LOGO_PNG_BASE64, LOGO_WIDTH, LOGO_HEIGHT, DESCUBRE_PNG_BASE64, DESCUBRE_WIDTH, DESCUBRE_HEIGHT } from './logo.js';

const escapeHtml = (v) =>
  String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const money = (n) => `$${Number(n || 0).toFixed(2)}`;
// Brand colors (match the website): yellow, charcoal, orange, green, greys
export const BRAND = { yellow: '#FEC008', charcoal: '#3D3D40', orange: '#F96015', green: '#5F7F16', red: '#D9251C', grey: '#636368', light: '#F6F6F6', line: '#ECECEC' };

export const button = (href, label, color = BRAND.charcoal, text = '#FFFFFF') =>
  `<a href="${escapeHtml(href)}" style="display:inline-block;background:${color};color:${text};padding:12px 22px;border-radius:999px;text-decoration:none;font-weight:bold">${escapeHtml(label)}</a>`;

// Where the two logos lead: the operator's page on the booking site, and the Descubre homepage.
const storeBase = () => (process.env.PUBLIC_SITE_URL || 'https://book.descubrecatano.com').replace(/\/$/, '');
const DESCUBRE_HOME = 'https://descubrecatano.com';
const logoLink = (href, inner) => `<a href="${escapeHtml(href)}" style="display:inline-block;text-decoration:none;color:${BRAND.charcoal}">${inner}</a>`;
/** The operator's mark in the header: its logo when it has one an email can show, else its name. */
const operatorMark = (brand) => (brand.logo
  ? `<img src="${escapeHtml(brand.logo)}" height="40" alt="${escapeHtml(brand.name)}" style="display:block;border:0;height:40px;max-width:220px"/>`
  : `<div style="font-size:24px;font-weight:700;line-height:1.2;color:${BRAND.charcoal}">${escapeHtml(brand.name)}</div>`);

// Every email: yellow header with the operator's logo and the Descubre logo beside it (each opens its own page), white card, small footer.
// `brand` = { name, logo, page } is the operator a guest booked with (brandOf); without it the header is Wheelz's.
// The logos are attached inline by send() whenever an email uses cid:wheelz-logo or cid:descubre-logo.
export const wrap = (inner, brand) => `<div style="background:${BRAND.light};padding:24px 12px;font-family:Poppins,Arial,Helvetica,sans-serif;color:${BRAND.charcoal}">
  <div style="max-width:560px;margin:0 auto;background:#FFFFFF;border-radius:16px;overflow:hidden;border:1px solid ${BRAND.line}">
    <div style="background:${BRAND.yellow};padding:18px 24px">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse"><tr>
        <td align="left" valign="middle">
      ${logoLink(`${storeBase()}/${brand ? encodeURIComponent(brand.page) : 'wheelz'}`, brand ? operatorMark(brand) : `<img src="cid:wheelz-logo" width="${Math.round(LOGO_WIDTH / 2)}" height="${Math.round(LOGO_HEIGHT / 2)}" alt="wheelz" style="display:block;border:0"/>`)}
      <div style="font-size:12px;color:${BRAND.charcoal};margin-top:4px">by descubre cataño</div>
        </td>
        <td align="right" valign="middle">${logoLink(DESCUBRE_HOME, `<img src="cid:descubre-logo" width="${Math.round(DESCUBRE_WIDTH / 2)}" height="${Math.round(DESCUBRE_HEIGHT / 2)}" alt="Descubre Cataño" style="display:block;border:0"/>`)}</td>
      </tr></table>
    </div>
    <div style="padding:8px 24px 20px;font-size:14px;line-height:1.5">${inner}</div>
  </div>
  <div style="max-width:560px;margin:12px auto 0;text-align:center;font-size:11px;color:${BRAND.grey}">${brand ? `${escapeHtml(brand.name)} • bookings by descubre cataño` : 'wheelz by descubre cataño • Cataño, Puerto Rico'}</div>
</div>`;
const LOGO_ATTACHMENT = { filename: 'wheelz-logo.png', content: Buffer.from(LOGO_PNG_BASE64, 'base64'), contentType: 'image/png', contentId: 'wheelz-logo' };
const DESCUBRE_ATTACHMENT = { filename: 'descubre-logo.png', content: Buffer.from(DESCUBRE_PNG_BASE64, 'base64'), contentType: 'image/png', contentId: 'descubre-logo' };

const alertReplyTo = () => replyEmails()[0];

/**
 * Whose name and logo a guest email carries beside Descubre's: the one operator serving the booking.
 * Null = Wheelz (its own bookings, ones shared between operators, or an operator that cannot be read).
 */
async function brandOf(b) {
  const codes = b?.operator_codes || [];
  if (codes.length !== 1 || codes[0] === 'wheelz') return null;
  try {
    const { data } = await supabase.from('operators').select('*').eq('code', codes[0]).maybeSingle();
    if (!data?.name || data.active === false) return null;
    const logo = String(data.logo_url || '');
    const shown = /\.svg(\?|$)/i.test(logo) ? '' : logo.startsWith('/') ? `${storeBase()}${logo}` : logo; // email apps do not show SVG
    return { name: String(data.name), logo: shown, page: data.page || data.code };
  } catch {
    return null;
  }
}
const named = (brand) => brand?.name || 'Wheelz';

export const emailConfigured = () => Boolean(resend && process.env.EMAIL_FROM);

/** Sends one email; throws on Resend errors. */
export async function send({ to, subject, html, attachments, replyTo, key, headers }) {
  const logos = [html.includes('cid:wheelz-logo') && LOGO_ATTACHMENT, html.includes('cid:descubre-logo') && DESCUBRE_ATTACHMENT].filter(Boolean);
  const files = logos.length ? [...logos, ...(attachments || [])] : attachments;
  const { error } = await resend.emails.send(
    { from: process.env.EMAIL_FROM, to, subject, html, attachments: files, replyTo: replyTo || undefined, headers },
    key ? { idempotencyKey: key } : undefined
  );
  if (error) throw new Error(`Resend error: ${error.message}`);
}

/** Alerts the Wheelz team and, separately, each operator serving the booking. `alert` is the kind each person can switch off (shared/emails.js); `b.places` narrows it to the people who follow those locations. */
async function alertStaff(b, { subject, html, key, alert, settings }) {
  const { wheelz, byOperator } = await alertsFor(b.operator_codes, alert, settings || (await emailSettings()), b.places);
  const groups = [[wheelz, key], ...Object.entries(byOperator).map(([code, emails]) => [emails, `${key}-${code}`])];
  await Promise.all(groups.filter(([to]) => to.length).map(([to, k]) => send({ to, subject, html, key: k })));
}

/** Adds `location` (the place's name) and `places` (its ids) to a booking for its emails. Left empty when it has none or the lookup fails: the email still goes out, to everyone. */
async function withLocation(b) {
  const found = await Promise.all([getCatalog(), getLocations()])
    .then(([{ offerings }, locations]) => ({ location: locationNames(b, offerings, locations), places: locationIds(b, offerings) }))
    .catch((e) => { console.error(`Location lookup failed for ${b.id}:`, e); return { location: '', places: [] }; });
  return { ...b, ...found };
}
const locationLine = (b) => (b.location ? `<strong>Location:</strong> ${escapeHtml(b.location)}<br/>` : '');

/** The people who decide on a request, minus those who switched request emails off. */
const requestDeciders = async (operatorCode, places) => deciders(operatorCode, await emailSettings(), places);

/** Tax lines, left out when the offering has taxes switched off. */
const taxRows = (b) =>
  [['PR State IVU (10.5%)', b.tax1_amount], ['Municipal IVU (1%)', b.tax2_amount]]
    .filter(([, amount]) => Number(amount) > 0)
    .map(([name, amount]) => `<tr><td>${name}</td><td align="right">${money(amount)}</td></tr>`)
    .join('');

const receiptRows = (b) => {
  const discount = Number(b.discount_amount || 0);
  return `${discount > 0
    ? `<tr><td>Experience price</td><td align="right">${money(Number(b.base_subtotal) + discount)}</td></tr>
       <tr><td>Promo ${escapeHtml(b.promo_code)}</td><td align="right">-${money(discount)}</td></tr>`
    : ''}<tr><td>Experience subtotal</td><td align="right">${money(b.base_subtotal)}</td></tr>`;
};

// ---------------------------------------------------------------------------
// 1) Booking confirmed (customer receipt with QR) + operator alert
// ---------------------------------------------------------------------------
function customerHtml(b, origin, brand) {
  const fees = (b.fees || [])
    .map((f) => `<tr><td>${escapeHtml(feeLabel(f))} (${f.refundable ? 'Refundable' : 'Non-refundable'})</td><td align="right">${money(f.amount)}</td></tr>`)
    .join('');
  return wrap(`
    <h2 style="color:#3D3D40">You're booked! ${escapeHtml(named(brand))} confirmation${b.payment_status === 'cash_due' ? '' : ' &amp; receipt'}</h2>
    ${b.payment_status === 'cash_due'
      ? `<p>Hi ${escapeHtml(b.guest_name)}, your reservation is confirmed.</p>
         <div style="background:#FFF8E1;border:1px solid #FEC008;border-radius:12px;padding:12px 16px;margin:12px 0"><strong>Pay ${money(b.total_amount)} in cash at check-in.</strong><br/><span style="font-size:13px;color:#636368">Exact change is appreciated. You will get a receipt by email once paid.</span></div>`
      : `<p>Hi ${escapeHtml(b.guest_name)}, your payment was received and your reservation is confirmed.</p>`}
    <table cellpadding="0" cellspacing="0" style="margin:16px 0"><tr>
      <td style="padding-right:16px"><img src="cid:wheelz-qr" width="160" height="160" alt="Check-in QR code" style="display:block;border:1px solid #ECECEC;border-radius:8px"/></td>
      <td style="font-size:14px"><strong style="font-size:18px">${escapeHtml(b.id)}</strong><br/>
        <span style="color:#636368">Show this QR code (or booking ID) at check-in.</span></td>
    </tr></table>
    <div style="background:#FFF8E1;border:1px solid #FEC008;border-radius:12px;padding:14px 16px;margin:16px 0">
      <strong>Required before departure: ID &amp; safety waiver</strong><br/>
      <span style="font-size:13px;color:#636368">Each rider (${escapeHtml(b.quantity)} total) signs once. You can forward this link to your group.</span><br/><br/>
      ${button(waiverLink(origin, b), 'Complete ID & Waiver', '#F96015')}
    </div>
    <p><strong>Experience:</strong> ${escapeHtml(b.title)}<br/>
       ${locationLine(b)}<strong>Schedule:</strong> ${escapeHtml(b.schedule_summary)}<br/>
       <strong>Meeting point:</strong> ${escapeHtml(b.meeting_point)}<br/>
       <strong>Guests / units:</strong> ${escapeHtml(b.quantity)}</p>
    <h3>Receipt</h3>
    <table width="100%" cellpadding="4" style="border-collapse:collapse;font-size:14px">
      ${receiptRows(b)}
      ${taxRows(b)}
      ${fees}
      <tr><td style="border-top:1px solid #ccc"><strong>${b.payment_status === 'cash_due' ? 'Total due in cash at check-in' : 'Total paid'}</strong></td>
          <td align="right" style="border-top:1px solid #ccc"><strong>${money(b.total_amount)} USD</strong></td></tr>
    </table>
    <p style="font-size:13px;color:#636368">Please arrive 15 minutes early and bring the same photo ID you upload.
       Reply to this email if you need to make changes.</p>`, brand);
}

function operatorHtml(b, origin) {
  return wrap(`
    <h3>${b.payment_status === 'cash_due' ? `New CASH booking (collect ${money(b.total_amount)} at check-in)` : 'New PAID booking'}: ${escapeHtml(b.id)}</h3>
    <p><strong>Guest:</strong> ${escapeHtml(b.guest_name)} (${escapeHtml(b.guest_email)}${b.guest_phone ? ` • ${escapeHtml(b.guest_phone)}` : ''})<br/>
       <strong>Experience:</strong> ${escapeHtml(b.title)}<br/>
       ${locationLine(b)}<strong>Schedule:</strong> ${escapeHtml(b.schedule_summary)}<br/>
       <strong>Qty:</strong> ${escapeHtml(b.quantity)} • <strong>Channel:</strong> ${escapeHtml(b.affiliate_id)}<br/>
       <strong>Total:</strong> ${money(b.total_amount)} USD<br/>
       <strong>Payment:</strong> ${b.payment_intent_id ? `Card (Stripe ${escapeHtml(b.payment_intent_id)})` : 'Cash at check-in'}</p>
    <p>Waivers: 0 of ${escapeHtml(b.quantity)} signed. You'll get an email as each rider completes theirs.</p>
    <p>${button(checkinLink(origin, b.id), 'Open in Operator Portal')}</p>`);
}

/** Sends the customer receipt (with check-in QR) + operator alert. Returns false if email isn't configured. */
export async function sendConfirmationEmails(row, origin) {
  if (!emailConfigured()) {
    console.warn('Resend not configured; skipping emails for', row.id);
    return false;
  }
  const booking = await withLocation(row);
  const qrPng = await QRCode.toBuffer(checkinLink(origin, booking.id), {
    width: 480, margin: 1, color: { dark: '#3D3D40', light: '#FFFFFF' }
  });

  const settings = await emailSettings();
  const brand = await brandOf(booking);
  const sends = !guestOn(settings, 'confirmation') ? [] : [
    send({
      to: booking.guest_email,
      replyTo: alertReplyTo(),
      subject: `Your ${named(brand)} booking is confirmed (${booking.id})`,
      html: customerHtml(booking, origin, brand),
      attachments: [{ filename: `wheelz-${booking.id}.png`, content: qrPng, contentType: 'image/png', contentId: 'wheelz-qr' }],
      key: `customer-v2-${booking.id}`
    })
  ];
  sends.push(
    alertStaff(booking, {
      subject: `New Wheelz booking: ${booking.id} — ${booking.guest_name} (${money(booking.total_amount)})`,
      html: operatorHtml(booking, origin),
      key: `operator-${booking.id}`,
      alert: 'booking', settings
    })
  );
  await Promise.all(sends);
  return true;
}

// ---------------------------------------------------------------------------
// 2) Waivers complete: one email per booking once every rider and second rider has signed
//    (signed forms attached for the guest; staff get a link to the portal)
// ---------------------------------------------------------------------------
const MAX_ATTACHED = 20 * 1024 * 1024; // stays well under the email size limit

async function signedForms(waivers, fresh) {
  const files = [];
  let size = 0;
  for (const w of waivers) {
    if (!w.pdf_path) continue;
    let content = fresh?.id === w.id ? fresh.pdf : null;
    if (!content) {
      const { data, error } = await supabase.storage.from(WAIVER_BUCKET).download(w.pdf_path);
      if (error || !data) { console.error(`Signed form ${w.pdf_path} could not be read:`, error?.message); continue; }
      content = Buffer.from(await data.arrayBuffer());
    }
    size += content.length;
    if (size > MAX_ATTACHED) break;
    const name = String(w.signer_name || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^A-Za-z0-9]+/g, '-').replace(/^-|-$/g, '') || w.id;
    files.push({ id: w.id, filename: `WHEELZ-${w.kind === 'second_rider' ? 'Second-Rider-Form' : 'Agreement'}-${name}.pdf`, content, contentType: 'application/pdf' });
  }
  return files;
}

/** `riders` and `seconds` are every signed form on the booking; `fresh` = { id, pdf } for the one just signed. Sends nothing until the group is complete. */
export async function sendWaiverEmails({ booking, riders, seconds = [], fresh = null, origin }) {
  if (!emailConfigured()) return false;
  const seats = booking.jump_seats || 0;
  if (riders.length < booking.quantity || seconds.length < seats) return false;
  const settings = await emailSettings();
  const { location, places } = await withLocation(booking);
  const all = [...riders, ...seconds];
  const last = all.reduce((a, w) => (new Date(w.created_at) > new Date(a.created_at) ? w : a), all[0]);
  const when = (w) => new Date(w.created_at).toLocaleString('en-US', { timeZone: 'America/Puerto_Rico' });
  const line = (w, staff) => `<li><strong>${escapeHtml(w.signer_name)}</strong>${w.kind === 'second_rider' ? ' (second rider)' : ''}${staff && w.form?.under21 ? ' <strong style="color:#D9251C">(under 21)</strong>' : ''} • ${escapeHtml(when(w))}</li>`;
  const about = `<strong>${escapeHtml(booking.id)}</strong> (${escapeHtml(booking.title)}, ${escapeHtml(booking.schedule_summary)})`;

  const sends = [];
  if (guestOn(settings, 'waiver')) {
    const files = await signedForms(all, fresh);
    const brand = await brandOf(booking);
    const attached = new Set(files.map((f) => f.id));
    // A form with no PDF still gets its full text in the email, once per version
    const texts = [...new Map(all.filter((w) => !attached.has(w.id)).map((w) => [w.waiver_version, w.terms_text])).values()];
    sends.push(send({
      to: booking.guest_email,
      replyTo: alertReplyTo(),
      subject: `Waivers complete (${booking.id})`,
      html: wrap(`
        <h2 style="color:#3D3D40">Signed waivers received</h2>
        <p>Everyone has signed for booking ${about}. Your group is all set.</p>
        <ul>${all.map((w) => line(w, false)).join('')}</ul>
        ${texts.map((t) => `<div style="background:#F6F6F6;border:1px solid #ECECEC;border-radius:12px;padding:14px 16px;font-size:12px;color:#636368;white-space:pre-line">${escapeHtml(t)}</div>`).join('')}
        <p style="font-size:12px;color:#636368">Times are Puerto Rico time. Keep this email as your copy of the signed waivers.</p>`, brand),
      attachments: files.map(({ id, ...file }) => file),
      key: `waivers-customer-${booking.id}-${last.id}`
    }));
  }
  sends.push(
    alertStaff({ ...booking, places }, {
      subject: `All waivers complete: ${booking.id} — ${booking.guest_name}`,
      html: wrap(`
        <h3>All waivers complete for ${escapeHtml(booking.id)}</h3>
        <p><strong>Booking:</strong> ${escapeHtml(booking.guest_name)} • ${escapeHtml(booking.title)} • ${escapeHtml(booking.schedule_summary)}${location ? `<br/><strong>Location:</strong> ${escapeHtml(location)}` : ''}</p>
        <ul>${all.map((w) => line(w, true)).join('')}</ul>
        <p>${button(checkinLink(origin, booking.id), 'View ID & Waiver')}</p>`),
      key: `waivers-operator-${booking.id}-${last.id}`,
      alert: 'waiver', settings
    })
  );
  await Promise.all(sends);
  return true;
}

// ---------------------------------------------------------------------------
// 3) Operator suggestions → admins, and the decision → the operator
// ---------------------------------------------------------------------------
const changeList = (lines) => `<ul>${lines.map((l) => `<li>${escapeHtml(l)}</li>`).join('')}</ul>`;

export async function sendChangeRequestEmail({ request, changes, origin }) {
  const admins = await requestDeciders(request.operator_code);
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
      <h2 style="color:#3D3D40">Your Wheelz commission payment</h2>
      <p>Hi ${escapeHtml(partner.name)}, we sent you <strong>${money(payout.amount)}</strong> for ${payout.booking_count} completed booking(s) with code <strong>${escapeHtml(partner.code)}</strong>.</p>
      ${payout.reference ? `<p><strong>Payment reference:</strong> ${escapeHtml(payout.reference)}</p>` : ''}
      <table width="100%" cellpadding="4" style="border-collapse:collapse;font-size:13px">
        <tr style="text-align:left;border-bottom:1px solid #ccc"><th>Booking</th><th>Experience</th><th>Date</th><th align="right">Price</th><th align="right">Commission</th></tr>
        ${rows}
      </table>
      <p style="font-size:13px;color:#636368">Commission is ${escapeHtml(partner.commission_percent)}% of the experience price (taxes and deposits excluded). Thank you for sending riders our way.</p>`),
    key: `payout-${payout.id}`
  });
  return true;
}

// ---------------------------------------------------------------------------
// Cash collected at the dock → customer receipt
// ---------------------------------------------------------------------------
export async function sendCashReceipt(b) {
  if (!emailConfigured() || !guestOn(await emailSettings(), 'cashReceipt')) return false;
  const brand = await brandOf(b);
  await send({
    to: b.guest_email,
    replyTo: alertReplyTo(),
    subject: `${named(brand)} receipt: ${money(b.total_amount)} paid in cash (${b.id})`,
    html: wrap(`
      <h2 style="color:#3D3D40">Payment received, thank you</h2>
      <p>Hi ${escapeHtml(b.guest_name)}, we received your cash payment for booking <strong>${escapeHtml(b.id)}</strong>.</p>
      <table width="100%" cellpadding="4" style="border-collapse:collapse;font-size:14px">
        <tr><td colspan="2"><strong>${escapeHtml(b.title)}</strong> (${escapeHtml(b.schedule_summary)})</td></tr>
        ${receiptRows(b)}
        ${taxRows(b)}
        ${(b.fees || []).map((f) => `<tr><td>${escapeHtml(feeLabel(f))}</td><td align="right">${money(f.amount)}</td></tr>`).join('')}
        <tr><td style="border-top:1px solid #ccc"><strong>Total paid (cash)</strong></td><td align="right" style="border-top:1px solid #ccc"><strong>${money(b.total_amount)} USD</strong></td></tr>
      </table>
      <p style="font-size:13px;color:#636368">Paid ${new Date(b.paid_at).toLocaleString('en-US', { timeZone: 'America/Puerto_Rico' })}.</p>`, brand),
    key: `cash-receipt-${b.id}`
  });
  return true;
}

// ---------------------------------------------------------------------------
// Cancellations and refunds → customer + staff alert
//   kind: 'canceled' (unpaid cash booking canceled by staff)
//         'refunded' (card booking fully refunded = canceled)
//         'partial_refund' (part of the payment returned, e.g. the deposit; booking stays active)
//         'canceled_paid' (paid booking canceled with part or none of the money returned)
//   released: the money was a hold on the card that was let go, not a refund (server/holds.js)
// ---------------------------------------------------------------------------
export async function sendCancellationEmails(row, { kind, refundAmount = 0, totalRefunded = refundAmount, by = '', reason = '', released = false }) {
  if (!emailConfigured()) return false;
  const b = await withLocation(row);
  const brand = await brandOf(b);
  const who = named(brand);
  const cash = b.payment_method === 'cash';
  const kept = Math.max(0, Number(b.total_amount) - totalRefunded);
  const details = `<p><strong>Booking:</strong> ${escapeHtml(b.id)}<br/>
       <strong>Experience:</strong> ${escapeHtml(b.title)}<br/>
       ${locationLine(b)}<strong>Schedule:</strong> ${escapeHtml(b.schedule_summary)}<br/>
       <strong>Guests / units:</strong> ${escapeHtml(b.quantity)}</p>`;
  const cardNote = cash
    ? `<p style="font-size:13px;color:${BRAND.grey}">You paid in cash, so our team will return the money in person. Reply to this email to arrange it.</p>`
    : released && kind === 'partial_refund'
      ? `<p style="font-size:13px;color:${BRAND.grey}">The hold comes off the card you paid with. Most banks show it within 5 business days.</p>`
      : `<p style="font-size:13px;color:${BRAND.grey}">Refunds go back to the card you paid with. Most banks show it within 5–10 business days.</p>`;

  const customer = {
    canceled: {
      subject: `Your ${who} booking was canceled (${b.id})`,
      body: `<h2>Your booking was canceled</h2>
        <p>Hi ${escapeHtml(b.guest_name)}, your reservation below has been canceled. No payment was taken.</p>${details}
        <p>Want to ride another day? Reply to this email and we'll help you rebook.</p>`
    },
    refunded: {
      subject: `Your ${who} booking was canceled and refunded (${b.id})`,
      body: `<h2>Your booking was canceled and refunded</h2>
        <p>Hi ${escapeHtml(b.guest_name)}, your reservation below has been canceled and we refunded <strong>${money(totalRefunded)}</strong>.</p>${details}${cardNote}
        <p>Want to ride another day? Reply to this email and we'll help you rebook.</p>`
    },
    partial_refund: released ? {
      subject: `${who} deposit released: ${money(refundAmount)} (${b.id})`,
      body: `<h2>Deposit released</h2>
        <p>Hi ${escapeHtml(b.guest_name)}, we released <strong>${money(refundAmount)}</strong> held on your card for the booking below. ${b.payment_status === 'canceled' ? '' : 'Your booking is still active.'}</p>${details}${cardNote}`
    } : {
      subject: `${who} refund issued: ${money(refundAmount)} (${b.id})`,
      body: `<h2>Refund issued</h2>
        <p>Hi ${escapeHtml(b.guest_name)}, we refunded <strong>${money(refundAmount)}</strong> for the booking below${totalRefunded > refundAmount ? ` (${money(totalRefunded)} refunded in total)` : ''}. ${b.payment_status === 'canceled' ? '' : 'Your booking is still active.'}</p>${details}${cardNote}`
    },
    canceled_paid: {
      subject: `Your ${who} booking was canceled (${b.id})`,
      body: `<h2>Your booking was canceled</h2>
        <p>Hi ${escapeHtml(b.guest_name)}, your reservation below has been canceled.
        ${totalRefunded > 0
          ? `We refunded <strong>${money(totalRefunded)}</strong> of the ${money(b.total_amount)} you paid. The remaining ${money(kept)} is non-refundable.`
          : 'This booking was not eligible for a refund.'}</p>${details}${totalRefunded > 0 ? cardNote : ''}
        <p>Questions? Reply to this email.</p>`
    }
  }[kind];
  if (!customer) throw new Error(`Unknown cancellation kind: ${kind}`);

  const staffTitle = { canceled: 'Booking canceled', refunded: 'Booking refunded (canceled)', partial_refund: `${released ? 'Deposit released' : 'Partial refund'} ${money(refundAmount)}`, canceled_paid: 'Paid booking canceled' }[kind];
  const key = `${kind}-${b.id}-${Math.round(totalRefunded * 100)}`;
  const settings = await emailSettings();
  const sends = !guestOn(settings, 'cancellation') ? [] : [
    send({ to: b.guest_email, replyTo: alertReplyTo(), subject: customer.subject, html: wrap(customer.body, brand), key: `customer-${key}` })
  ];
  sends.push(
    alertStaff(b, {
      subject: `${staffTitle}: ${b.id} — ${b.guest_name}`,
      html: wrap(`<h3>${escapeHtml(staffTitle)}: ${escapeHtml(b.id)}</h3>
        <p><strong>Guest:</strong> ${escapeHtml(b.guest_name)} (${escapeHtml(b.guest_email)}${b.guest_phone ? ` • ${escapeHtml(b.guest_phone)}` : ''})</p>${details}
        <p>${by ? `<strong>By:</strong> ${escapeHtml(by)}<br/>` : ''}${reason ? `<strong>Reason:</strong> ${escapeHtml(reason)}<br/>` : ''}${kind === 'canceled' ? 'The seats are free again.' : `<strong>${released && kind === 'partial_refund' ? 'Released' : 'Refunded so far'}:</strong> ${money(totalRefunded)} of ${money(b.total_amount)}${cash && totalRefunded > 0 ? ' (hand this back in cash)' : ''}`}</p>`),
      key: `staff-${key}`,
      alert: 'cancellation', settings
    })
  );
  await Promise.all(sends);
  return true;
}

// ---------------------------------------------------------------------------
// Operators asking an admin to cancel a paid booking
// ---------------------------------------------------------------------------
export async function sendCancelRequestEmail({ booking, operatorCode = null, origin }) {
  if (!emailConfigured()) return false;
  const b = await withLocation(booking);
  const to = await requestDeciders(operatorCode, b.places);
  if (!to.length) return false;
  await send({
    to,
    replyTo: b.cancel_requested_by,
    subject: `Cancellation requested: ${b.id} — ${b.guest_name}`,
    html: wrap(`<h3>Cancellation requested</h3>
      <p><strong>From:</strong> ${escapeHtml(b.cancel_requested_by)}<br/>
         <strong>Reason:</strong> ${escapeHtml(b.cancel_request_note)}</p>
      <p><strong>Booking:</strong> ${escapeHtml(b.id)}, ${escapeHtml(b.guest_name)}<br/>
         <strong>Experience:</strong> ${escapeHtml(b.title)}<br/>
         ${locationLine(b)}<strong>Schedule:</strong> ${escapeHtml(b.schedule_summary)}<br/>
         <strong>Paid:</strong> ${money(b.total_amount)} ${b.payment_method === 'cash' ? 'in cash' : 'by card'}</p>
      <p>${button(portalLink(origin, 'requests'), 'Review the request')}</p>`)
  });
  return true;
}

export async function sendCancelDeclinedEmail({ booking: b, to, note, by }) {
  if (!emailConfigured() || !to) return false;
  await send({
    to,
    subject: `Cancellation declined: ${b.id}`,
    html: wrap(`<h3>Cancellation request declined</h3>
      <p>Booking <strong>${escapeHtml(b.id)}</strong> (${escapeHtml(b.guest_name)}, ${escapeHtml(b.schedule_summary)}) stays active.</p>
      <p>Reviewed by ${escapeHtml(by)}.${note ? `<br/><strong>Note:</strong> ${escapeHtml(note)}` : ''}</p>`)
  });
  return true;
}

// ---------------------------------------------------------------------------
// Abandoned cart → one reminder with a personal code (promotional: needs address + unsubscribe)
// ---------------------------------------------------------------------------
export async function sendCartReminder({ cart: b, code, percent, expiresOn, origin, address, past = false }) {
  const es = b.lang === 'es';
  const brand = await brandOf(b);
  const who = named(brand);
  const unsubscribe = unsubscribeLink(origin, b);
  const until = new Date(`${expiresOn}T12:00:00Z`).toLocaleDateString(es ? 'es-PR' : 'en-US', { month: 'long', day: 'numeric', timeZone: 'UTC' });
  const text = es
    ? { subject: `Termina tu reserva de ${who} con ${percent}% de descuento`, title: 'Tu paseo te espera', hi: `Hola ${b.guest_name}, no terminaste tu reserva y todavía no se te ha cobrado nada.`, offer: `${percent}% de descuento con el código`, fine: `Válido hasta el ${until}, un solo uso, con este correo. Sujeto a disponibilidad.`, cta: 'Terminar mi reserva', pick: 'Elige la fecha que mejor te convenga.', ad: 'Este es un mensaje promocional de Wheelz.', stop: 'Cancelar suscripción' }
    : { subject: `Finish your ${who} booking and take ${percent}% off`, title: 'Your ride is waiting', hi: `Hi ${b.guest_name}, you didn't finish your booking, and you have not been charged.`, offer: `${percent}% off with code`, fine: `Valid through ${until}, one use, with this email address. Subject to availability.`, cta: 'Finish my booking', pick: 'Pick the date that works for you.', ad: 'This is a promotional email from Wheelz.', stop: 'Unsubscribe' };
  await send({
    to: b.guest_email,
    replyTo: alertReplyTo(),
    subject: text.subject,
    headers: { 'List-Unsubscribe': `<${unsubscribe}>`, 'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click' },
    html: wrap(`
      <h2>${text.title}</h2>
      <p>${escapeHtml(text.hi)}</p>
      <p><strong>${escapeHtml(b.title)}</strong><br/>${escapeHtml(past ? text.pick : b.schedule_summary)}</p>
      <div style="background:#FFF8E1;border:1px solid ${BRAND.yellow};border-radius:12px;padding:14px 16px;margin:16px 0">
        ${text.offer} <strong style="font-size:18px">${escapeHtml(code)}</strong><br/>
        <span style="font-size:12px;color:${BRAND.grey}">${escapeHtml(text.fine)}</span></div>
      <p>${button(resumeLink(origin, b), text.cta)}</p>
      <p style="font-size:11px;color:${BRAND.grey}">${text.ad} ${escapeHtml(address)}<br/>
        <a href="${escapeHtml(unsubscribe)}" style="color:${BRAND.grey}">${text.stop}</a></p>`, brand),
    key: `cart-${b.id}-${code}`
  });
}
