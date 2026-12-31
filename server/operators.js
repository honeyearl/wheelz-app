import { supabase } from './clients.js';
import { gets, cleanEmailSettings } from '../shared/emails.js';
import { actor } from './actor.js';

// Who can sign in to the portal, and what they can do:
//   admin     everything, everywhere
//   operator  everything for their own company: offerings, bookings, refunds, scooters, reports and staff.
//             Codes, payouts, locations, shares, taxes and who runs a ride stay with admins.
//   staff     check-in, cash, returns and suggestions for their own company.
// Descubre is the platform: people with no company (operatorCode null) see every company. Wheelz is one of the companies.
// People live in the `team` table (Team tab). ADMIN_EMAILS in Vercel is the owner's backup key and always works.
const list = (name) =>
  (process.env[name] || '')
    .split(',')
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean);

export const adminEmails = () => list('ADMIN_EMAILS');
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const EMAILS = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g;
/** OPERATOR_ALERT_EMAIL: the address guests reply to. It always gets alerts. Tolerates pasted formats like <a@x.com>. */
export const replyEmails = () => [...new Set(((process.env.OPERATOR_ALERT_EMAIL || '').match(EMAILS) || []).map((e) => e.toLowerCase()))];

/** True when a query failed only because supabase/schema.sql hasn't been re-run yet. */
export const isMissingTable = (error) => ['42P01', 'PGRST205', '42703', 'PGRST204'].includes(error?.code);

/** Admins and operators run things; staff help. */
export const runs = (user) => user.role !== 'staff';

/** { email, role: 'admin' | 'operator' | 'staff', operatorCode, operatorName, operatorLogo } or null. operatorCode null = Descubre (the platform), sees everything. */
export async function accessFor(rawEmail) {
  const email = String(rawEmail || '').trim().toLowerCase();
  if (!email) return null;
  const wheelz = (role) => ({ email, role, operatorCode: null, operatorName: null });
  if (adminEmails().includes(email)) return wheelz('admin');

  const { data: member, error } = await supabase.from('team').select('role, operator_code').eq('email', email).maybeSingle();
  if (error && !isMissingTable(error)) throw new Error(`Team lookup failed: ${error.message}`); // never fall through to more access
  if (member && !member.operator_code) return wheelz(['admin', 'operator'].includes(member.role) ? member.role : 'staff');

  // An operator's people: from the Team tab, or the operator's old email list until the database is updated
  const query = supabase.from('operators').select('*'); // every column, so a database without logo_url still signs people in
  const { data: op, error: opError } = await (member ? query.eq('code', member.operator_code) : query.contains('emails', [email])).limit(1).maybeSingle();
  if (opError && !isMissingTable(opError)) throw new Error(`Operator lookup failed: ${opError.message}`);
  if (op) return op.active ? { email, role: member?.role || 'operator', operatorCode: op.code, operatorName: op.name, operatorLogo: op.logo_url || null } : null;
  if (member) return null;
  return list('OPERATOR_ALLOWED_EMAILS').includes(email) ? wheelz('staff') : null;
}

/**
 * The signed-in portal user (see accessFor), or null if missing, invalid or not allow-listed.
 * "Act as": an admin's request may name someone on the team (the x-view-as header). The answer is then that person's access,
 * marked `viewedBy` with the admin's email: the admin sees and can do what that person can, no more. Whatever is recorded
 * as done names the admin with the person (server/actor.js).
 */
export async function operatorFromRequest(request) {
  const token = (request.headers.get('authorization') || '').replace(/^Bearer\s+/i, '');
  if (!token) return null;
  const { data, error } = await supabase.auth.getUser(token);
  if (error) return null;
  const user = await accessFor(data?.user?.email);
  const viewAs = (request.headers.get('x-view-as') || '').trim().toLowerCase();
  if (!user || !viewAs || viewAs === user.email) return user;
  if (user.role !== 'admin') return null; // only admins may act as someone else
  const seen = await accessFor(viewAs);
  return seen ? { ...seen, viewedBy: user.email } : null;
}

