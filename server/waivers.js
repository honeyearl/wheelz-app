import crypto from 'node:crypto';
import { supabase } from './clients.js';
import { describeDevice } from './visitor.js';

export const WAIVER_BUCKET = 'waivers';

/** Constant-time check of the private waiver link token. */
export function tokenMatches(expected, given) {
  if (!expected || !given) return false;
  const a = Buffer.from(String(expected));
  const b = Buffer.from(String(given));
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

const IMAGE_TYPES = {
  'image/png': { ext: 'png', magic: [0x89, 0x50, 0x4e, 0x47] },
  'image/jpeg': { ext: 'jpg', magic: [0xff, 0xd8, 0xff] },
  'image/webp': { ext: 'webp', magic: [0x52, 0x49, 0x46, 0x46] }
};

/** Parses a data: URL into { buffer, contentType, ext }, checking type, size and file signature. */
export function parseImageDataUrl(dataUrl, { maxBytes, allowed = Object.keys(IMAGE_TYPES) }) {
  const m = /^data:(image\/[a-z]+);base64,([A-Za-z0-9+/=]+)$/.exec(String(dataUrl || ''));
  if (!m || !allowed.includes(m[1])) return null;
  const buffer = Buffer.from(m[2], 'base64');
  const { ext, magic } = IMAGE_TYPES[m[1]];
  if (buffer.length < 100 || buffer.length > maxBytes) return null;
  if (!magic.every((byte, i) => buffer[i] === byte)) return null;
  return { buffer, contentType: m[1], ext };
}

/** All signed forms for these bookings (riders and second riders), with 1-hour private links to the files. */
export async function waiversForBookings(bookingIds) {
  if (!bookingIds.length) return {};
  const { data, error } = await supabase
    .from('booking_waivers')
    .select('*')
    .in('booking_id', bookingIds)
    .order('created_at', { ascending: true });
  if (error) throw new Error(`Waiver lookup failed: ${error.message}`);

  const paths = data.flatMap((w) => [w.signature_path, w.id_photo_path, w.guardian_signature_path, w.pdf_path]).filter(Boolean);
  const urls = {};
  if (paths.length) {
    const { data: signed } = await supabase.storage.from(WAIVER_BUCKET).createSignedUrls(paths, 3600);
    for (const s of signed || []) if (s.signedUrl) urls[s.path] = s.signedUrl;
  }

  const byBooking = {};
  for (const w of data) {
    (byBooking[w.booking_id] ||= []).push({
      id: w.id,
      kind: w.kind === 'second_rider' ? 'second_rider' : 'rider',
      form: w.form || null, // date of birth, emergency contact, under 21, jump seat (forms from v1.5)
      pdfUrl: urls[w.pdf_path] || null,
      guardianSignatureUrl: urls[w.guardian_signature_path] || null,
      signerName: w.signer_name,
      signedAt: w.created_at,
      waiverVersion: w.waiver_version,
      lang: w.lang,
      signedDevice: describeDevice(w.user_agent || ''),
      signatureUrl: urls[w.signature_path] || null,
      idPhotoUrl: urls[w.id_photo_path] || null,
      dockVerifiedAt: w.dock_verified_at,
      dockVerifiedBy: w.dock_verified_by
    });
  }
  return byBooking;
}
