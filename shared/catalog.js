import { DEFAULT_LOCATIONS, timesFor, cleanTimes, scootersFrom } from './schedule.js';

// Default offerings (used until an admin publishes a catalog to Supabase).
// Shared by the storefront and the server so prices can never drift apart.
const createFee = (id, name, amount, refundable = false, active = true) => ({ id, name, amount, refundable, active });

export const DEFAULT_OFFERINGS = [
  {
    id: 'tour-catano',
    type: 'fixed_slot_activity',
    titleEn: 'Cataño Waterfront Guided Scooter Tour',
    titleEs: 'Tour Guiado en Scooter • Malecón de Cataño',
    durationEn: '90 mins',
    durationEs: '90 mins',
    pricePerGuest: 89,
    maxCapacityPerSlot: 8,
    meetingPoint: 'Cataño Waterfront • Pier 2 Kiosk',
    highlightEn: 'Guided electric scooter ride & safety briefing along the bayfront boardwalk and murals.',
    highlightEs: 'Recorrido guiado en scooter eléctrico y orientación de seguridad por el malecón y murales.',
    badgeEn: 'Guided Scooter',
    badgeEs: 'Scooter Guiado',
    visualGradient: 'linear-gradient(135deg, #0F3D3E 0%, #1C5D5E 55%, #2D7A78 100%)',
    tagPattern: 'CATAÑO SCOOTER RIDE',
    fees: [
      createFee('fee-cat-1', 'Security Deposit', 50, true, false),
      createFee('fee-cat-2', 'Damage Waiver', 15, false, false)
    ]
  },
  {
    id: 'tour-osj',
    type: 'fixed_slot_activity',
    titleEn: 'Old San Juan Historic Guided Scooter Tour',
    titleEs: 'Tour Guiado en Scooter • Viejo San Juan',
    durationEn: '90 mins',
    durationEs: '90 mins',
    pricePerGuest: 89,
    maxCapacityPerSlot: 8,
    meetingPoint: 'Old San Juan Pier 1 Plaza',
    highlightEn: 'Guided electric scooter ride & safety briefing past historic fortress walls and pastel plazas.',
    highlightEs: 'Recorrido guiado en scooter eléctrico y orientación de seguridad por las murallas y plazas históricas.',
    badgeEn: 'Guided Scooter',
    badgeEs: 'Scooter Guiado',
    visualGradient: 'linear-gradient(135deg, #9B3B21 0%, #D95D39 60%, #E68A5C 100%)',
    tagPattern: 'OSJ SCOOTER RIDE',
    fees: [
      createFee('fee-osj-1', 'Security Deposit', 50, true, false),
      createFee('fee-osj-2', 'Damage Waiver', 15, false, false)
    ]
  },
  {
    id: 'tour-joint',
    type: 'multi_leg_bundle',
    titleEn: 'Cataño + Old San Juan Joint Guided Scooter Tour',
    titleEs: 'Tour Combinado en Scooter Cataño + Viejo San Juan',
    durationEn: '3.5 hours',
    durationEs: '3.5 horas',
    pricePerGuest: 133.5,
    maxCapacityPerSlot: 8,
    meetingPoint: 'Cataño Ferry Terminal / Old San Juan Pier 1',
    highlightEn: 'Includes ferry ride plus two guided electric scooter rides (Cataño waterfront + Old San Juan) with independent scheduling.',
    highlightEs: 'Incluye viaje en ferry más dos recorridos guiados en scooter eléctrico (malecón de Cataño + Viejo San Juan) con horario independiente.',
    badgeEn: 'Ferry + 2 Guided Rides',
    badgeEs: 'Ferry + 2 Tours Guiados',
    visualGradient: 'linear-gradient(135deg, #0F3D3E 0%, #1E4E5F 48%, #D95D39 100%)',
    tagPattern: 'CROSS-BAY SCOOTERS',
    fees: [
      createFee('fee-jnt-1', 'Security Deposit', 75, true, false),
      createFee('fee-jnt-2', 'Damage Waiver', 20, false, false)
    ]
  },
  {
    id: 'rental-scooter',
    type: 'duration_rental',
    titleEn: 'Stand-Alone Scooter Rental',
    titleEs: 'Alquiler Independiente de Scooter',
    durationEn: 'Hourly or Multi-Day',
    durationEs: 'Por Hora o Multi-Día',
    hourlyRate: 25,
    firstDayRate: 125,
    additionalDayRate: 75,
    maxFleetCount: 12,
    meetingPoint: DEFAULT_LOCATIONS[0].address,
    highlightEn: '$25/hr under 24h • $125 for 24h (1 day) • +$75 each additional day.',
    highlightEs: '$25/hr (<24h) • $125 por 24h (1 día) • +$75 cada día adicional.',
    badgeEn: 'Flexible Duration',
    badgeEs: 'Duración Flexible',
    visualGradient: 'linear-gradient(135deg, #2C3639 0%, #3F4E4F 55%, #A27B5C 100%)',
    tagPattern: 'FREEDOM RIDE',
    fees: [
      createFee('fee-rnt-1', 'Security Deposit', 100, true, true),
      createFee('fee-rnt-2', 'Damage Waiver', 19, false, true)
    ]
  }
];

