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

// ---------------------------------------------------------------------------
// Listing fields: how an offering shows on the homepage and at its own address (/<slug>)
// ---------------------------------------------------------------------------
export const OFFERING_STATUSES = ['draft', 'waitlist', 'bookable', 'archived'];
export const PRICING_MODELS = ['per_person', 'per_unit', 'per_group'];
// Addresses the app already uses; an offering cannot take one of these as its slug
export const RESERVED_SLUGS = ['plan', 'q', 'api', 'all', 'srpr', 'catano', 'loiza', 'old-san-juan', 'assets', 'forms'];
const SLUG_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const URL_RE = /^https:\/\/[^\s"'<>]{1,490}$/;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const whole = (v, max) => {
  const n = Math.round(Number(v));
  return Number.isFinite(n) && n >= 0 && n <= max ? n : 0;
};
const url = (v) => (URL_RE.test(String(v || '').trim()) ? String(v).trim() : '');

export const slugify = (v) => String(v || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60).replace(/-+$/, '');
/** Offerings saved before statuses existed are on sale */
export const statusOf = (o) => (OFFERING_STATUSES.includes(o?.status) ? o.status : 'bookable');
/** Only these can be paid for; the server refuses the rest */
export const isBookable = (o) => statusOf(o) === 'bookable';
/** "rental" (a thing taken for a length of time) or "session" (a place at a set time) */
export const kindOf = (o) => (o?.type === 'duration_rental' ? 'rental' : 'session');
export const slugOf = (o) => (SLUG_RE.test(o?.slug || '') && o.slug.length <= 60 ? o.slug : slugify(o?.titleEn) || String(o?.id || ''));
export const pricingModelOf = (o) => (PRICING_MODELS.includes(o?.pricingModel) ? o.pricingModel : kindOf(o) === 'rental' ? 'per_unit' : 'per_person');

/**
 * "Back to your ship" wording, shown on an offering whose rule is switched on. This is the only place it is written;
 * {minutes} becomes the offering's buffer.
 */
export const SHIP_RULE_WORDING = {
  en: 'Cruise guests: this experience ends at least {minutes} minutes before all-aboard time.',
  es: 'Cruceristas: esta experiencia termina al menos {minutes} minutos antes de la hora de abordaje.'
};
export const shipRuleLine = (o, lang = 'en') =>
  o?.shipRule?.on && o.shipRule.bufferMinutes > 0 ? (SHIP_RULE_WORDING[lang] || SHIP_RULE_WORDING.en).replace('{minutes}', o.shipRule.bufferMinutes) : '';

function listingFields(o) {
  return {
    slug: slugOf(o),
    status: statusOf(o),
    category: slugify(o.category).slice(0, 40),
    sortOrder: whole(o.sortOrder, 9999),
    featured: Boolean(o.featured),
    // Kept off the marketplace (the list at "/") by an admin; still at its own address and on its operator's page
    ...(o.marketHidden ? { marketHidden: true } : {}),
    // Kept off the homepage (descubrecatano.com) by an admin, whatever its category
    ...(o.homeHidden ? { homeHidden: true } : {}),
    descEn: text(o.descEn, 2000),
    descEs: text(o.descEs, 2000),
    heroImage: url(o.heroImage),
    gallery: (Array.isArray(o.gallery) ? o.gallery : []).map(url).filter(Boolean).slice(0, 8),
    pricingModel: pricingModelOf(o),
    minAge: whole(o.minAge, 99),
    maxWeightLb: whole(o.maxWeightLb, 1000),
    restrictionsEn: text(o.restrictionsEn),
    restrictionsEs: text(o.restrictionsEs),
    mapUrl: url(o.mapUrl),
    vendorName: text(o.vendorName, 80),
    // Session schedule rules: weekdays it runs (0 = Sunday; empty = every day) and dates it does not
    days: [...new Set((Array.isArray(o.days) ? o.days : []).map(Number).filter((d) => Number.isInteger(d) && d >= 0 && d <= 6))].sort(),
    blackoutDates: [...new Set((Array.isArray(o.blackoutDates) ? o.blackoutDates : []).filter((d) => DATE_RE.test(d || '')))].sort().slice(0, 120),
    waiverTemplate: slugify(o.waiverTemplate).slice(0, 40),
    // "Back to your ship" rule: on/off and how many minutes before all-aboard the guest is back
    shipRule: { on: Boolean(o.shipRule?.on), bufferMinutes: whole(o.shipRule?.bufferMinutes, 600) }
  };
}

