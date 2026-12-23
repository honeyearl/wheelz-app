import { rentalPrice, promoDiscount } from '../shared/pricing.js';
import { TAXES, DAILY_LAUNCH_TIMES, RENTAL_HOURS } from './catalog.js';

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const round2 = (n) => Math.round(n * 100) / 100;

export class BookingError extends Error {
  constructor(message, status = 400) {
    super(message);
    this.status = status;
  }
}

// Today's date in Puerto Rico (YYYY-MM-DD), so "past date" checks use local time.
function todayInPR() {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Puerto_Rico' }).format(new Date());
}

function requireDate(value, label) {
  if (!DATE_RE.test(value || '')) throw new BookingError(`Invalid ${label}`);
  if (value < todayInPR()) throw new BookingError(`${label} cannot be in the past`);
  return value;
}

function requireTime(value, allowed, label) {
  if (!allowed.includes(value)) throw new BookingError(`Invalid ${label}`);
  return value;
}

function parseTimeToMinutes(timeStr) {
  const m = String(timeStr).trim().match(/^(\d{1,2}):(\d{2})\s*(AM|PM)$/i);
  if (!m) return 0;
  let h = parseInt(m[1], 10);
  const min = parseInt(m[2], 10);
  const p = m[3].toUpperCase();
  if (p === 'PM' && h !== 12) h += 12;
  if (p === 'AM' && h === 12) h = 0;
  return h * 60 + min;
}

function toUtcMs(dateStr, timeStr) {
  const [y, mo, d] = dateStr.split('-').map(Number);
  return Date.UTC(y, mo - 1, d) + parseTimeToMinutes(timeStr) * 60000;
}

/**
 * Validates the customer's selection and returns a fully server-priced booking.
 * Only the selection (offering, dates, times, quantity) comes from the browser;
 * `offerings` is the live catalog loaded on the server (see getCatalog()).
 * `promo` is an already-validated promo code (see server/promos.js) or null.
 */
export function buildQuote(input, offerings, promo = null) {
  const offering = offerings.find((o) => o.id === input.offeringId);
  if (!offering || offering.mode === 'track_only') throw new BookingError('Unknown experience');

  const quantity = Number(input.quantity);
  if (!Number.isInteger(quantity) || quantity < 1) throw new BookingError('Invalid quantity');

  const lang = input.lang === 'es' ? 'es' : 'en';
  const schedule = {
    booking_date: null, booking_time: null,
    leg1_date: null, leg1_time: null, leg2_date: null, leg2_time: null,
    dropoff_date: null, dropoff_time: null
  };
  let baseSubtotal;
  let rental = null;
  let scheduleSummary;

  switch (offering.type) {
    case 'fixed_slot_activity': {
      if (quantity > offering.maxCapacityPerSlot) throw new BookingError('Too many guests for one slot');
      schedule.booking_date = requireDate(input.date, 'date');
      schedule.booking_time = requireTime(input.time, DAILY_LAUNCH_TIMES, 'time');
      baseSubtotal = offering.pricePerGuest * quantity;
      scheduleSummary = `${schedule.booking_date} • ${schedule.booking_time}`;
      break;
    }
    case 'multi_leg_bundle': {
      if (quantity > offering.maxCapacityPerSlot) throw new BookingError('Too many guests for one slot');
      schedule.leg1_date = requireDate(input.leg1Date, 'Cataño date');
      schedule.leg1_time = requireTime(input.leg1Time, DAILY_LAUNCH_TIMES, 'Cataño time');
      schedule.leg2_date = requireDate(input.leg2Date, 'Old San Juan date');
      schedule.leg2_time = requireTime(input.leg2Time, DAILY_LAUNCH_TIMES, 'Old San Juan time');
      if (schedule.leg1_date === schedule.leg2_date && schedule.leg1_time === schedule.leg2_time) {
        throw new BookingError('The two tour legs cannot be at the same time');
      }
      schedule.booking_date = schedule.leg1_date;
      schedule.booking_time = schedule.leg1_time;
      baseSubtotal = offering.pricePerGuest * quantity;
      scheduleSummary = `Cataño: ${schedule.leg1_date} (${schedule.leg1_time}) + Old San Juan: ${schedule.leg2_date} (${schedule.leg2_time})`;
      break;
    }
    case 'duration_rental': {
      if (quantity > offering.maxFleetCount) throw new BookingError('Not enough scooters available');
      schedule.booking_date = requireDate(input.pickupDate, 'pickup date');
      schedule.booking_time = requireTime(input.pickupTime, RENTAL_HOURS, 'pickup time');
      schedule.dropoff_date = requireDate(input.dropoffDate, 'drop-off date');
      schedule.dropoff_time = requireTime(input.dropoffTime, RENTAL_HOURS, 'drop-off time');
      rental = rentalPrice(offering, toUtcMs(schedule.dropoff_date, schedule.dropoff_time) - toUtcMs(schedule.booking_date, schedule.booking_time));
      if (!rental) throw new BookingError('Drop-off must be after pickup');
      baseSubtotal = rental.unit * quantity;
      scheduleSummary = `${schedule.booking_date} ${schedule.booking_time} → ${schedule.dropoff_date} ${schedule.dropoff_time}`;
      break;
    }
    case 'open_day_pass': {
      if (quantity > offering.maxCapacityPerSlot) throw new BookingError('Not enough spots available');
      schedule.booking_date = requireDate(input.date, 'date');
      schedule.booking_time = 'Anytime';
      baseSubtotal = offering.pricePerGuest * quantity;
      scheduleSummary = `${schedule.booking_date} • ${lang === 'es' ? 'Entrada Flexible' : 'Anytime Day Entry'}`;
      break;
    }
    default:
      throw new BookingError('This experience cannot be booked online yet');
  }

  baseSubtotal = round2(baseSubtotal);
  let discountAmount = 0;
  if (promo) {
    const { amount, error } = promoDiscount(promo, { offeringId: offering.id, subtotal: baseSubtotal, quantity, rental });
    if (error) throw new BookingError(error);
    discountAmount = amount;
    baseSubtotal = round2(baseSubtotal - amount); // taxes and commissions are on the discounted price
  }
  const taxable = offering.taxable !== false;
  const tax1Amount = taxable ? round2((baseSubtotal * TAXES.tax1.ratePercent) / 100) : 0;
  const tax2Amount = taxable ? round2((baseSubtotal * TAXES.tax2.ratePercent) / 100) : 0;
  const fees = offering.fees
    .filter((f) => f.active && f.amount > 0)
    .map(({ id, name, amount, refundable }) => ({ id, name, amount: round2(amount), refundable }));
  const refundableTotal = round2(fees.filter((f) => f.refundable).reduce((s, f) => s + f.amount, 0));
  const nonRefundableTotal = round2(fees.filter((f) => !f.refundable).reduce((s, f) => s + f.amount, 0));
  const totalAmount = round2(baseSubtotal + tax1Amount + tax2Amount + refundableTotal + nonRefundableTotal);
  if (promo && totalAmount < 0.5) throw new BookingError('This code makes the booking free. Contact us to reserve it.');
  if (totalAmount < 0.5) throw new BookingError('This experience is not available for online booking yet');

  return {
    offering,
    lang,
    quantity,
    title: lang === 'es' ? offering.titleEs : offering.titleEn,
    scheduleSummary,
    schedule,
    baseSubtotal,
    discountAmount,
    tax1Amount,
    tax2Amount,
    taxAmount: round2(tax1Amount + tax2Amount),
    fees,
    refundableTotal,
    nonRefundableTotal,
    totalAmount
  };
}
