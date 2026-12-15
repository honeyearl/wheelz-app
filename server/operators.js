import { supabase } from './clients.js';

// OPERATOR_ALLOWED_EMAILS=a@x.com,b@y.com  (comma-separated, case-insensitive)
export function allowedOperatorEmails() {
  return (process.env.OPERATOR_ALLOWED_EMAILS || '')
    .split(',')
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean);
}

export const isOperatorEmail = (email) => allowedOperatorEmails().includes(String(email || '').trim().toLowerCase());

/** Returns the signed-in operator's email, or null if the token is missing/invalid/not allow-listed. */
export async function operatorFromRequest(request) {
  const token = (request.headers.get('authorization') || '').replace(/^Bearer\s+/i, '');
  if (!token) return null;
  const { data, error } = await supabase.auth.getUser(token);
  const email = data?.user?.email;
  if (error || !email || !isOperatorEmail(email)) return null;
  return email.toLowerCase();
}

/** Creates a one-time sign-in link for an allow-listed operator (creates the account on first use). */
export async function createOperatorSignInLink(email, redirectTo) {
  const request = () => supabase.auth.admin.generateLink({ type: 'magiclink', email, options: { redirectTo } });
  let { data, error } = await request();
  if (error) {
    await supabase.auth.admin.createUser({ email, email_confirm: true });
    ({ data, error } = await request());
  }
  if (error || !data?.properties?.action_link) throw new Error(`Could not create sign-in link: ${error?.message}`);
  return data.properties.action_link;
}