const teamRows = async () => {
  const { data, error } = await supabase.from('team').select('*').order('created_at', { ascending: true });
  if (error && !isMissingTable(error)) console.error('Team lookup failed:', error.message);
  return data || [];
};

/**
 * Everyone who can be sent staff alerts: owners (ADMIN_EMAILS), the Team tab, OPERATOR_ALERT_EMAIL in Vercel and an operator's old email list.
 * { email, role, operatorCode, owner, wheelz (alerted about every booking), on (the Alerts switch) }
 */
export async function alertPeople() {
  const [team, ops] = await Promise.all([teamRows(), supabase.from('operators').select('code, emails, active')]);
  if (ops.error && !isMissingTable(ops.error)) console.error('Operator lookup failed:', ops.error.message);
  const owners = adminEmails();
  const fixed = replyEmails();
  const people = new Map();
  for (const email of owners) people.set(email, { email, role: 'admin', operatorCode: '', owner: true, wheelz: true, on: false });
  for (const m of team) {
    const owner = owners.includes(m.email);
    people.set(m.email, { email: m.email, role: owner ? 'admin' : m.role, operatorCode: owner ? '' : m.operator_code || '', owner, wheelz: owner || !m.operator_code, on: Boolean(m.alerts) });
  }
  for (const email of fixed) people.set(email, { email, role: '', operatorCode: '', owner: false, ...people.get(email), wheelz: true, on: true });
  for (const o of (ops.data || []).filter((x) => x.active)) {
    for (const email of (o.emails || []).map((e) => String(e).toLowerCase())) {
      const p = people.get(email);
      if (!p) people.set(email, { email, role: '', operatorCode: o.code, owner: false, wheelz: false, on: true });
      else if (p.operatorCode === o.code) p.on = true;
    }
  }
  return { people: [...people.values()], activeCodes: (ops.data || []).filter((o) => o.active).map((o) => o.code) };
}

/** Who is emailed about a booking: { wheelz: [emails], byOperator: { code: [emails] } }, after each person's choices (Team tab, Emails). */
export async function alertsFor(codes = [], alert, settings, places = []) {
  const { people, activeCodes } = await alertPeople();
  const yes = (p) => gets(settings, p, alert, places);
  const wheelz = people.filter((p) => p.wheelz && yes(p)).map((p) => p.email);
  const byOperator = Object.fromEntries(
    (codes || []).filter((c) => activeCodes.includes(c)).map((c) => [c, people.filter((p) => !p.wheelz && p.operatorCode === c && yes(p)).map((p) => p.email)])
  );
  return { wheelz, byOperator };
}

/** Who decides on a staff request: that operator's operators, else the Wheelz admins. Each can switch these emails off. */
export async function deciders(operatorCode = null, settings, places = []) {
  const { people } = await alertPeople();
  const yes = (p) => gets(settings, p, 'request', places);
  const own = operatorCode ? people.filter((p) => p.operatorCode === operatorCode && yes(p)).map((p) => p.email) : [];
  return own.length ? own : people.filter((p) => p.wheelz && yes(p)).map((p) => p.email);
}

// ---------------------------------------------------------------------------
const mapMember = (m) => ({ email: m.email, role: m.role, operatorCode: m.operator_code || '', alerts: m.alerts });

