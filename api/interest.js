// POST /api/interest — "tell me when this opens": the waitlist form the homepage shows for an offering that is not on sale yet.
// Body: { offering (its address, e.g. "immersive-art-museum"), email, name?, locale?, src? }. Always answers in JSON.
// Readable from the homepage's addresses only (server/cors.js). Rows go to the `interest` table, which only this server can read or write.
import crypto from 'node:crypto';
import { supabase } from '../server/clients.js';
import { getCatalog } from '../server/catalog.js';
import { corsHeaders, preflight } from '../server/cors.js';
import { slugOf, statusOf } from '../shared/catalog.js';

const METHODS = 'POST, OPTIONS';
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
// One address (IP) may send this many sign-ups in this many minutes
const LIMIT = 5;
const WINDOW_MINUTES = 10;

const clean = (v, max) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
const ipOf = (request) => (request.headers.get('x-forwarded-for') || '').split(',')[0].trim() || request.headers.get('x-real-ip') || 'unknown';
// Only a keyed fingerprint of the address is stored, never the address itself
const fingerprint = (ip) => crypto.createHmac('sha256', process.env.SUPABASE_SERVICE_ROLE_KEY || 'wheelz').update(ip).digest('hex').slice(0, 32);

/** Counts this address's recent sign-ups; true when it has sent too many. */
async function overLimit(ip) {
  const key = fingerprint(ip);
  const since = new Date(Date.now() - WINDOW_MINUTES * 60000).toISOString();
  const { count, error } = await supabase.from('interest_hits').select('ip_hash', { count: 'exact', head: true }).eq('ip_hash', key).gte('created_at', since);
  if (error) throw new Error(`Rate limit lookup failed: ${error.message}`);
  if (count >= LIMIT) return true;
  const { error: saveError } = await supabase.from('interest_hits').insert({ ip_hash: key });
  if (saveError) throw new Error(`Rate limit save failed: ${saveError.message}`);
  // Yesterday's entries are of no use
  await supabase.from('interest_hits').delete().lt('created_at', new Date(Date.now() - 86400000).toISOString());
  return false;
}

export async function POST(request) {
  const reply = (body, status = 200) => Response.json(body, { status, headers: { ...corsHeaders(request, METHODS), 'Cache-Control': 'no-store' } });
  let body;
  try {
    body = await request.json();
  } catch {
    return reply({ ok: false, code: 'bad_request', error: 'Invalid JSON' }, 400);
  }
  if (!body || typeof body !== 'object') return reply({ ok: false, code: 'bad_request', error: 'Invalid JSON' }, 400);
  // A field people never see: only a script fills it in. It is told all went well, and nothing is saved.
  if (clean(body.website, 200)) return reply({ ok: true });

  const email = clean(body.email, 200).toLowerCase();
  if (!EMAIL_RE.test(email)) return reply({ ok: false, code: 'invalid_email', error: 'Enter a valid email address.' }, 400);

  try {
    const slug = clean(body.offering, 60).toLowerCase();
    const { offerings, failed } = await getCatalog();
    if (failed) throw new Error('Catalog lookup failed');
    const offering = offerings.find((o) => o.mode !== 'track_only' && slugOf(o) === slug);
    if (!offering || !['waitlist', 'bookable'].includes(statusOf(offering))) return reply({ ok: false, code: 'unknown_offering', error: 'Unknown experience.' }, 404);
    if (statusOf(offering) !== 'waitlist') return reply({ ok: false, code: 'not_waitlist', error: 'This experience can be booked now.' }, 409);

    if (await overLimit(ipOf(request))) return reply({ ok: false, code: 'rate_limited', error: 'Too many requests. Please try again in a few minutes.' }, 429);

    const { error } = await supabase.from('interest').insert({
      offering_id: offering.id,
      email,
      name: clean(body.name, 120) || null,
      locale: body.locale === 'es' ? 'es' : 'en',
      src: clean(body.src, 40).toLowerCase().replace(/[^a-z0-9_-]/g, '') || null,
      user_agent: clean(request.headers.get('user-agent'), 300) || null
    });
    // Signing up twice for the same experience is fine; the first row stands
    if (error && error.code !== '23505') throw new Error(`Interest save failed: ${error.message}`);
    return reply({ ok: true });
  } catch (err) {
    console.error('/api/interest error:', err.message);
    return reply({ ok: false, code: 'server_error', error: 'Something went wrong. Please try again.' }, 500);
  }
}

export const OPTIONS = (request) => preflight(request, METHODS);
