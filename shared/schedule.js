// Times, opening hours and scooter locations, shared by the storefront and the server.
export const DAILY_LAUNCH_TIMES = ['10:00 AM', '12:00 PM', '2:00 PM', '4:00 PM']; // used until a tour has its own times
const OPEN = 9 * 60;
const CLOSE = 18 * 60;
const MINUTE = 60000;
const DAY = 86400000;

/** "2:30 PM" → 870, or null */
export function toMinutes(time) {
  const m = /^(\d{1,2}):(\d{2})\s*(AM|PM)$/i.exec(String(time || '').trim());
  if (!m || Number(m[1]) < 1 || Number(m[1]) > 12 || Number(m[2]) > 59) return null;
  return ((Number(m[1]) % 12) + (m[3].toUpperCase() === 'PM' ? 12 : 0)) * 60 + Number(m[2]);
}

export function fromMinutes(total, pad = false) {
  const h = Math.floor(total / 60) % 24;
  const hour = String(h % 12 || 12).padStart(pad ? 2 : 1, '0');
  return `${hour}:${String(total % 60).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`;
}

/** Pickup and return times: every 15 minutes, 9 AM to 6 PM */
export const RENTAL_HOURS = Array.from({ length: (CLOSE - OPEN) / 15 + 1 }, (_, i) => fromMinutes(OPEN + i * 15, true));

/** Puerto Rico wall-clock time as a plain number (no time zones to trip over). */
export const wallMs = (date, time) => {
  const [y, m, d] = String(date).split('-').map(Number);
  return Date.UTC(y, m - 1, d) + (toMinutes(time) || 0) * MINUTE;
};
export const dateOf = (ms) => new Date(ms).toISOString().slice(0, 10);
export const timeOf = (ms, pad = false) => fromMinutes(Math.floor((ms % DAY) / MINUTE), pad);
/** Puerto Rico is always UTC-4. */
export const wallFromInstant = (at) => new Date(at).getTime() - 4 * 60 * MINUTE;
export const nowWall = () => wallFromInstant(Date.now());

/** Last return: 6 PM, or later when a package picked up at opening needs it (10 hours = 7 PM). */
export const closeOf = (o) => Math.max(CLOSE, OPEN + Math.max(0, ...(o?.packages || []).map((p) => p.hours)) * 60);
const lastStart = (hours) => (hours >= 24 ? CLOSE : Math.max(OPEN, CLOSE - hours * 60));

export const isRentalTime = (time, close = CLOSE) => {
  const m = toMinutes(time);
  return m !== null && m >= OPEN && m <= close && m % 15 === 0;
};

/** Next pickup (15-minute steps) that also allows the return during opening hours. */
export function nextPickup(hours, now = nowWall()) {
  let day = Math.floor(now / DAY) * DAY;
  let minute = Math.max(OPEN, Math.ceil((now - day) / MINUTE / 15) * 15);
  if (minute > lastStart(hours)) {
    day += DAY;
    minute = OPEN;
  }
  const ms = day + minute * MINUTE;
  return { date: dateOf(ms), time: timeOf(ms, true) };
}

/** Pickup times offered on a date for a rental of `hours` (0 = the guest picks the return). */
export function pickupTimes(date, hours, current = '', now = nowWall()) {
  const fits = (t) => isRentalTime(t) && wallMs(date, t) >= now && toMinutes(t) <= lastStart(hours);
  return [...new Set([...RENTAL_HOURS, current])].filter(fits).sort((a, b) => toMinutes(a) - toMinutes(b));
}

/** Departure times of a guided tour. */
export const timesFor = (offering) => (offering?.times?.length ? offering.times : DAILY_LAUNCH_TIMES);

/** Sorted, valid, no repeats: ["9:00 AM", "2:30 PM"] */
export const cleanTimes = (times) =>
  [...new Set((Array.isArray(times) ? times : []).map(toMinutes).filter((m) => m !== null))].sort((a, b) => a - b).slice(0, 24).map((m) => fromMinutes(m));

/** How long a tour keeps its scooters, read from its duration text ("90 mins", "3.5 hours"). */
export function tourMs(offering) {
  const m = /([\d.]+)\s*(h|m)/i.exec(offering?.durationEn || '');
  const n = Number(m?.[1]);
  return (n > 0 ? (m[2].toLowerCase() === 'h' ? n * 60 : n) : 120) * MINUTE;
}

// ---------------------------------------------------------------------------
// Locations. Admins edit these in the Scooters tab; these are the starting values.
// scooters: null = use the rental's own fleet size
// ---------------------------------------------------------------------------
export const DEFAULT_LOCATIONS = [
  { id: 'catano', name: 'Cataño', address: '1939 Las Nereidas Ave, Cataño, PR 00962', operatorCode: '', scooters: null },
  { id: 'loiza', name: 'Loíza', address: '2434 Calle Loíza, San Juan, PR 00913', operatorCode: 'mariah', scooters: null },
  { id: 'old-san-juan', name: 'Old San Juan', address: 'Paseo Covadonga, Calle Juan Antonio Corretjer, Local #9, San Juan, PR 00901', operatorCode: 'mariah', scooters: null }
];
const FIRST_LOCATION = { 'tour-catano': 'catano', 'rental-scooter': 'catano', 'tour-osj': 'old-san-juan' };

/** Where an offering's scooters come from. '' = it does not use scooters. */
/** Booking pages and the places each one shows. '/' is Cataño; any other address shows everything. */
export const PAGES = { '': ['catano'], srpr: ['loiza', 'old-san-juan'] };
export const MOVED = { catano: '', loiza: 'srpr', 'old-san-juan': 'srpr' }; // old addresses

export const scootersFrom = (offering) => (typeof offering?.locationId === 'string' ? offering.locationId : FIRST_LOCATION[offering?.id] || '');

/** Every place an offering runs from. */
export const placesOf = (offering) => (offering?.pickups?.length ? offering.pickups : [scootersFrom(offering)].filter(Boolean));