// ---------------------------------------------------------------------------
// Catalog validation (server uses this before saving; anything unknown is dropped)
// ---------------------------------------------------------------------------
export const JUMP_SEAT_TYPES = ['fixed_slot_activity', 'duration_rental'];
export const JUMP_SEAT_PRICE = 10;
export const OFFERING_TYPES = ['fixed_slot_activity', 'multi_leg_bundle', 'duration_rental', 'open_day_pass'];
const TEXT_FIELDS = ['titleEn', 'titleEs', 'durationEn', 'durationEs', 'meetingPoint', 'highlightEn', 'highlightEs', 'badgeEn', 'badgeEs', 'tagPattern'];
const NUMBER_FIELDS = ['pricePerGuest', 'maxCapacityPerSlot', 'firstHourRate', 'hourlyRate', 'firstDayRate', 'additionalDayRate', 'maxFleetCount'];
// Rental rate switches and what they are when an older offering doesn't have them
export const RATE_SWITCHES = { firstHourOn: false, hourlyOn: true, firstDayOn: true, additionalDayOn: true, dayCapOn: false };
const RATE_OF = { firstHourOn: ['firstHourRate', 'first-hour price'], hourlyOn: ['hourlyRate', 'hourly rate'], firstDayOn: ['firstDayRate', '24-hour price'], additionalDayOn: ['additionalDayRate', 'extra-day price'] };
const isOn = (o, k) => (typeof o?.[k] === 'boolean' ? o[k] : RATE_SWITCHES[k]);
// Who runs it: own = we book and serve, book_only = we book and take payment, an operator serves it,
//              track_only = booked elsewhere; hidden from customers
export const OFFERING_MODES = { own: 'We book and serve', book_only: 'We book, operator serves', track_only: 'Booked elsewhere (hidden from customers)' };
const ID_RE = /^[a-z0-9-]{1,60}$/;
const GRADIENT_RE = /^[#0-9a-zA-Z(),.%\s-]{0,200}$/;

const num = (v) => {
  const n = Number(v);
  return Number.isFinite(n) && n >= 0 && n <= 100000 ? Math.round(n * 100) / 100 : 0;
};
const text = (v, max = 300) => String(v ?? '').trim().slice(0, max);

// Validation errors are safe to show to the portal user
const invalid = (message) => Object.assign(new Error(message), { expose: true });

/** Returns a clean offerings array, or throws Error with a readable message. */
export function sanitizeOfferings(input) {
  if (!Array.isArray(input) || input.length === 0) throw invalid('At least one offering is required');
  if (input.length > 50) throw invalid('Too many offerings');
  const seen = new Set();
  return input.map((o, i) => {
    const id = String(o?.id || '');
    if (!ID_RE.test(id)) throw invalid(`Offering #${i + 1} has an invalid id`);
    if (seen.has(id)) throw invalid(`Duplicate offering id: ${id}`);
    seen.add(id);
    if (!OFFERING_TYPES.includes(o.type)) throw invalid(`Offering ${id} has an invalid type`);
    const clean = { id, type: o.type };
    for (const f of TEXT_FIELDS) clean[f] = text(o[f]);
    for (const f of NUMBER_FIELDS) clean[f] = num(o[f]);
    if (!clean.titleEn) throw invalid(`Offering ${id} needs an English title`);
    clean.titleEs = clean.titleEs || clean.titleEn;
    if (o.type === 'duration_rental') {
      for (const k of Object.keys(RATE_SWITCHES)) clean[k] = isOn(o, k);
      clean.packages = (Array.isArray(o.packages) ? o.packages : []).slice(0, 12).map((p) => ({ hours: Number(p?.hours), price: num(p?.price) })).sort((a, b) => a.hours - b.hours);
      if (clean.packages.length) {
        if (clean.packages.some((p) => !Number.isInteger(p.hours) || p.hours < 1 || p.hours > 11)) throw invalid(`${clean.titleEn}: packages last 1 to 11 hours`);
        if (new Set(clean.packages.map((p) => p.hours)).size < clean.packages.length) throw invalid(`${clean.titleEn}: two packages have the same hours`);
        if (clean.packages.some((p) => !p.price)) throw invalid(`${clean.titleEn}: enter a price for each package`);
        if (!clean.firstDayOn) throw invalid(`${clean.titleEn}: packages need a 24-hour price`);
        Object.assign(clean, { firstHourOn: false, hourlyOn: false, dayCapOn: false });
      }
      // "Ride now" on the booking page: hours of the quick booking, 0 = off
      const quick = Number(o.rideNow) || 0;
      clean.rideNow = clean.packages.length ? (clean.packages.find((p) => p.hours === quick) || (quick ? clean.packages[0] : { hours: 0 })).hours : clean.hourlyOn && Number.isInteger(quick) && quick >= 1 && quick <= 8 ? quick : 0;
      if (!clean.hourlyOn && !clean.firstDayOn) throw invalid(`${clean.titleEn}: turn on the hourly rate or the 24-hour price`);
      for (const [k, [rate, label]] of Object.entries(RATE_OF)) if (clean[k] && !clean[rate]) throw invalid(`${clean.titleEn}: enter the ${label} or turn it off`);
    }
    if (o.type === 'fixed_slot_activity') {
      clean.times = cleanTimes(timesFor(o));
      if (!clean.times.length) throw invalid(`${clean.titleEn}: add at least one departure time`);
    }
    clean.locationId = ID_RE.test(scootersFrom(o)) ? scootersFrom(o) : '';
    // Rentals picked up at more than one place: the guest chooses at checkout
    const places = o.type === 'duration_rental' ? [...new Set([clean.locationId, ...(Array.isArray(o.pickups) ? o.pickups : [])].filter((p) => ID_RE.test(p || '')))] : [];
    clean.pickups = places.length > 1 ? places.slice(0, 10) : [];
    if (clean.pickups.length) clean.rideNow = 0; // the guest has to choose a place first
    clean.operatorCode = /^[a-z0-9-]{2,30}$/.test(o.operatorCode || '') ? o.operatorCode : '';
    clean.mode = Object.hasOwn(OFFERING_MODES, o.mode) ? o.mode : 'own';
    clean.taxable = o.taxable !== false; // taxes are charged unless switched off
    // Jump seat add-on (a second rider on a scooter with a rear seat): guided tours and rentals only
    clean.jumpSeatOn = JUMP_SEAT_TYPES.includes(o.type) && Boolean(o.jumpSeatOn);
    clean.jumpSeatPrice = num(o.jumpSeatPrice ?? JUMP_SEAT_PRICE);
    clean.visualGradient = GRADIENT_RE.test(o.visualGradient || '') ? o.visualGradient : '';
    clean.fees = (Array.isArray(o.fees) ? o.fees : []).slice(0, 10).map((f, j) => ({
      id: ID_RE.test(String(f?.id || '')) ? f.id : `fee-${id}-${j + 1}`,
      name: text(f?.name, 80) || 'Fee',
      amount: num(f?.amount),
      refundable: Boolean(f?.refundable),
      active: Boolean(f?.active)
    }));
    return clean;
  });
}

// ---------------------------------------------------------------------------
// Human-readable summary of what changed between two catalogs
// ---------------------------------------------------------------------------
const LABELS = {
  pricePerGuest: 'price / guest', maxCapacityPerSlot: 'spots / slot', firstHourRate: 'first-hour rate', hourlyRate: 'hourly rate',
  firstDayRate: 'day-1 rate', additionalDayRate: 'extra-day rate', maxFleetCount: 'fleet size',
  titleEn: 'title (EN)', titleEs: 'title (ES)', highlightEn: 'description (EN)', highlightEs: 'description (ES)',
  meetingPoint: 'meeting point'
};
const MONEY = new Set(['pricePerGuest', 'firstHourRate', 'hourlyRate', 'firstDayRate', 'additionalDayRate']);
const show = (k, v) => (MONEY.has(k) ? `$${Number(v || 0).toFixed(2)}` : `"${v ?? ''}"`);

export function describeCatalogChanges(before = [], after = []) {
  const lines = [];
  const prev = new Map(before.map((o) => [o.id, o]));
  const next = new Map(after.map((o) => [o.id, o]));
  for (const o of after) {
    const old = prev.get(o.id);
    if (!old) {
      lines.push(`New offering: ${o.titleEn}`);
      continue;
    }
    for (const k of Object.keys(LABELS)) {
      if ((old[k] ?? '') !== (o[k] ?? '') && !(old[k] == null && o[k] === 0)) {
        lines.push(`${o.titleEn}: ${LABELS[k]} ${show(k, old[k])} → ${show(k, o[k])}`);
      }
    }
    if (o.type === 'duration_rental') {
      const names = { firstHourOn: 'first-hour rate', hourlyOn: 'hourly rate', firstDayOn: 'day-1 rate', additionalDayOn: 'extra-day rate', dayCapOn: 'day-price cap' };
      for (const k of Object.keys(names)) if (isOn(old, k) !== isOn(o, k)) lines.push(`${o.titleEn}: ${names[k]} turned ${isOn(o, k) ? 'on' : 'off'}`);
    }
    const packs = (x) => (x.packages || []).map((p) => `${p.hours}h $${p.price}`).join(', ') || 'none';
    if (packs(old) !== packs(o)) lines.push(`${o.titleEn}: packages ${packs(old)} → ${packs(o)}`);
    if (o.type === 'fixed_slot_activity' && timesFor(old).join() !== timesFor(o).join()) lines.push(`${o.titleEn}: departures ${timesFor(old).join(', ')} → ${timesFor(o).join(', ')}`);
    if ((old.pickups || []).join() !== (o.pickups || []).join()) lines.push(`${o.titleEn}: pickup at ${(o.pickups || []).join(', ') || scootersFrom(o) || 'none'}`);
    else if (scootersFrom(old) !== scootersFrom(o)) lines.push(`${o.titleEn}: scooters from ${scootersFrom(old) || 'none'} → ${scootersFrom(o) || 'none'}`);
    if ((old.operatorCode || '') !== (o.operatorCode || '')) lines.push(`${o.titleEn}: operator ${old.operatorCode || 'Wheelz'} → ${o.operatorCode || 'Wheelz'}`);
    if ((old.mode || 'own') !== (o.mode || 'own')) lines.push(`${o.titleEn}: ${OFFERING_MODES[old.mode || 'own']} → ${OFFERING_MODES[o.mode || 'own']}`);
    if ((old.rideNow || 0) !== (o.rideNow || 0)) lines.push(`${o.titleEn}: Ride now ${o.rideNow ? `${o.rideNow}h` : 'off'}`);
    if ((old.taxable !== false) !== (o.taxable !== false)) lines.push(`${o.titleEn}: taxes turned ${o.taxable !== false ? 'on' : 'off'}`);
    const seatPrice = (x) => Number(x.jumpSeatPrice ?? JUMP_SEAT_PRICE);
    if (Boolean(old.jumpSeatOn) !== Boolean(o.jumpSeatOn)) lines.push(`${o.titleEn}: jump seat add-on turned ${o.jumpSeatOn ? `on ($${seatPrice(o).toFixed(2)} each)` : 'off'}`);
    else if (o.jumpSeatOn && seatPrice(old) !== seatPrice(o)) lines.push(`${o.titleEn}: jump seat price $${seatPrice(old).toFixed(2)} → $${seatPrice(o).toFixed(2)}`);
    const feeKey = (f) => `${f.name}|${f.amount}|${f.refundable}|${f.active}`;
    const oldFees = (old.fees || []).map(feeKey).join(',');
    const newFees = (o.fees || []).map(feeKey).join(',');
    if (oldFees !== newFees) {
      const fmt = (fees) => (fees || []).filter((f) => f.active).map((f) => `${f.name} $${Number(f.amount).toFixed(2)}`).join(', ') || 'none';
      lines.push(`${o.titleEn}: active fees ${fmt(old.fees)} → ${fmt(o.fees)}`);
    }
  }
  for (const o of before) if (!next.has(o.id)) lines.push(`Removed offering: ${o.titleEn}`);
  return lines;
}

// ---------------------------------------------------------------------------
// Operator separation
// ---------------------------------------------------------------------------
/** Operators that serve an offering. The combo tour belongs to whoever runs either leg. */
export function operatorsOf(offering, offerings) {
  const legs = offering.type === 'multi_leg_bundle' ? offerings.filter((o) => o.id === 'tour-catano' || o.id === 'tour-osj') : [];
  return [...new Set([offering, ...legs].map((o) => o.operatorCode).filter(Boolean))];
}

/** A Wheelz operator's catalog: who runs each experience, its taxes, scooters and pickups stay as the admins set them. */
export function keepServiceSettings(live, proposed) {
  if (!Array.isArray(proposed)) return proposed;
  const set = new Map(live.map((o) => [o.id, o]));
  return proposed.map((o) => {
    const was = set.get(o?.id);
    return was
      ? { ...o, operatorCode: was.operatorCode || '', mode: was.mode, taxable: was.taxable !== false, locationId: scootersFrom(was), pickups: was.pickups || [] }
      : { ...o, operatorCode: '', mode: 'own', taxable: true, locationId: '', pickups: [] };
  });
}

/** Puts one operator's proposed offerings into the full live catalog without touching anyone else's. */
export function mergeOperatorOfferings(live, proposed, code) {
  const mine = new Map(proposed.map((o) => [o.id, o]));
  const taken = new Set(live.filter((o) => o.operatorCode !== code).map((o) => o.id));
  const merged = live
    .filter((o) => o.operatorCode !== code || mine.has(o.id))
    .map((o) => (o.operatorCode === code ? { ...mine.get(o.id), operatorCode: code, mode: o.mode, taxable: o.taxable !== false, locationId: scootersFrom(o), pickups: o.pickups || [] } : o));
  const existing = new Set(live.map((o) => o.id));
  for (const o of proposed) if (!existing.has(o.id) && !taken.has(o.id)) merged.push({ ...o, operatorCode: code, mode: 'book_only', taxable: true, locationId: '' });
  return merged;
}
