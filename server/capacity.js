import { supabase } from './clients.js';
import { BookingError } from './pricing.js';
import { getLocations } from './catalog.js';
import { unitsLeft, jumpSeatsLeft } from '../shared/capacity.js';
import { dateOf, nowWall } from '../shared/schedule.js';

// Unpaid checkouts hold their seats for this long, then free up automatically.
const HOLD_MINUTES = 30;
const LONGEST_RENTAL_DAYS = 60;

/** Bookings that hold seats or scooters from today on. */
export async function activeBookings() {
  const today = dateOf(nowWall());
  const { data, error } = await supabase
    .from('bookings')
    .select('*')
    .in('payment_status', ['paid', 'pending_payment', 'cash_due'])
    .gte('booking_date', dateOf(nowWall() - LONGEST_RENTAL_DAYS * 86400000))
    .order('booking_date', { ascending: false })
    .limit(5000);
  if (error) throw new Error(`Capacity lookup failed: ${error.message}`);
  const cutoff = Date.now() - HOLD_MINUTES * 60000;
  return data.filter(
    (b) => (b.payment_status !== 'pending_payment' || new Date(b.created_at).getTime() > cutoff) && [b.booking_date, b.leg2_date, b.dropoff_date].some((d) => d >= today)
  );
}

/** What the storefront needs to show availability: dates and quantities only, nothing about guests. */
export const publicBusy = (rows) =>
  rows.map(({ offering_id, quantity, booking_date, booking_time, leg1_date, leg1_time, leg2_date, leg2_time, dropoff_date, dropoff_time, returned_at, pickup, jump_seats }) => ({
    offering_id, quantity, booking_date, booking_time, leg1_date, leg1_time, leg2_date, leg2_time, dropoff_date, dropoff_time, returned_at, ...(pickup ? { pickup } : {}), ...(jump_seats ? { jump_seats } : {})
  }));

const SOLD_OUT = {
  fixed_slot_activity: 'That time slot is sold out',
  open_day_pass: 'That date is sold out',
  multi_leg_bundle: 'One of the tour legs is sold out',
  duration_rental: 'Not enough scooters available for those dates'
};

export async function assertCapacity(offeringId, { offering, quantity, schedule, pickup, jumpSeats = 0 }, offerings) {
  const [busy, locations] = await Promise.all([activeBookings(), getLocations()]);
  if (unitsLeft({ offering_id: offeringId, ...schedule, pickup }, { offerings, locations, busy }) < quantity) throw new BookingError(SOLD_OUT[offering.type], 409);
  if (jumpSeats > 0 && jumpSeatsLeft({ offering_id: offeringId, ...schedule, pickup }, { offerings, locations, busy }) < jumpSeats) throw new BookingError('Not enough jump seat scooters are available for that time', 409);
}
