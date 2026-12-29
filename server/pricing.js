import { rentalPrice, promoDiscount, feesFor, jumpSeatTotal } from '../shared/pricing.js';
import { timesFor, isRentalTime, closeOf, wallMs, nowWall } from '../shared/schedule.js';
import crypto from 'node:crypto';
import { TAXES, getLocations } from './catalog.js';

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

/** A real time on that day that has not passed yet. */
function requireTime(value, ok, date, label, graceMinutes = 0) {
  if (!ok) throw new BookingError(`Invalid ${label}`);
  if (wallMs(date, value) < nowWall() - graceMinutes * 60000) throw new BookingError('That time has already passed. Please pick a later one.');
  return value;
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

  // Jump seat add-on: at most one per scooter booked
  const jumpSeats = Number(input.jumpSeats || 0);
  if (!Number.isInteger(jumpSeats) || jumpSeats < 0 || jumpSeats > quantity) throw new BookingError('Invalid number of jump seats');
  if (jumpSeats > 0 && !offering.jumpSeatOn) throw new BookingError('Jump seats are not offered on this experience');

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
      schedule.booking_time = requireTime(input.time, timesFor(offering).includes(input.time), schedule.booking_date, 'time');
      baseSubtotal = offering.pricePerGuest * quantity;
      scheduleSummary = `${schedule.booking_date} • ${schedule.booking_time}`;
      break;
    }
    case 'multi_leg_bundle': {
      if (quantity > offering.maxCapacityPerSlot) throw new BookingError('Too many guests for one slot');
      schedule.leg1_date = requireDate(input.leg1Date, 'Cataño date');
      schedule.leg1_time = requireTime(input.leg1Time, timesFor(offerings.find((o) => o.id === 'tour-catano')).includes(input.leg1Time), schedule.leg1_date, 'Cataño time');
      schedule.leg2_date = requireDate(input.leg2Date, 'Old San Juan date');
      schedule.leg2_time = requireTime(input.leg2Time, timesFor(offerings.find((o) => o.id === 'tour-osj')).includes(input.leg2Time), schedule.leg2_date, 'Old San Juan time');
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
      schedule.booking_date = requireDate(input.pickupDate, 'pickup date');
      schedule.booking_time = requireTime(input.pickupTime, isRentalTime(input.pickupTime), schedule.booking_date, 'pickup time', 60);
      schedule.dropoff_date = requireDate(input.dropoffDate, 'drop-off date');
      schedule.dropoff_time = requireTime(input.dropoffTime, isRentalTime(input.dropoffTime, closeOf(offering)), schedule.dropoff_date, 'drop-off time');
      rental = rentalPrice(offering, wallMs(schedule.dropoff_date, schedule.dropoff_time) - wallMs(schedule.booking_date, schedule.booking_time));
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

  // The jump seat is part of the ride price: discounted by codes and taxed like it
  const rideSubtotal = round2(baseSubtotal);
  const jumpSeatAmount = jumpSeatTotal(offering, jumpSeats);
  baseSubtotal = round2(rideSubtotal + jumpSeatAmount);
  let discountAmount = 0;
  let discountKind = '';
  if (promo) {
    const { amount, error, kind } = promoDiscount(promo, { offeringId: offering.id, subtotal: baseSubtotal, quantity, rental });
    if (error) throw new BookingError(error);
    discountAmount = amount;
    discountKind = kind;
    baseSubtotal = round2(baseSubtotal - amount); // taxes and commissions are on the discounted price
  }
  // What the jump seat brings in after its share of the discount (partner commission is on the ride only).
  // Percent and fixed codes are spread over ride + jump seat; a per-hour code only touches the ride.
  const spread = ['percent', 'amount'].includes(discountKind) && rideSubtotal + jumpSeatAmount > 0;
  const jumpSeatNet = round2(spread ? jumpSeatAmount * (baseSubtotal / (rideSubtotal + jumpSeatAmount)) : jumpSeatAmount - Math.max(0, discountAmount - rideSubtotal));
  const taxable = offering.taxable !== false;
  const tax1Amount = taxable ? round2((baseSubtotal * TAXES.tax1.ratePercent) / 100) : 0;
  const tax2Amount = taxable ? round2((baseSubtotal * TAXES.tax2.ratePercent) / 100) : 0;
  const fees = feesFor(offering, quantity);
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
    jumpSeats,
    jumpSeatAmount,
    jumpSeatNet,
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

export function newBookingId() {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  return 'WLZ-' + Array.from(crypto.randomBytes(6), (b) => alphabet[b % alphabet.length]).join('');
}

/** Rentals with several pickup places: the guest's choice sets the address and whose scooters are used. */
export async function pickupFor(offering, id) {
  const places = offering.pickups || [];
  if (!places.length) return null;
  const place = (await getLocations()).find((l) => l.id === id && places.includes(l.id));
  if (!place) throw new BookingError('Choose a pickup location');
  return place;
}

/** A guest who already paid another company: that covers the ride and its taxes first. The sale and IVU here are only what is left; deposits and fees are always collected. */
export function creditQuote(quote, paid) {
  const ride = round2(quote.baseSubtotal + quote.taxAmount);
  const credit = Math.min(paid, ride);
  const left = round2(ride - credit);
  const rate = quote.taxAmount ? (TAXES.tax1.ratePercent + TAXES.tax2.ratePercent) / 100 : 0;
  const tax2Amount = rate ? round2((left / (1 + rate)) * (TAXES.tax2.ratePercent / 100)) : 0;
  const tax1Amount = rate ? round2((left / (1 + rate)) * (TAXES.tax1.ratePercent / 100)) : 0;
  return { ...quote, fullPrice: ride, credit, baseSubtotal: round2(left - tax1Amount - tax2Amount), tax1Amount, tax2Amount, taxAmount: round2(tax1Amount + tax2Amount), totalAmount: round2(quote.totalAmount - credit) };
}

/** The columns every booking has, however it is paid. */
export const rowOf = (quote, guest, place) => ({
  id: newBookingId(),
  offering_id: quote.offering.id,
  offering_type: quote.offering.type,
  title: quote.title,
  meeting_point: place?.address || quote.offering.meetingPoint,
  pickup: place?.id || null,
  lang: quote.lang,
  guest_name: guest.name,
  guest_email: guest.email,
  guest_phone: guest.phone,
  quantity: quote.quantity,
  ...(quote.jumpSeats > 0 ? { jump_seats: quote.jumpSeats, jump_seat_total: quote.jumpSeatAmount } : {}), // columns added 2026-12-28; left out when unused
  schedule_summary: quote.scheduleSummary,
  ...quote.schedule,
  base_subtotal: quote.baseSubtotal,
  tax1_amount: quote.tax1Amount,
  tax2_amount: quote.tax2Amount,
  fees: quote.fees,
  refundable_fees_total: quote.refundableTotal,
  non_refundable_fees_total: quote.nonRefundableTotal,
  total_amount: quote.totalAmount,
  waiver_token: crypto.randomBytes(18).toString('base64url') // private link for the waiver form
});

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const clean = (v, max) => String(v ?? '').trim().slice(0, max);
/** { name, email, phone } from a booking form, or a BookingError. */
export function guestOf(body) {
  const guest = { name: clean(body.guestName, 120), email: clean(body.guestEmail, 200).toLowerCase(), phone: clean(body.guestPhone, 40) || null };
  if (!guest.name) throw new BookingError('Please enter your name');
  if (!EMAIL_RE.test(guest.email)) throw new BookingError('Please enter a valid email');
  return guest;
}
