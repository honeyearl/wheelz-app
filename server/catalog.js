// ============================================================================
// SERVER-SIDE PRICE CATALOG (source of truth for what customers are charged)
// ----------------------------------------------------------------------------
// The browser can be edited by anyone, so the server NEVER trusts prices sent
// from the client. Offerings live in Supabase (table `catalog`, row 'live').
// Until an admin publishes a catalog, the defaults in shared/catalog.js apply.
// ============================================================================
import { supabase } from './clients.js';
import { todayInPR } from './partners.js';
import { DEFAULT_OFFERINGS, sanitizeOfferings, operatorsOf } from '../shared/catalog.js';

export const TAXES = {
  tax1: { name: 'Puerto Rico State IVU', ratePercent: 10.5 },
  tax2: { name: 'Municipal IVU', ratePercent: 1.0 }
};

export const DAILY_LAUNCH_TIMES = ['10:00 AM', '12:00 PM', '2:00 PM', '4:00 PM'];
export const RENTAL_HOURS = [
  '09:00 AM', '10:00 AM', '11:00 AM', '12:00 PM', '01:00 PM',
  '02:00 PM', '03:00 PM', '04:00 PM', '05:00 PM', '06:00 PM'
];

/** "Pay cash at check-in" is on unless CASH_PAYMENTS=off */
export const cashEnabled = () => String(process.env.CASH_PAYMENTS || 'on').toLowerCase() !== 'off';

/** Live catalog: { offerings, updatedAt, updatedBy } */
export async function getCatalog() {
  const { data, error } = await supabase.from('catalog').select('offerings, updated_at, updated_by').eq('id', 'live').maybeSingle();
  if (error) console.error('Catalog lookup failed, using defaults:', error.message);
  if (!data?.offerings?.length) return { offerings: sanitizeOfferings(DEFAULT_OFFERINGS), updatedAt: null, updatedBy: null };
  return { offerings: data.offerings, updatedAt: data.updated_at, updatedBy: data.updated_by };
}

/** Validates and publishes a new catalog. Returns the saved offerings. */
export async function publishCatalog(offerings, byEmail) {
  const clean = sanitizeOfferings(offerings);
  const { offerings: before } = await getCatalog();
  const { error } = await supabase
    .from('catalog')
    .upsert({ id: 'live', offerings: clean, updated_at: new Date().toISOString(), updated_by: byEmail });
  if (error) throw new Error(`Could not save catalog: ${error.message}`);

  // When an experience changes hands, its upcoming bookings move with it
  for (const o of clean) {
    const now = operatorsOf(o, clean);
    const old = before.find((x) => x.id === o.id);
    if (JSON.stringify(now) === JSON.stringify(old ? operatorsOf(old, before) : [])) continue;
    const { error: moveError } = await supabase.from('bookings').update({ operator_codes: now }).eq('offering_id', o.id).gte('booking_date', todayInPR());
    if (moveError) throw new Error(`Could not move bookings: ${moveError.message}`);
  }
  return clean;
}
