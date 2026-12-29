// /api/waivers — the rider forms, opened from the private link in the confirmation email.
//   GET  ?booking=WLZ-…&t=TOKEN → booking summary + who has signed
//   POST { bookingId, token, kind, legalName, dob, emergencyContact, emergencyPhone, agreed, signature, lang, … } → saves one signed form
//   kind 'rider' (default): the Rental & Tour Agreement, one per scooter, with a photo ID.
//   kind 'second_rider': the Second Rider Form, one per jump seat; a parent or guardian also signs when the second rider is under 21.
import crypto from 'node:crypto';
import { supabase } from '../server/clients.js';
import { agreementVersion, agreementText } from '../shared/agreements.js';
import { ageOn, ADULT_AGE } from '../shared/age.js';
import { WAIVER_BUCKET, tokenMatches, parseImageDataUrl } from '../server/waivers.js';
import { fillForm, activityOf, WHEELZ_PHONE } from '../server/forms.js';
import { sendWaiverEmails } from '../server/emails.js';
import { siteOrigin } from '../server/links.js';

const SIGNABLE = ['paid', 'pending_payment', 'cash_due']; // pending = webhook may still be a second behind
const fail = (error, status = 400) => Response.json({ ok: false, error }, { status });
const clean = (v, max = 120) => String(v ?? '').trim().slice(0, max);

async function loadBooking(bookingId, token) {
  const { data: booking } = await supabase
    .from('bookings')
    .select('*')
    .eq('id', String(bookingId || '').slice(0, 40))
    .maybeSingle();
  if (!booking || !tokenMatches(booking.waiver_token, token) || !SIGNABLE.includes(booking.payment_status)) return null;
  return booking;
}

async function signed(bookingId) {
  const { data } = await supabase.from('booking_waivers').select('*').eq('booking_id', bookingId).order('created_at', { ascending: true });
  const rows = data || [];
  return { riders: rows.filter((w) => w.kind !== 'second_rider'), seconds: rows.filter((w) => w.kind === 'second_rider') };
}

const summary = (b, { riders, seconds }) => ({
  id: b.id,
  title: b.title,
  scheduleSummary: b.schedule_summary,
  meetingPoint: b.meeting_point,
  quantity: b.quantity,
  guestName: b.guest_name,
  activity: activityOf(b.offering_type),
  wheelzPhone: WHEELZ_PHONE,
  jumpSeats: b.jump_seats || 0,
  signedCount: riders.length,
  signers: riders.map((w) => w.signer_name),
  secondRiders: seconds.map((w) => w.signer_name),
  carrying: riders.filter((w) => w.form?.jumpSeat).length // riders who said they carry a second rider
});

const DATE_PARTS = { timeZone: 'America/Puerto_Rico', year: 'numeric', month: '2-digit', day: '2-digit', hour: 'numeric', minute: '2-digit' };
const usDate = (iso) => iso.replace(/^(\d{4})-(\d{2})-(\d{2})$/, '$2/$3/$1');

export async function GET(request) {
  const url = new URL(request.url);
  const booking = await loadBooking(url.searchParams.get('booking'), url.searchParams.get('t'));
  if (!booking) return fail('This waiver link is invalid or has expired.', 404);
  return Response.json({ ok: true, booking: summary(booking, await signed(booking.id)) });
}

