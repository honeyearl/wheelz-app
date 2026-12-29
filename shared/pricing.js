// Pricing rules shared by the storefront and the server, so the price shown is always the price charged.
const HOUR = 3600000;
const round2 = (n) => Math.round(n * 100) / 100;
const usd = (n) => `$${Number.isInteger(n) ? n : Number(n).toFixed(2)}`;

/** Rental rates with their on/off switches. Older saved offerings have no switches: hourly and day rates are on. */
export const rentalRates = (o) => ({
  firstHour: { on: o.firstHourOn === true, rate: Number(o.firstHourRate || 0) },
  hourly: { on: o.hourlyOn !== false, rate: Number(o.hourlyRate || 0) },
  firstDay: { on: o.firstDayOn !== false, rate: Number(o.firstDayRate || 0) },
  extraDay: { on: o.additionalDayOn !== false, rate: Number(o.additionalDayRate || 0) },
  dayCap: o.dayCapOn === true,
  packages: o.packages || [] // [{ hours, price }], shortest first; they replace the hourly rates
});

/**
 * Price of ONE unit for a rental lasting `ms`. Returns null when the duration is invalid.
 *   under 24h → first hour (or hourly) + additional hours; 24h+ → day 1 + extra days.
 *   A switched-off rate falls back to the next one: no hourly rate = day price; no day rate = hourly;
 *   no extra-day rate = every day costs the 24-hour price.
 *   With packages, a rental under 24h costs the shortest package that covers it.
 */
export function rentalPrice(offering, ms) {
  if (!(ms > 0)) return null;
  const r = rentalRates(offering);
  const hours = Math.max(1, Math.ceil(Math.round((ms / HOUR) * 10) / 10));
  const extraDays = ms > 24 * HOUR ? Math.ceil((ms - 24 * HOUR) / (24 * HOUR)) : 0;

  const extraRate = r.extraDay.on ? r.extraDay.rate : r.firstDay.rate;
  const daily = {
    kind: 'daily',
    unit: round2(r.firstDay.rate + extraDays * extraRate),
    hourParts: [],
    text: extraDays ? `(${usd(r.firstDay.rate)} Day 1 + ${extraDays} × ${usd(extraRate)})` : `${usd(r.firstDay.rate)} (24h)`
  };
  if (r.packages.length) {
    const p = ms < 24 * HOUR && r.packages.find((x) => x.hours >= hours);
    return p ? { kind: 'package', unit: round2(p.price), hourParts: [], text: `${usd(p.price)} (${p.hours}h)` } : daily;
  }
  const hourParts = r.firstHour.on
    ? [{ n: 1, rate: r.firstHour.rate }, { n: hours - 1, rate: r.hourly.rate }].filter((p) => p.n > 0)
    : [{ n: hours, rate: r.hourly.rate }];
  const hourly = {
    kind: 'hourly',
    unit: round2(hourParts.reduce((s, p) => s + p.n * p.rate, 0)),
    hourParts,
    text: r.firstHour.on
      ? hours > 1 ? `(${usd(r.firstHour.rate)} first hour + ${hours - 1}h × ${usd(r.hourly.rate)})` : `${usd(r.firstHour.rate)} first hour`
      : `${hours}h × ${usd(r.hourly.rate)}/hr`
  };

  if (!r.firstDay.on) return hourly;
  const hourlyOffered = r.hourly.on || (r.firstHour.on && hours === 1);
  if (ms >= 24 * HOUR || !hourlyOffered) return daily;
  return r.dayCap && daily.unit < hourly.unit ? daily : hourly;
}

/** Lowest advertised price, for cards and lists. */
export function rentalHeadline(o) {
  const r = rentalRates(o);
  if (r.packages.length) return `${usd(r.packages[0].price)}/${r.packages[0].hours}h`;
  return r.hourly.on ? `${usd(r.hourly.rate)}/hr` : `${usd(r.firstDay.rate)}/24h`;
}