const basePriceOf = (o) => {
  if (kindOf(o) !== 'rental') return { basePrice: num(o.pricePerGuest), priceUnit: pricingModelOf(o) === 'per_group' ? 'group' : 'person' };
  if (o.packages?.length) return { basePrice: num(o.packages[0].price), priceUnit: `${o.packages[0].hours}h` };
  return isOn(o, 'hourlyOn') ? { basePrice: num(o.hourlyRate), priceUnit: 'hour' } : { basePrice: num(o.firstDayRate), priceUnit: 'day' };
};

/** What the homepage may know: offerings on sale or taking a waitlist, without anything internal. */
export function publicCards(offerings) {
  const both = (en, es) => ({ en: en || '', es: es || en || '' });
  return offerings
    .filter((o) => o.mode !== 'track_only' && ['waitlist', 'bookable'].includes(statusOf(o)))
    .map((o) => ({
      slug: slugOf(o),
      status: statusOf(o),
      type: kindOf(o),
      name: both(o.titleEn, o.titleEs),
      shortDescription: both(o.highlightEn, o.highlightEs),
      longDescription: both(o.descEn, o.descEs),
      category: o.category || '',
      sortOrder: o.sortOrder || 0,
      featured: Boolean(o.featured),
      heroImage: o.heroImage || '',
      gallery: o.gallery || [],
      pricingModel: pricingModelOf(o),
      ...basePriceOf(o),
      addOns: [
        ...(o.fees || []).filter((f) => f.active).map((f) => ({ name: f.name, amount: f.amount, refundable: Boolean(f.refundable) })),
        ...(o.jumpSeatOn ? [{ name: 'Jump seat', amount: num(o.jumpSeatPrice ?? JUMP_SEAT_PRICE), refundable: false }] : [])
      ],
      duration: both(o.durationEn, o.durationEs),
      meetingPoint: o.meetingPoint || '',
      mapUrl: o.mapUrl || '',
      vendor: o.vendorName || '',
      capacity: kindOf(o) === 'rental' ? o.maxFleetCount || 0 : o.maxCapacityPerSlot || 0,
      times: o.type === 'fixed_slot_activity' ? timesFor(o) : [],
      days: o.days || [],
      blackoutDates: o.blackoutDates || [],
      minAge: o.minAge || 0,
      maxWeightLb: o.maxWeightLb || 0,
      restrictions: both(o.restrictionsEn, o.restrictionsEs),
      shipRule: { on: Boolean(o.shipRule?.on), bufferMinutes: o.shipRule?.bufferMinutes || 0 }
    }))
    .sort((a, b) => a.sortOrder - b.sortOrder || a.name.en.localeCompare(b.name.en));
}

// Validation errors are safe to show to the portal user
export const invalid = (message) => Object.assign(new Error(message), { expose: true });

