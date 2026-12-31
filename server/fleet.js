// Scooters and their maintenance history.
import { supabase } from './clients.js';
import { runs } from './operators.js';
import { actor } from './actor.js';

export const FLEET_STATUSES = ['available', 'maintenance', 'retired'];
export const LOG_KINDS = ['Inspection', 'Tires', 'Brakes', 'Battery', 'Lights', 'Repair', 'Cleaning', 'Damage', 'Other'];
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const text = (v, max) => String(v ?? '').trim().slice(0, max) || null;

/** An operator only gets the scooters they are holding. */
export async function loadFleet(operatorCode = null) {
  let q = supabase.from('fleet').select('*').order('id', { ascending: true }).limit(500);
  if (operatorCode) q = q.eq('operator_code', operatorCode);
  const { data: scooters, error } = await q;
  if (error) throw error;
  const { data: logs, error: logError } = scooters.length
    ? await supabase.from('fleet_log').select('*').in('scooter_id', scooters.map((s) => s.id)).order('done_on', { ascending: false }).limit(5000)
    : { data: [] };
  if (logError) throw logError;
  return scooters.map((s) => ({
    id: s.id, model: s.model, color: s.color, rearSeat: s.rear_seat, location: s.location, operatorCode: s.operator_code || '',
    status: s.status, plate: s.plate, nextServiceOn: s.next_service_on, notes: s.notes,
    log: logs.filter((l) => l.scooter_id === s.id).map((l) => ({ id: l.id, doneOn: l.done_on, kind: l.kind, note: l.note, cost: Number(l.cost || 0), by: l.logged_by }))
  }));
}

export const fleetActions = {
  async saveScooter(user, body) {
    if (!runs(user)) return { status: 403, error: 'Only admins and operators can add or move scooters.' };
    const s = body.scooter || {};
    const id = String(s.id || '').trim().toUpperCase();
    if (!/^[A-Z0-9-]{1,20}$/.test(id)) return { status: 400, error: 'Scooter number: letters, numbers and dashes only (for example C80-01).' };
    if (!FLEET_STATUSES.includes(s.status)) return { status: 400, error: 'Pick a status.' };
    const row = {
      id, model: text(s.model, 60) || 'Segway C80', color: text(s.color, 30), rear_seat: Boolean(s.rearSeat), location: text(s.location, 60),
      operator_code: user.operatorCode || s.operatorCode || null, status: s.status, plate: text(s.plate, 40), next_service_on: DATE.test(s.nextServiceOn || '') ? s.nextServiceOn : null, notes: text(s.notes, 500)
    };
    let change = s.isNew ? supabase.from('fleet').insert(row) : supabase.from('fleet').update(row).eq('id', id);
    if (!s.isNew && user.operatorCode) change = change.eq('operator_code', user.operatorCode);
    const { data, error } = await change.select('id');
    if (error?.code === '23505') return { status: 409, error: `Scooter ${id} already exists.` };
    if (error) throw error;
    if (!data.length) return { status: 404, error: 'Scooter not found.' };
    return { fleet: await loadFleet(user.operatorCode) };
  },

  async logMaintenance(user, body) {
    const { data: scooter, error } = await supabase.from('fleet').select('id, operator_code').eq('id', String(body.scooterId || '')).maybeSingle();
    if (error) throw error;
    if (!scooter || (user.operatorCode && scooter.operator_code !== user.operatorCode)) return { status: 404, error: 'Scooter not found.' };
    const cost = Number(body.cost || 0);
    if (!DATE.test(body.doneOn || '')) return { status: 400, error: 'Pick the date the work was done.' };
    if (!LOG_KINDS.includes(body.kind)) return { status: 400, error: 'Pick the type of work.' };
    if (!(cost >= 0 && cost < 100000)) return { status: 400, error: 'Enter a valid cost.' };
    const { error: logError } = await supabase.from('fleet_log').insert({ scooter_id: scooter.id, done_on: body.doneOn, kind: body.kind, note: text(body.note, 500), cost, logged_by: actor(user) });
    if (logError) throw logError;
    const update = {};
    if (['available', 'maintenance'].includes(body.status)) update.status = body.status;
    if (DATE.test(body.nextServiceOn || '')) update.next_service_on = body.nextServiceOn;
    if (Object.keys(update).length) {
      const { error: updateError } = await supabase.from('fleet').update(update).eq('id', scooter.id);
      if (updateError) throw updateError;
    }
    return { fleet: await loadFleet(user.operatorCode) };
  }
};
