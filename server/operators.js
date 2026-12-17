import { supabase } from './clients.js';

// Two levels of portal access, both comma-separated and case-insensitive:
//   ADMIN_EMAILS            → see everything, publish price/offering changes, approve requests
//   OPERATOR_ALLOWED_EMAILS → see bookings + waivers, verify riders, SUGGEST changes for approval
const list = (name) =>
  (process.env[name] || '')
    .split(',')
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean);

export const adminEmails = () => list('ADMIN_EMAILS');

export function roleFor(email) {
  const e = String(email || '').trim().toLowerCase();
  if (!e) return null;
  if (adminEmails().includes(e)) return 'admin';
  if (list('OPERATOR_ALLOWED_EMAILS').includes(e)) return 'operator';
  return null;
}

export const isOperatorEmail = (email) => roleFor(email) !== null;

/** Returns { email, role } for the signed-in portal user, or null if missing/invalid/not allow-listed. */
export async function operatorFromRequest(request) {
  const token = (request.headers.get('authorization') || '').replace(/^Bearer\s+/i, '');
  if (!token) return null;
  const { data, error } = await supabase.auth.getUser(token);
  const email = data?.user?.email?.toLowerCase();
  const role = roleFor(email);
  if (error || !role) return null;
  return { email, role };
}

/**
 * Creates a one-time sign-in link for an allow-listed operator (creates the account on first use).
 * The link points straight at our portal (`portalUrl&signin=<hashed token>`); the page then verifies
 * the token with JavaScript. This avoids Supabase's redirect allow-list / Site URL fallback, and
 * corporate link scanners (Proofpoint, Defender) that pre-open links can't use up the token.
 */
export async function createOperatorSignInLink(email, portalUrl) {
  const request = () => supabase.auth.admin.generateLink({ type: 'magiclink', email });
  let { data, error } = await request();
  if (error) {
    await supabase.auth.admin.createUser({ email, email_confirm: true });
    ({ data, error } = await request());
  }
  const hashed = data?.properties?.hashed_token;
  if (error || !hashed) throw new Error(`Could not create sign-in link: ${error?.message}`);
  return `${portalUrl}${portalUrl.includes('?') ? '&' : '?'}signin=${encodeURIComponent(hashed)}`;
}
