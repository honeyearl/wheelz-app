// ============================================================================
// SERVER-SIDE PRICE CATALOG (source of truth for what customers are charged)
// ----------------------------------------------------------------------------
// The browser can be edited by anyone, so the server NEVER trusts prices sent
// from the client. Offerings live in Supabase (table `catalog`, row 'live').
// Until an admin publishes a catalog, the defaults in shared/catalog.js apply.
// ============================================================================
import { supabase } from './clients.js';
import { todayInPR } from './partners.js';
import { DEFAULT_LOCATIONS } from '../shared/schedule.js';
import { DEFAULT_OFFERINGS, sanitizeOfferings, operatorsOf, slugOf, invalid } from '../shared/catalog.js';

export const TAXES = {
  tax1: { name: 'Puerto Rico State IVU', ratePercent: 10.5 },
  tax2: { name: 'Municipal IVU', ratePercent: 1.0 }
};

/** "Pay cash at check-in" is on unless CASH_PAYMENTS=off */
export const cashEnabled = () => String(process.env.CASH_PAYMENTS || 'on').toLowerCase() !== 'off';

const OLD_RENTAL_PLACE = 'Wheelz Cataño Hub (Waterfront)'; // rentals saved before they had a real address

/** Live catalog: { offerings, updatedAt, updatedBy }. `failed` is set when the lookup broke and the defaults stand in. */
export async function getCatalog() {
  const { data, error } = await supabase.from('catalog').select('offerings, updated_at, updated_by').eq('id', 'live').maybeSingle();
  if (error) console.error('Catalog lookup failed, using defaults:', error.message);
  if (!data?.offerings?.length) return { offerings: sanitizeOfferings(DEFAULT_OFFERINGS), updatedAt: null, updatedBy: null, ...(error ? { failed: true } : {}) };
  const offerings = data.offerings.map((o) => (o.meetingPoint === OLD_RENTAL_PLACE ? { ...o, meetingPoint: DEFAULT_LOCATIONS[0].address } : o));
  return { offerings, updatedAt: data.updated_at, updatedBy: data.updated_by };
}

/** Operators as customers may see them on the storefront: code, name, logo, page (the address of their storefront, "/<page>"). An empty list when they cannot be read. */
export async function publicOperators() {
  const { data, error } = await supabase.from('operators').select('*');
  if (error) {
    console.error('Operator lookup failed, storefront shows no operator names:', error.message);
    return [];
  }
  return (data || []).filter((o) => o.active !== false).map((o) => ({ code: o.code, name: o.name, logo: o.logo_url || '', page: o.page || o.code, tagline: o.tagline || '', taglineEs: o.tagline_es || '' }));
}

/** Operators decide on bookings of their own offerings. A combo shared with another company stays with the admins. */
export async function owns(user, booking) {
  if (!user.operatorCode) return true;
  const { offerings } = await getCatalog();
  return offerings.find((o) => o.id === booking.offering_id)?.operatorCode === user.operatorCode;
}

/** Validates and publishes a new catalog. Returns the saved offerings. */
export async function publishCatalog(offerings, byEmail) {
  const clean = sanitizeOfferings(offerings);
  const { offerings: before } = await getCatalog();
  // An operator's storefront address cannot be taken by an offering (one that already holds it is left alone)
  const pages = new Set((await publicOperators()).map((o) => o.page));
  const held = new Set(before.map(slugOf));
  const clash = clean.find((o) => pages.has(o.slug) && !held.has(o.slug));
  if (clash) throw invalid(`${clash.titleEn}: the address "${clash.slug}" is an operator's page. Choose another.`);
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

/** Pickup locations with their scooter counts. Kept in the catalog table as the row 'locations'. */
export async function getLocations() {
  const [saved, fleet] = await Promise.all([
    supabase.from('catalog').select('offerings').eq('id', 'locations').maybeSingle(),
    supabase.from('fleet').select('location, rear_seat').eq('status', 'maintenance')
  ]);
  if (saved.error) console.error('Locations lookup failed, using defaults:', saved.error.message);
  const list = saved.data?.offerings?.length ? saved.data.offerings : DEFAULT_LOCATIONS;
  const same = (a, b) => String(a || '').trim().toLowerCase() === String(b || '').trim().toLowerCase();
  return list.map((l) => {
    const out = (fleet.data || []).filter((s) => same(s.location, l.name));
    return { ...l, inMaintenance: out.length, jumpSeatsInMaintenance: out.filter((s) => s.rear_seat).length };
  });
}

export const locationActions = {
  async saveLocation(user, body) {
    if (user.role !== 'admin') return { status: 403, error: 'Only admins can change locations.' };
    const l = body.location || {};
    const name = String(l.name || '').trim().slice(0, 60);
    const address = String(l.address || '').trim().slice(0, 200);
    const scooters = l.scooters === '' || l.scooters == null ? null : Number(l.scooters);
    if (!name || !address) return { status: 400, error: 'Enter the location name and address.' };
    if (scooters !== null && !(Number.isInteger(scooters) && scooters >= 0 && scooters <= 500)) return { status: 400, error: 'Scooters must be a whole number.' };
    const jumpSeats = l.jumpSeats === '' || l.jumpSeats == null ? null : Number(l.jumpSeats);
    if (jumpSeats !== null && !(Number.isInteger(jumpSeats) && jumpSeats >= 0 && jumpSeats <= 500)) return { status: 400, error: 'Scooters with a jump seat must be a whole number.' };
    if (jumpSeats !== null && scooters !== null && jumpSeats > scooters) return { status: 400, error: 'Scooters with a jump seat cannot be more than the scooters to rent.' };
    const list = (await getLocations()).map(({ inMaintenance, jumpSeatsInMaintenance, ...x }) => x);
    const slug = name.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40);
    const old = list.find((x) => x.id === l.id);
    if (!old && (!slug || list.some((x) => x.id === slug))) return { status: 409, error: 'That location already exists.' };
    const row = { id: old?.id || slug, name, address, operatorCode: String(l.operatorCode || ''), scooters, ...(jumpSeats ? { jumpSeats } : {}) };
    const next = old ? list.map((x) => (x.id === old.id ? row : x)) : [...list, row];
    const save = (id, offerings) => supabase.from('catalog').upsert({ id, offerings, updated_at: new Date().toISOString(), updated_by: user.email });
    const { error } = await save('locations', next);
    if (error) throw error;

    // Rentals that showed the old address now show the new one
    const { offerings } = await getCatalog();
    let catalog;
    if (old && old.address !== address && offerings.some((o) => o.meetingPoint === old.address)) {
      catalog = { offerings: await publishCatalog(offerings.map((o) => (o.meetingPoint === old.address ? { ...o, meetingPoint: address } : o)), user.email) };
    }
    return { locations: await getLocations(), ...(catalog ? { catalog } : {}) };
  }
};