export async function POST(request) {
  const body = await request.json().catch(() => null);
  if (!body) return fail('Invalid request');

  const booking = await loadBooking(body.bookingId, body.token);
  if (!booking) return fail('This waiver link is invalid or has expired.', 404);

  const second = body.kind === 'second_rider';
  const jumpSeats = booking.jump_seats || 0;
  const legalName = clean(body.legalName);
  if (legalName.length < 3) return fail('Please enter your full legal name.');
  const age = ageOn(body.dob);
  if (age === null) return fail('Please enter a valid date of birth.');
  const emergencyContact = clean(body.emergencyContact);
  const emergencyPhone = clean(body.emergencyPhone, 30);
  if (emergencyContact.length < 2) return fail('Please enter an emergency contact.');
  if (emergencyPhone.replace(/\D/g, '').length < 7) return fail('Please enter a phone number for the emergency contact.');
  if (body.agreed !== true) return fail(second ? 'Please accept the form.' : 'Please accept the agreement.');

  const under21 = age < ADULT_AGE;
  const supervisingAdult = second ? clean(body.supervisingAdult) : '';
  const guardianName = second && under21 ? clean(body.guardianName) : '';
  if (second && under21 && supervisingAdult.length < 3) return fail('Please enter the supervising adult.');
  if (second && under21 && guardianName.length < 3) return fail('Please enter the parent or legal guardian name.');

  const signature = parseImageDataUrl(body.signature, { maxBytes: 400_000, allowed: ['image/png'] });
  if (!signature) return fail('Please sign inside the signature box.');
  const guardianSignature = second && under21 ? parseImageDataUrl(body.guardianSignature, { maxBytes: 400_000, allowed: ['image/png'] }) : null;
  if (second && under21 && !guardianSignature) return fail('The parent or legal guardian must sign inside their signature box.');
  const idPhoto = second ? null : parseImageDataUrl(body.idPhoto, { maxBytes: 4_000_000 });
  if (!second && !idPhoto) return fail('Please upload a clear JPG or PNG photo of your ID (max 4 MB).');

  const already = await signed(booking.id);
  if (second && already.seconds.length >= jumpSeats) return fail(jumpSeats ? `All ${jumpSeats} second riders on this booking have already signed.` : 'This booking has no jump seat.', 409);
  if (!second && already.riders.length >= booking.quantity) return fail(`All ${booking.quantity} riders on this booking have already signed.`, 409);

  // A rider carries a second rider when every scooter has a jump seat, or when they say so (while jump seats remain)
  const carrying = already.riders.filter((w) => w.form?.jumpSeat).length;
  const jumpSeat = !second && jumpSeats > 0 && (jumpSeats >= booking.quantity || (body.jumpSeat === true && carrying < jumpSeats));
  const primaryRider = second ? clean(body.primaryRider) || booking.guest_name : '';

  // 1. Store the images privately (bucket is not public; staff see them via short-lived links)
  const waiverId = crypto.randomUUID();
  const lang = body.lang === 'es' ? 'es' : 'en';
  const signedAt = new Date();
  const base = `${booking.id}/${waiverId}`;
  const files = [
    { path: `${base}-signature.png`, file: signature },
    ...(idPhoto ? [{ path: `${base}-id.${idPhoto.ext}`, file: idPhoto }] : []),
    ...(guardianSignature ? [{ path: `${base}-guardian.png`, file: guardianSignature }] : [])
  ];
  const bucket = supabase.storage.from(WAIVER_BUCKET);
  const drop = () => bucket.remove(files.map((f) => f.path)).catch(() => {});
  const uploads = await Promise.all(files.map((f) => bucket.upload(f.path, f.file.buffer, { contentType: f.file.contentType })));
  const failed = uploads.find((u) => u.error);
  if (failed) {
    console.error('Waiver upload error:', failed.error);
    await drop();
    return fail('Could not save your waiver. Please try again.', 500);
  }

  // 2. The filled, signed PDF. The record below is the legal one, so a PDF problem never loses a signature.
  let pdf = null;
  let pdfPath = null;
  try {
    const when = `${signedAt.toLocaleString('en-US', DATE_PARTS)} AST`;
    pdf = Buffer.from(second
      ? await fillForm('second_rider', lang, {
          text: {
            sr_full_name: legalName, sr_dob: usDate(body.dob), primary_rider_name: primaryRider, booking_no: booking.id,
            sr_emergency_contact: emergencyContact, sr_emergency_phone: emergencyPhone,
            supervising_adult_name: supervisingAdult, guardian_name: guardianName, signed_datetime: when
          },
          checks: ['accept_in_full'],
          signatures: { sr_signature: signature.buffer, guardian_signature: guardianSignature?.buffer }
        })
      : await fillForm('agreement', lang, {
          text: {
            full_name: legalName, booking_no: booking.id, date_of_birth: usDate(body.dob), wheelz_phone: WHEELZ_PHONE,
            emergency_contact: emergencyContact, emergency_phone: emergencyPhone, signed_datetime: when
          },
          checks: [activityOf(booking.offering_type), jumpSeat ? 'jumpseat_second_rider' : '', 'accept_in_full'].filter(Boolean),
          signatures: { rider_signature: signature.buffer }
        }));
    const up = await bucket.upload(`${base}-form.pdf`, pdf, { contentType: 'application/pdf' });
    if (up.error) throw up.error;
    pdfPath = `${base}-form.pdf`;
  } catch (err) {
    console.error('Waiver PDF error:', err);
  }

  // 3. Save the legal record (exact terms text, version, time, IP, device)
  const kind = second ? 'second_rider' : 'rider';
  const { data: waiver, error } = await supabase
    .from('booking_waivers')
    .insert({
      id: waiverId,
      booking_id: booking.id,
      created_at: signedAt.toISOString(),
      kind,
      signer_name: legalName,
      waiver_version: agreementVersion(kind),
      lang,
      terms_text: agreementText(kind, lang),
      form: {
        dob: body.dob, under21, emergencyContact, emergencyPhone,
        ...(second ? { primaryRider, supervisingAdult, guardianName } : { jumpSeat })
      },
      signature_path: files[0].path,
      id_photo_path: idPhoto ? files[1].path : null,
      guardian_signature_path: guardianSignature ? `${base}-guardian.png` : null,
      pdf_path: pdfPath,
      ip_address: (request.headers.get('x-forwarded-for') || '').split(',')[0].trim() || null,
      user_agent: (request.headers.get('user-agent') || '').slice(0, 300)
    })
    .select()
    .single();
  if (error) {
    console.error('Waiver insert error:', error);
    await drop();
    if (pdfPath) await bucket.remove([pdfPath]).catch(() => {});
    return fail('Could not save your waiver. Please try again.', 500);
  }

  // 4. Notify the guest + operator. A failed email never loses the signed waiver.
  const now = second ? { riders: already.riders, seconds: [...already.seconds, waiver] } : { riders: [...already.riders, waiver], seconds: already.seconds };
  try {
    await sendWaiverEmails({
      booking, waiver, signedCount: now.riders.length, secondCount: now.seconds.length,
      signaturePng: signature.buffer, pdf: pdfPath ? pdf : null, origin: siteOrigin(request)
    });
  } catch (err) {
    console.error('Waiver email error:', err);
  }

  return Response.json({ ok: true, booking: summary(booking, now) });
}
