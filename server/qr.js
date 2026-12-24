// Trackable QR codes. A printed code opens /q/CODE; the page it leads to can change at any time.
import { supabase } from './clients.js';

const PATH = /^\/([a-z0-9-]{0,40})$/;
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
  if (!data?.active) return '/';
  if (isPerson) {
    const { error } = await supabase.from('qr_scans').insert({ code });
    if (error) console.error('Scan was not logged:', error.message);
  }
  return `${data.path}?qr=${code}`;
}

export async function loadQrCodes() {
  const { data: codes, error } = await supabase.from('qr_codes').select('*').order('created_at', { ascending: false }).limit(200);
  if (error) throw error;
  if (!codes.length) return [];
  const { data: bookings, error: bookingsError } = await supabase
    .from('bookings').select('source, base_subtotal').in('source', codes.map((c) => c.code)).in('payment_status', ['paid', 'cash_due']).limit(5000);
  if (bookingsError) throw bookingsError;
  return Promise.all(
    codes.map(async (c) => {
      const { count } = await supabase.from('qr_scans').select('id', { count: 'exact', head: true }).eq('code', c.code);
      const mine = bookings.filter((b) => b.source === c.code);
      return {
        code: c.code, name: c.name, path: c.path, active: c.active, createdAt: c.created_at,
        scans: count || 0, bookings: mine.length, sales: Math.round(mine.reduce((s, b) => s + Number(b.base_subtotal), 0) * 100) / 100
      };
    })
  );
}

export const qrActions = {
  async saveQrCode(user, body) {
    if (user.role !== 'admin') return { status: 403, error: 'Only admins can manage QR codes.' };
    const q = body.qr || {};
    const code = cleanCode(q.code);
    const name = String(q.name || '').trim().slice(0, 80);
    if (!name || code.length < 2) return { status: 400, error: 'Enter a name and a short code.' };
    if (!PATH.test(q.path || '')) return { status: 400, error: 'Pick the page this code opens.' };
    const row = { code, name, path: q.path, active: q.active !== false };
    const { error } = q.isNew ? await supabase.from('qr_codes').insert({ ...row, created_by: user.email }) : await supabase.from('qr_codes').update(row).eq('code', code);
    if (error?.code === '23505') return { status: 409, error: `The code ${code} already exists.` };
    if (error) throw error;
    return { qrCodes: await loadQrCodes() };
  }
};
