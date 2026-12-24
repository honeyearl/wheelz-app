// Trackable QR codes. A printed code opens /q/CODE; the page it leads to can change at any time.
import { supabase } from './clients.js';
import { codeWorks } from './codes.js';
import { MOVED } from '../shared/schedule.js';

const cleanCode = (v) => String(v || '').trim().toLowerCase().replace(/[^a-z0-9-]/g, '').slice(0, 40);

/** The code if it exists, else null. Never blocks a booking. */
export async function knownSource(raw) {
  const code = cleanCode(raw);
  if (!code) return null;
  const { data } = await supabase.from('qr_codes').select('code').eq('code', code).maybeSingle();
  return data?.code || null;
}

/** Logs a scan and returns where to send the visitor. */
export async function followQr(raw, isPerson) {
  const code = cleanCode(raw);
  const { data } = code ? await supabase.from('qr_codes').select('*').eq('code', code).maybeSingle() : { data: null };
  const carry = (await codeWorks(code)) ? `&ref=${code.toUpperCase()}` : ''; // a discount or partner code rides along to checkout
  if (data ? !data.active : !carry) return '/';
  if (isPerson && data) {
    const { error } = await supabase.from('qr_scans').insert({ code });
    if (error) console.error('Scan was not logged:', error.message);
  }
  const path = data?.path || '/';
  const slug = path.slice(1);
  return `/${MOVED[slug] ?? slug}?qr=${code}${carry}`;
}
