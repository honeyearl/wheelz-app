import { supabase } from './clients.js';
import { cleanEmailSettings, STAFF_ALERTS, alertsOpenTo, needsSwitch } from '../shared/emails.js';
import { alertPeople, loadTeam } from './operators.js';
import { getLocations } from './catalog.js';
import { actor } from './actor.js';

/** Email switches (see shared/emails.js). If they cannot be read, every email stays on. */
export async function emailSettings() {
  const { data, error } = await supabase.from('catalog').select('offerings').eq('id', 'emails').maybeSingle();
  if (error) console.error('Email settings lookup failed:', error.message);
  return cleanEmailSettings(data?.offerings);
}

export const emailActions = {
  async saveEmails(user, body) {
    if (user.role !== 'admin') return { status: 403, error: 'Only admins can change emails.' };
    const emails = cleanEmailSettings(body.emails);
    const { error } = await supabase.from('catalog').upsert({ id: 'emails', offerings: emails, updated_at: new Date().toISOString(), updated_by: actor(user) });
    if (error) throw error;
    return { emails };
  },

  /** One person's staff alerts, from the Emails table. Ticking a box for someone whose Alerts switch is off turns the switch on. */
  async saveAlerts(user, body) {
    if (user.role !== 'admin') return { status: 403, error: 'Only admins can change emails.' };
    const email = String(body.email || '').trim().toLowerCase();
    const person = (await alertPeople()).people.find((p) => p.email === email);
    if (!person) return { status: 404, error: `${email} is not on the team.` };
    const picked = Array.isArray(body.alerts) ? body.alerts : [];
    const list = STAFF_ALERTS.filter((a) => picked.includes(a) && alertsOpenTo(person).includes(a));
    if (!person.on && needsSwitch(person, list)) {
      const { data: row, error: rowError } = await supabase.from('team').select('email').eq('email', email).maybeSingle();
      if (rowError) throw rowError;
      const { error } = row
        ? await supabase.from('team').update({ alerts: true }).eq('email', email)
        : await supabase.from('team').insert({ email, role: 'admin', operator_code: null, alerts: true, added_by: actor(user) }); // an owner not yet in the Team table
      if (error) throw error;
    }
    const emails = await emailSettings();
    emails.people[email] = list;
    const { error } = await supabase.from('catalog').upsert({ id: 'emails', offerings: emails, updated_at: new Date().toISOString(), updated_by: actor(user) });
    if (error) throw error;
    return { emails, team: await loadTeam(user) };
  },

  /** The locations one person is told about. Every location ticked = no saved choice, so a location added later is included. */
  async saveAlertPlaces(user, body) {
    if (user.role !== 'admin') return { status: 403, error: 'Only admins can change emails.' };
    const email = String(body.email || '').trim().toLowerCase();
    if (!(await alertPeople()).people.some((p) => p.email === email)) return { status: 404, error: `${email} is not on the team.` };
    const all = (await getLocations()).map((l) => l.id);
    const picked = all.filter((id) => (Array.isArray(body.places) ? body.places : []).includes(id));
    const emails = await emailSettings();
    if (picked.length === all.length) delete emails.places[email];
    else emails.places[email] = picked;
    const { error } = await supabase.from('catalog').upsert({ id: 'emails', offerings: emails, updated_at: new Date().toISOString(), updated_by: actor(user) });
    if (error) throw error;
    return { emails };
  }
};
