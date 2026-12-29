// How many spots or scooters are left. The storefront and the server use this same file.
// Tours, combo legs and rentals at one location draw on the same scooters.
import { wallMs, wallFromInstant, tourMs, scootersFrom } from './schedule.js';

const LEGS = ['tour-catano', 'tour-osj'];
const hoursNeeded = ({ start, end }) => end > start;

/** Every stretch of time a booking keeps seats and scooters busy. Works on saved bookings and on a new selection. */
export function usesOf(b, offerings) {
  const find = (id) => offerings.find((o) => o.id === id);
  const tour = (id, date, time, location) => {
    const start = wallMs(date, time);
    return { tourId: id, date, time, location, start, end: start + tourMs(find(id)), quantity: b.quantity, jumpSeats: b.jump_seats || 0 };
  };
  if (b.leg1_date) {
    return [[LEGS[0], b.leg1_date, b.leg1_time], [LEGS[1], b.leg2_date, b.leg2_time]].map(([id, d, t]) => tour(id, d, t, scootersFrom(find(id))));
  }
  const o = find(b.offering_id);
  if (b.dropoff_date) {
    const due = wallMs(b.dropoff_date, b.dropoff_time);
    const back = b.returned_at ? Math.min(due, wallFromInstant(b.returned_at)) : due; // an early return frees the scooter
    return [{ rentalId: b.offering_id, location: b.pickup || scootersFrom(o), start: wallMs(b.booking_date, b.booking_time), end: back, quantity: b.quantity, jumpSeats: b.jump_seats || 0 }].filter(hoursNeeded);
  }
  if (!b.booking_date) return [];
  return [tour(b.offering_id, b.booking_date, b.booking_time, o?.type === 'fixed_slot_activity' ? scootersFrom(o) : '')];
}

/** Where a booking's scooters leave from, by name: "Cataño", or "Cataño / Old San Juan" for a combo. '' when the experience has no location. */
export function locationNames(b, offerings, locations) {
  return [...new Set(locationIds(b, offerings).map((id) => locations.find((l) => l.id === id)?.name).filter(Boolean))].join(' / ');
}

/** The location ids behind those names: both legs of a combo, the pickup place of a rental, the tour's own. */
export function locationIds(b, offerings) {
  const find = (id) => offerings.find((o) => o.id === id);
  const ids = b.leg1_date ? LEGS.map((id) => scootersFrom(find(id))) : [b.pickup || scootersFrom(find(b.offering_id))];
  return [...new Set(ids.filter(Boolean))];
}

/** Most units in use at the same moment between start and end. */
function peak(uses, start, end, of = 'quantity') {
  const events = uses.filter((u) => u.start < end && u.end > start).flatMap((u) => [[Math.max(u.start, start), u[of] || 0], [u.end, -(u[of] || 0)]]);
  events.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  let now = 0;
  let most = 0;
  for (const [, n] of events) most = Math.max(most, (now += n));
  return most;
}

/** Scooters with a jump seat that can be booked at a location (0 until a count is entered). They are part of the location's scooters. */
export function jumpSeatsAt(locationId, locations) {
  const place = locations.find((l) => l.id === locationId);
  return place ? Math.max(0, (place.jumpSeats || 0) - (place.jumpSeatsInMaintenance || 0)) : 0;
}

/** Jump seat scooters still free for a selection (same fields as unitsLeft). */
export function jumpSeatsLeft(selection, { offerings, locations, busy, taken = busy.flatMap((b) => usesOf(b, offerings)) }) {
  const offering = offerings.find((o) => o.id === selection.offering_id);
  if (!offering?.jumpSeatOn) return 0;
  const left = usesOf({ ...selection, quantity: 1 }, offerings).map((u) => jumpSeatsAt(u.location, locations) - peak(taken.filter((x) => x.location === u.location), u.start, u.end, 'jumpSeats'));
  return left.length ? Math.max(0, Math.min(...left)) : 0;
}

/** Scooters that can be booked at a location; null = no limit set. */
export function scootersAt(locationId, offerings, locations) {
  const place = locations.find((l) => l.id === locationId);
  if (!place) return null;
  // A rental picked up at several places shares its own scooter count until each place has a count
  const rentals = offerings.filter((o) => o.type === 'duration_rental' && scootersFrom(o) === locationId && !(o.pickups?.length > 1)).map((o) => o.maxFleetCount || 0);
  const owned = place.scooters ?? (rentals.length ? Math.max(...rentals) : null);
  return owned === null ? null : Math.max(0, owned - (place.inMaintenance || 0));
}

/**
 * Units still free for a selection (same field names as a booking row; quantity is ignored).
 * ctx = { offerings, locations, busy } where busy = active booking rows (or taken = their uses, already worked out).
 */
export function unitsLeft(selection, { offerings, locations, busy, taken = busy.flatMap((b) => usesOf(b, offerings)) }) {
  const offering = offerings.find((o) => o.id === selection.offering_id);
  if (!offering) return 0;
  const left = usesOf({ ...selection, quantity: 1 }, offerings).map((u) => {
    const limits = [];
    if (u.tourId) {
      const seats = Math.min(...[offering, offerings.find((o) => o.id === u.tourId)].map((o) => o?.maxCapacityPerSlot || Infinity));
      limits.push(seats - taken.filter((x) => x.tourId === u.tourId && x.date === u.date && x.time === u.time).reduce((s, x) => s + x.quantity, 0));
    }
    const fleet = u.location ? scootersAt(u.location, offerings, locations) : null;
    if (fleet !== null) limits.push(fleet - peak(taken.filter((x) => x.location === u.location), u.start, u.end));
    else if (u.rentalId) limits.push((offering.maxFleetCount || 0) - peak(taken.filter((x) => x.rentalId === u.rentalId), u.start, u.end));
    return Math.min(...limits);
  });
  return left.length ? Math.max(0, Math.min(...left)) : 0;
}