/** Returns a clean offerings array, or throws Error with a readable message. */
export function sanitizeOfferings(input) {
  if (!Array.isArray(input) || input.length === 0) throw invalid('At least one offering is required');
  if (input.length > 50) throw invalid('Too many offerings');
  const seen = new Set();
  // Addresses typed in the form are taken first; an offering without one gets its title's, numbered when that is in use
  const typed = input.map((o) => (SLUG_RE.test(o?.slug || '') && o.slug.length <= 60 ? o.slug : ''));
  const slugs = new Set();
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
    Object.assign(clean, listingFields({ ...o, titleEn: clean.titleEn, id }));
    if (typed[i]) {
      if (RESERVED_SLUGS.includes(clean.slug)) throw invalid(`${clean.titleEn}: the address "${clean.slug}" is already used by the app. Choose another.`);
      if (slugs.has(clean.slug)) throw invalid(`${clean.titleEn}: another offering already uses the address "${clean.slug}"`);
    } else {
      const free = (v) => v && !RESERVED_SLUGS.includes(v) && !slugs.has(v) && !typed.includes(v);
      const base = clean.slug.slice(0, 56);
      clean.slug = [clean.slug, ...[2, 3, 4, 5, 6, 7, 8, 9].map((n) => `${base}-${n}`), id].find(free) || id;
    }
    slugs.add(clean.slug);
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
  meetingPoint: 'meeting point', durationEn: 'duration (EN)', durationEs: 'duration (ES)'
};
// Listing fields: named in the summary, without the before and after (long text, lists, links)
const LISTING_LABELS = [
  ['category', 'category', ''], ['sortOrder', 'sort order', 0], ['featured', 'featured', false], ['marketHidden', 'shown on the marketplace', false], ['homeHidden', 'shown on the homepage', false],
  ['descEn', 'long description (EN)', ''], ['descEs', 'long description (ES)', ''], ['heroImage', 'main photo', ''], ['gallery', 'photo gallery', []],
  ['minAge', 'minimum age', 0], ['maxWeightLb', 'maximum weight', 0], ['restrictionsEn', 'restrictions (EN)', ''], ['restrictionsEs', 'restrictions (ES)', ''],
  ['mapUrl', 'map link', ''], ['vendorName', 'partner name', ''], ['days', 'days it runs', []], ['blackoutDates', 'closed dates', []], ['waiverTemplate', 'waiver template', '']
];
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
    if ((old.operatorCode || '') !== (o.operatorCode || '')) lines.push(`${o.titleEn}: operator ${old.operatorCode || 'Descubre'} → ${o.operatorCode || 'Descubre'}`);
    if ((old.mode || 'own') !== (o.mode || 'own')) lines.push(`${o.titleEn}: ${OFFERING_MODES[old.mode || 'own']} → ${OFFERING_MODES[o.mode || 'own']}`);
    if ((old.rideNow || 0) !== (o.rideNow || 0)) lines.push(`${o.titleEn}: Ride now ${o.rideNow ? `${o.rideNow}h` : 'off'}`);
    if (statusOf(old) !== statusOf(o)) lines.push(`${o.titleEn}: status ${statusOf(old)} → ${statusOf(o)}`);
    if (slugOf(old) !== slugOf(o)) lines.push(`${o.titleEn}: address /${slugOf(old)} → /${slugOf(o)}`);
    for (const [k, name, empty] of LISTING_LABELS) if (JSON.stringify(old[k] ?? empty) !== JSON.stringify(o[k] ?? empty)) lines.push(`${o.titleEn}: ${name} changed`);
    if (pricingModelOf(old) !== pricingModelOf(o)) lines.push(`${o.titleEn}: priced ${pricingModelOf(old).replace('_', ' ')} → ${pricingModelOf(o).replace('_', ' ')}`);
    const ship = (x) => (x.shipRule?.on ? `on (${x.shipRule.bufferMinutes || 0} min)` : 'off');
    if (ship(old) !== ship(o)) lines.push(`${o.titleEn}: back-to-ship rule ${ship(old)} → ${ship(o)}`);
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
      ? { ...o, operatorCode: was.operatorCode || '', mode: was.mode, taxable: was.taxable !== false, locationId: scootersFrom(was), pickups: was.pickups || [], marketHidden: Boolean(was.marketHidden), homeHidden: Boolean(was.homeHidden) }
      : { ...o, operatorCode: '', mode: 'own', taxable: true, locationId: '', pickups: [], marketHidden: false, homeHidden: false };
  });
}

/** Puts one operator's proposed offerings into the full live catalog without touching anyone else's. */
export function mergeOperatorOfferings(live, proposed, code) {
  const mine = new Map(proposed.map((o) => [o.id, o]));
  const taken = new Set(live.filter((o) => o.operatorCode !== code).map((o) => o.id));
  const merged = live
    .filter((o) => o.operatorCode !== code || mine.has(o.id))
    .map((o) => (o.operatorCode === code ? { ...mine.get(o.id), operatorCode: code, mode: o.mode, taxable: o.taxable !== false, locationId: scootersFrom(o), pickups: o.pickups || [], marketHidden: Boolean(o.marketHidden), homeHidden: Boolean(o.homeHidden) } : o));
  const existing = new Set(live.map((o) => o.id));
  for (const o of proposed) if (!existing.has(o.id) && !taken.has(o.id)) merged.push({ ...o, operatorCode: code, mode: 'book_only', taxable: true, locationId: '', marketHidden: false, homeHidden: false });
  return merged;
}
