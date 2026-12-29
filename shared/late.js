// Late returns: extra time at the booking's own rate, in 15-minute steps. Under 15 minutes is free.
import { rentalRates, rentalPrice } from './pricing.js';
import { wallMs, wallFromInstant } from './schedule.js';

const HOUR = 3600000;
const STEP = 15;
const round2 = (n) => Math.round(n * 100) / 100;

/** Booked return time of a rental (Puerto Rico wall clock), or null when the booking has none. */
export const dueWall = (b) => (b.dropoff_date && b.dropoff_time ? wallMs(b.dropoff_date, b.dropoff_time) : null);

/** Whole minutes after the booked return time. */
export const lateMinutes = (b, at = Date.now()) => {
  const due = dueWall(b);
  return due === null ? 0 : Math.max(0, Math.floor((wallFromInstant(at) - due) / 60000));
};

/**
 * Price of one late hour for one scooter: the rental price before discounts and tax, divided by the hours billed.
 * A rental of 24 hours or more uses the offering's hourly rate when it has one.
 */
export function lateRate(b, offering) {
  const due = dueWall(b);
  const ms = due === null ? 0 : due - wallMs(b.booking_date, b.booking_time);
  if (!(ms > 0)) return 0;
  const hours = Math.max(1, Math.ceil(Math.round((ms / HOUR) * 10) / 10));
  const r = offering ? rentalRates(offering) : null;
  if (ms >= 24 * HOUR && r && !r.packages.length && r.hourly.on && r.hourly.rate > 0) return r.hourly.rate;
  const own = Number(b.transfer_paid) > 0 ? 0 : (Number(b.base_subtotal || 0) + Number(b.discount_amount || 0) - Number(b.jump_seat_total || 0)) / (Number(b.quantity) || 1);
  const price = own > 0 ? own : (offering && rentalPrice(offering, ms)?.unit) || 0; // a guest moved in from another company paid elsewhere: today's price
  return round2(price / hours);
}

/** The charge for `minutes` late. quote = { rate, quantity, tax1, tax2 } with the taxes in percent. */
export function lateCharge(quote, minutes) {
  const steps = Math.floor(Number(minutes) / STEP);
  if (!(steps > 0) || !(quote?.rate > 0)) return null;
  const charge = round2((quote.rate / 4) * steps * quote.quantity);
  const tax1 = round2((charge * quote.tax1) / 100);
  const tax2 = round2((charge * quote.tax2) / 100);
  return { billed: steps * STEP, charge, tax1, tax2, total: round2(charge + tax1 + tax2) };
}

/** Late charge money still to collect in cash. */
export const lateOwed = (late) => (late ? Math.max(0, round2(Number(late.total) - Number(late.deposit || 0) - Number(late.card || 0) - Number(late.cash || 0))) : 0);
