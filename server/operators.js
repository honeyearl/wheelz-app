import { supabase } from './clients.js';

// Who can sign in to the portal, and what they see:
//   ADMIN_EMAILS (env)            → everything, full control
//   Operators tab (operators table) → ONLY that operator's bookings, carts, scooters and offerings
//   OPERATOR_ALLOWED_EMAILS (env)  → Wheelz staff: see everything, SUGGEST changes for approval
// An email listed in both the Operators tab and OPERATOR_ALLOWED_EMAILS gets the limited view.
const list = (name) =>
  (process.env[name] || '')
    .split(',')
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean);

export const adminEmails = () => list('ADMIN_EMAILS');

/** True when a query failed only because supabase/schema.sql hasn't been re-run yet. */
export const isMissingTable = (error) => ['42P01', 'PGRST205', '42703', 'PGRST204'].includes(error?.code);

/** { email, role: 'admin' | 'operator', operatorCode, operatorName } or null. operatorCode null = sees everything. */
export async function accessFor(rawEmail) {
  const email = String(rawEmail || '').trim().toLowerCase();
  if (!email) return null;
  if (adminEmails().includes(email)) return { email, role: 'admin', operatorCode: null, operatorName: null };

  const { data, error } = await supabase.from('operators').select('code, name, active').contains('emails', [email]).limit(1).maybeSingle();
  if (error && !isMissingTable(error)) throw new Error(`Operator lookup failed: ${error.message}`); // never fall through to full access
  if (data) return data.active ? { email, role: 'operator', operatorCode: data.code, operatorName: data.name } : null;

  return list('OPERATOR_ALLOWED_EMAILS').includes(email) ? { email, role: 'operator', operatorCode: null, operatorName: null } : null;
}

/** The signed-in portal user (see accessFor), or null if missing, invalid or not allow-listed. */
export async function operatorFromRequest(request) {
  const token = (request.headers.get('authorization') || '').replace(/^Bearer\s+/i, '');
  if (!token) return null;
  const { data, error } = await supabase.auth.getUser(token);
  if (error) return null;
  return accessFor(data?.user?.email);
}

/** Active operators' alert addresses: { code: [emails] } */
export async function operatorEmails(codes = []) {
  if (!codes?.length) return {};
  const { data, error } = await supabase.from('operators').select('code, emails').in('code', codes).eq('active', true);
  if (error) {
    console.error('Operator email lookup failed:', error.message);
    return {};
  }
  return Object.fromEntries(data.map((o) => [o.code, o.emails || []]));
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
