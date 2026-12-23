import { supabase } from './clients.js';
import { BookingError } from './pricing.js';

// Unpaid checkouts hold their seats for this long, then free up automatically.
const HOLD_MINUTES = 30;

async function activeBookings(applyFilters) {
  let query = supabase
    .from('bookings')
    .select('offering_id, quantity, payment_status, created_at, booking_date, booking_time, leg1_date, leg1_time, leg2_date, leg2_time, dropoff_date')
    .in('payment_status', ['paid', 'pending_payment', 'cash_due']);
  query = applyFilters(query);
  const { data, error } = await query;
  if (error) throw new Error(`Capacity lookup failed: ${error.message}`);
  const cutoff = Date.now() - HOLD_MINUTES * 60000;
  return (data || []).filter(
    (b) => b.payment_status !== 'pending_payment' || new Date(b.created_at).getTime() > cutoff
  );
}

// Seats already taken on a single tour slot (includes joint-tour legs).
async function seatsTaken(tourKey, date, time) {
  const legCol = tourKey === 'tour-catano' ? 'leg1' : tourKey === 'tour-osj' ? 'leg2' : null;
  const rows = await activeBookings((q) =>
    legCol
      ? q.or(`and(booking_date.eq.${date},offering_id.eq.${tourKey}),and(${legCol}_date.eq.${date},offering_id.eq.tour-joint)`)
      : q.eq('offering_id', tourKey).eq('booking_date', date)
  );
  return rows.reduce((sum, b) => {
    if (b.offering_id === tourKey && b.booking_time === time) return sum + b.quantity;
    if (legCol && b.offering_id === 'tour-joint' && b[`${legCol}_time`] === time && b[`${legCol}_date`] === date) {
      return sum + b.quantity;
    }
    return sum;
  }, 0);
}

export async function assertCapacity(offeringId, quote) {
  const { offering, quantity, schedule } = quote;

  if (offering.type === 'fixed_slot_activity') {
    const taken = await seatsTaken(offeringId, schedule.booking_date, schedule.booking_time);
    if (taken + quantity > offering.maxCapacityPerSlot) throw new BookingError('That time slot is sold out', 409);
  }

  if (offering.type === 'open_day_pass') {
    const taken = await seatsTaken(offeringId, schedule.booking_date, schedule.booking_time);
    if (taken + quantity > offering.maxCapacityPerSlot) throw new BookingError('That date is sold out', 409);
  }

  if (offering.type === 'multi_leg_bundle') {
    const leg1 = await seatsTaken('tour-catano', schedule.leg1_date, schedule.leg1_time);
    const leg2 = await seatsTaken('tour-osj', schedule.leg2_date, schedule.leg2_time);
    if (leg1 + quantity > offering.maxCapacityPerSlot || leg2 + quantity > offering.maxCapacityPerSlot) {
      throw new BookingError('One of the tour legs is sold out', 409);
    }
  }

  if (offering.type === 'duration_rental') {
    // Any rental whose date range overlaps this one counts against the fleet.
    const rows = await activeBookings((q) =>
      q.eq('offering_id', offeringId).lte('booking_date', schedule.dropoff_date).gte('dropoff_date', schedule.booking_date)
    );
    const inUse = rows.reduce((s, b) => s + b.quantity, 0);
    if (inUse + quantity > offering.maxFleetCount) throw new BookingError('Not enough scooters available for those dates', 409);
  }
}