/** One-line rate summary for the storefront, built from the rates that are switched on. */
export function rentalSummary(o, lang = 'en') {
  const es = lang === 'es';
  const r = rentalRates(o);
  return [
    ...r.packages.map((p) => `${usd(p.price)} ${es ? 'por' : 'for'} ${p.hours}h`),
    !r.packages.length && r.firstHour.on && `${usd(r.firstHour.rate)} ${es ? 'primera hora' : 'first hour'}`,
    !r.packages.length && r.hourly.on && (r.firstHour.on ? `+${usd(r.hourly.rate)} ${es ? 'cada hora adicional' : 'each additional hour'}` : `${usd(r.hourly.rate)}/hr`),
    r.firstDay.on && `${usd(r.firstDay.rate)} ${es ? 'por 24 horas' : 'for 24 hours'}`,
    r.firstDay.on && r.extraDay.on && `+${usd(r.extraDay.rate)} ${es ? 'cada día adicional' : 'each additional day'}`
  ].filter(Boolean).join(' • ');
}

// ---------------------------------------------------------------------------
// Promo codes.  kind: 'percent' (value = %), 'amount' (value = $ off the booking),
//               'hourly' (value = $ off each billed rental hour)
// ---------------------------------------------------------------------------
export const describePromo = (p) =>
  p.kind === 'percent' ? `${Number(p.value)}% off` : p.kind === 'hourly' ? `${usd(Number(p.value))} off per rental hour` : `${usd(Number(p.value))} off`;

/** What a code takes off one experience: its own discount there when the code has one, else the code's main discount. null = no discount there. */
export function promoFor(promo, offeringId) {
  const rule = (promo.rules || []).find((r) => r.offeringId === offeringId);
  if (rule) return { kind: rule.kind, value: Number(rule.value) };
  if (promo.offeringIds?.length && !promo.offeringIds.includes(offeringId)) return null;
  return { kind: promo.kind, value: Number(promo.value) };
}

/** Returns { amount, kind } or { error }. The discount comes off the experience price, before taxes; fees and deposits are untouched. */
export function promoDiscount(promo, { offeringId, subtotal, quantity, rental }) {
  const d = promoFor(promo, offeringId);
  if (!d) return { error: 'This code does not apply to this experience.' };
  let amount;
  if (d.kind === 'percent') amount = (subtotal * d.value) / 100;
  else if (d.kind === 'amount') amount = d.value;
  else {
    if (rental?.kind !== 'hourly') return { error: 'This code only applies to rentals charged by the hour.' };
    amount = quantity * rental.hourParts.reduce((s, p) => s + p.n * Math.min(p.rate, d.value), 0);
  }
  return { amount: round2(Math.min(amount, subtotal)), kind: d.kind };
}

/** Deposits and fees are per scooter (or guest), so they grow with the quantity. */
export const feesFor = (offering, quantity) =>
  (offering.fees || [])
    .filter((f) => f.active && Number(f.amount) > 0)
    .map((f) => ({
      id: f.id, name: f.name?.trim() || (f.refundable ? 'Security Deposit' : 'Additional Fee'), amount: round2(f.amount * quantity),
      unitAmount: round2(Number(f.amount)), quantity, refundable: Boolean(f.refundable)
    }));
/** Jump seat add-on: a flat price per jump seat scooter, however long the ride. Part of the ride price (taxed like it). */
export const jumpSeatTotal = (offering, seats) => (offering?.jumpSeatOn && seats > 0 ? round2(Number(offering.jumpSeatPrice || 0) * seats) : 0);
export const feeLabel = (f) => (f.quantity > 1 ? `${f.name} × ${f.quantity}` : f.name);

/** Deposit money still held. Money already refunded another way (e.g. in Stripe) counts first, so it is never paid twice. */
export const depositHeld = ({ paid, deposit, refunded, closed }) => (paid && !closed ? Math.max(0, round2(deposit - refunded)) : 0);

/** Splits money given back into the deposit ("returned": it was never revenue) and the rest ("refunded"). */
export function moneyBack(b) {
  const total = Number(b.amountRefunded || 0);
  const deposit = round2(Math.min(total, b.depositSettledAt ? Number(b.depositReturned || 0) : Number(b.deposit || 0)));
  return { deposit, refunded: round2(total - deposit) };
}

/** Money given back when a paid booking is canceled, on top of earlier refunds. choice: full | minus_fees | none */
export function refundFor({ total, refunded, fees }, choice) {
  const left = round2(total - refunded);
  if (choice === 'full') return left;
  if (choice === 'minus_fees') return Math.max(0, round2(left - fees));
  return choice === 'none' ? 0 : null;
}