/** Admins get everyone; an operator gets their own company; a Wheelz operator gets Wheelz staff. */
export async function loadTeam(user) {
  const rows = (await teamRows()).filter((m) => !user.operatorCode || m.operator_code === user.operatorCode).map(mapMember);
  if (user.operatorCode) return { members: rows };
  if (user.role !== 'admin') return { members: rows.filter((m) => !m.operatorCode && m.role === 'staff') };
  const owners = adminEmails();
  const saved = new Set(rows.map((m) => m.email));
  return {
    members: [
      ...owners.filter((e) => !saved.has(e)).map((email) => ({ email, role: 'admin', operatorCode: '', alerts: replyEmails().includes(email) })),
      ...rows
    ].map((m) => ({ ...m, owner: owners.includes(m.email) })),
    // Still set in Vercel; they keep working until removed there
    vercel: { staff: list('OPERATOR_ALLOWED_EMAILS').filter((e) => !saved.has(e) && !owners.includes(e)), alerts: replyEmails() },
    people: (await alertPeople()).people // the Emails table
  };
}

export const teamActions = {
  // Admins manage everyone. Operators add and remove their own staff.
  async saveMember(user, body) {
    if (!runs(user)) return { status: 403, error: 'Only admins and operators can manage the team.' };
    const m = body.member || {};
    const email = String(m.email || '').trim().toLowerCase();
    const own = user.role !== 'admin'; // operators add staff to their own company only
    const operatorCode = own ? user.operatorCode : String(m.operatorCode || '') || null;
    const role = own ? 'staff' : m.role;
    if (!EMAIL.test(email)) return { status: 400, error: 'Enter a valid email.' };
    if (!['admin', 'operator', 'staff'].includes(role) || (role === 'admin' && operatorCode)) return { status: 400, error: 'Pick a role.' };
    if (adminEmails().includes(email) && role !== 'admin') return { status: 400, error: `${email} is the owner and stays an admin.` };
    if (email === user.email && role !== user.role) return { status: 400, error: 'You cannot change your own role.' };

    const { data: old, error: oldError } = await supabase.from('team').select('*').eq('email', email).maybeSingle();
    if (oldError) throw oldError;
    if (own && (old ? (old.operator_code || null) !== user.operatorCode || old.role !== 'staff' : await accessFor(email))) return { status: 409, error: `${email} already has access.` };
    if (operatorCode) {
      const { data: op } = await supabase.from('operators').select('code').eq('code', operatorCode).maybeSingle();
      if (!op) return { status: 400, error: 'Operator not found.' };
    }
    const row = { role, operator_code: operatorCode, alerts: m.alerts !== false };
    const wasOn = Boolean(old?.alerts);
    const { error } = old ? await supabase.from('team').update(row).eq('email', email) : await supabase.from('team').insert({ email, ...row, added_by: actor(user) });
    if (error?.code === '23514') return { status: 503, error: 'The database needs an update first: re-run supabase/schema.sql in Supabase.' };
    if (error) throw error;
    // Alerts switched on (or a new person): a saved choice of no booking emails would leave the switch doing nothing, so it is cleared
    if (row.alerts && !wasOn) {
      const { data } = await supabase.from('catalog').select('offerings').eq('id', 'emails').maybeSingle();
      const emails = cleanEmailSettings(data?.offerings);
      if (emails.people[email] && !emails.people[email].some((a) => a !== 'request')) {
        delete emails.people[email];
        const saved = await supabase.from('catalog').upsert({ id: 'emails', offerings: emails, updated_at: new Date().toISOString(), updated_by: actor(user) });
        if (saved.error) throw saved.error;
        return { team: await loadTeam(user), ...(user.role === 'admin' ? { emails } : {}) };
      }
    }
    return { team: await loadTeam(user) };
  },

  async removeMember(user, body) {
    if (!runs(user)) return { status: 403, error: 'Only admins and operators can manage the team.' };
    const email = String(body.email || '').trim().toLowerCase();
    if (email === user.email) return { status: 400, error: 'You cannot remove yourself.' };
    let q = supabase.from('team').delete().eq('email', email);
    if (user.role !== 'admin') q = (user.operatorCode ? q.eq('operator_code', user.operatorCode) : q.is('operator_code', null)).eq('role', 'staff');
    const { error } = await q;
    if (error) throw error;
    return { team: await loadTeam(user) };
  }
};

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
