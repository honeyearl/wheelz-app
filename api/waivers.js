// /api/waivers — the rider's ID + safety waiver, opened from the private link in the confirmation email.
//   GET  ?booking=WLZ-…&t=TOKEN → booking summary + how many riders have signed
//   POST { bookingId, token, legalName, agreed, signature, idPhoto, lang } → saves one rider's waiver
import crypto from 'node:crypto';
import { supabase } from '../server/clients.js';
import { WAIVER_VERSION, waiverTermsText } from '../shared/waiver.js';
import { WAIVER_BUCKET, tokenMatches, parseImageDataUrl } from '../server/waivers.js';
import { sendWaiverEmails } from '../server/emails.js';
import { siteOrigin } from '../server/links.js';

const SIGNABLE = ['paid', 'pending_payment', 'cash_due']; // pending = webhook may still be a second behind
const fail = (error, status = 400) => Response.json({ ok: false, error }, { status });

async function loadBooking(bookingId, token) {
  const { data: booking } = await supabase
    .from('bookings')
    .select('id, title, schedule_summary, meeting_point, quantity, guest_name, guest_email, payment_status, waiver_token')
    .eq('id', String(bookingId || '').slice(0, 40))
    .maybeSingle();
  if (!booking || !tokenMatches(booking.waiver_token, token) || !SIGNABLE.includes(booking.payment_status)) return null;
  return booking;
}

async function signers(bookingId) {
  const { data } = await supabase.from('booking_waivers').select('signer_name').eq('booking_id', bookingId);
  return (data || []).map((w) => w.signer_name);
}

const summary = (b, names) => ({
  id: b.id,
  title: b.title,
  scheduleSummary: b.schedule_summary,
  meetingPoint: b.meeting_point,
  quantity: b.quantity,
  guestName: b.guest_name,
  signedCount: names.length,
  signers: names
});

export async function GET(request) {
  const url = new URL(request.url);
  const booking = await loadBooking(url.searchParams.get('booking'), url.searchParams.get('t'));
  if (!booking) return fail('This waiver link is invalid or has expired.', 404);
  return Response.json({ ok: true, booking: summary(booking, await signers(booking.id)) });
}

export async function POST(request) {
  const body = await request.json().catch(() => null);
  if (!body) return fail('Invalid request');

  const booking = await loadBooking(body.bookingId, body.token);
  if (!booking) return fail('This waiver link is invalid or has expired.', 404);

  const legalName = String(body.legalName || '').trim().slice(0, 120);
  if (legalName.length < 3) return fail('Please enter your full legal name.');
  if (body.agreed !== true) return fail('Please accept the waiver terms.');

  const signature = parseImageDataUrl(body.signature, { maxBytes: 400_000, allowed: ['image/png'] });
  if (!signature) return fail('Please sign inside the signature box.');
  const idPhoto = parseImageDataUrl(body.idPhoto, { maxBytes: 4_000_000 });
  if (!idPhoto) return fail('Please upload a clear JPG or PNG photo of your ID (max 4 MB).');

  const already = await signers(booking.id);
  if (already.length >= booking.quantity) return fail(`All ${booking.quantity} riders on this booking have already signed.`, 409);

  // 1. Store the images privately (bucket is not public; staff see them via short-lived links)
  const waiverId = crypto.randomUUID();
  const signaturePath = `${booking.id}/${waiverId}-signature.png`;
  const idPhotoPath = `${booking.id}/${waiverId}-id.${idPhoto.ext}`;
  const bucket = supabase.storage.from(WAIVER_BUCKET);
  const up1 = await bucket.upload(signaturePath, signature.buffer, { contentType: 'image/png' });
  const up2 = await bucket.upload(idPhotoPath, idPhoto.buffer, { contentType: idPhoto.contentType });
  if (up1.error || up2.error) {
    console.error('Waiver upload error:', up1.error || up2.error);
    await bucket.remove([signaturePath, idPhotoPath]).catch(() => {});
    return fail('Could not save your waiver. Please try again.', 500);
  }

  // 2. Save the legal record (exact terms text, version, time, IP, device)
  const lang = body.lang === 'es' ? 'es' : 'en';
  const { data: waiver, error } = await supabase
    .from('booking_waivers')
    .insert({
      id: waiverId,
      booking_id: booking.id,
      signer_name: legalName,
      waiver_version: WAIVER_VERSION,
      lang,
      terms_text: waiverTermsText(lang),
      signature_path: signaturePath,
      id_photo_path: idPhotoPath,
      ip_address: (request.headers.get('x-forwarded-for') || '').split(',')[0].trim() || null,
      user_agent: (request.headers.get('user-agent') || '').slice(0, 300)
    })
    .select()
    .single();
  if (error) {
    console.error('Waiver insert error:', error);
    await bucket.remove([signaturePath, idPhotoPath]).catch(() => {});
    return fail('Could not save your waiver. Please try again.', 500);
  }

  // 3. Notify the guest + operator. A failed email never loses the signed waiver.
  const names = [...already, legalName];
  try {
    await sendWaiverEmails({ booking, waiver, signedCount: names.length, signaturePng: signature.buffer, origin: siteOrigin(request) });
  } catch (err) {
    console.error('Waiver email error:', err);
  }

  return Response.json({ ok: true, booking: summary(booking, names) });
}
