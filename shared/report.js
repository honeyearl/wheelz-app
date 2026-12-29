// Revenue report math, by money date: each booking is a few dated money events (paid, refunded, deposit settled),
// and a period counts the events that fall inside it. Dates are Puerto Rico days (UTC-4 all year).
const r2 = (n) => Math.round(n * 100) / 100;
const N = (v) => Number(v || 0);
const PR_OFFSET = 4 * 3600000;

/** Puerto Rico day of a timestamp, '' when empty. */
export const prDay = (ts) => (ts ? new Date(new Date(ts).getTime() - PR_OFFSET).toISOString().slice(0, 10) : '');
/** First and last instant of a Puerto Rico day, as UTC timestamps. */
export const dayStart = (day) => new Date(Date.parse(`${day}T00:00:00Z`) + PR_OFFSET).toISOString();
export const dayEnd = (day) => new Date(Date.parse(`${day}T00:00:00Z`) + PR_OFFSET + 86400000 - 1).toISOString();

/** Last day of the ride (rentals and two-leg tours end later than they start). */
export const rideEnd = (b) => b.dropoff_date || b.leg2_date || b.booking_date;

/**
 * A late return charge, by how it was collected: kept from the deposit, charged to the saved card, paid in cash.
 * Each part is split into the charge and its IVU. The deposit part counts once the deposit is settled.
 */
function lateParts(b, depositKept) {
  const l = b.late_at && b.late ? b.late : null;
  const total = N(l?.total);
  if (!(total > 0)) return null;
  let done = 0;
  let t1 = 0;
  let t2 = 0;
  const part = (amount) => {
    const gross = r2(Math.max(0, Math.min(N(amount), total - done)));
    done = r2(done + gross);
    const upTo1 = r2((N(l.tax1) * done) / total);
    const upTo2 = r2((N(l.tax2) * done) / total);
    const p = { gross, tax1: r2(upTo1 - t1), tax2: r2(upTo2 - t2) };
    p.charge = r2(gross - p.tax1 - p.tax2);
    t1 = upTo1;
    t2 = upTo2;
    return p;
  };
  let deposit = part(l.deposit);
  if (depositKept < deposit.gross - 0.005) {
    // Less was kept than the charge asked of the deposit
    const ratio = deposit.gross > 0 ? Math.max(0, depositKept) / deposit.gross : 0;
    const tax1 = r2(deposit.tax1 * ratio);
    const tax2 = r2(deposit.tax2 * ratio);
    deposit = { gross: r2(Math.max(0, depositKept)), tax1, tax2, charge: r2(Math.max(0, depositKept) - tax1 - tax2) };
  }
  const day = prDay(b.late_at);
  return { deposit, card: part(l.card), cash: part(l.cash), day, cashDay: prDay(l.cashAt) || day };
}

/**
 * Everything that happened to a booking's money, whatever the period.
 * Money given back counts first toward the deposit, then toward ride price + IVU, then toward fees.
 * A deposit held on the card was never charged: only the part that was kept ever reaches the bank.
 * The same goes for a ride canceled while its hold was open: what was released was never received, so it is not a refund.
 */
export function ledger(b) {
  const total = N(b.total_amount);
  const deposit = N(b.refundable_fees_total);
  const fees = N(b.non_refundable_fees_total);
  const sales = N(b.base_subtotal);
  const tax1 = N(b.tax1_amount);
  const tax2 = N(b.tax2_amount);
  const back = N(b.amount_refunded);
  const settled = Boolean(b.deposit_returned_at);
  const closed = b.payment_status === 'canceled' || b.payment_status === 'refunded';
  const card = b.payment_method !== 'cash';
  const taken = b.card_received == null ? null : N(b.card_received); // what Stripe really took, once known
  const held = card && deposit > 0 && (b.hold_open === true || (taken !== null && taken < total - 0.005));

  // Ride money (everything but the deposit) split into its parts: price + IVU first, then fees
  const taxed = sales + tax1 + tax2;
  const parts = (amount) => {
    const toTaxed = Math.min(amount, taxed);
    const ratio = taxed > 0 ? toTaxed / taxed : 0;
    const t1 = r2(tax1 * ratio);
    const t2 = r2(tax2 * ratio);
    return { sales: r2(toTaxed - t1 - t2), tax1: t1, tax2: t2, fees: r2(Math.min(fees, Math.max(0, amount - toTaxed))) };
  };
  const sum = (x) => r2(x.sales + x.tax1 + x.tax2 + x.fees);
  const less = (x, y) => ({ sales: r2(x.sales - y.sales), tax1: r2(x.tax1 - y.tax1), tax2: r2(x.tax2 - y.tax2), fees: r2(x.fees - y.fees) });

  const depositBack = r2(Math.min(deposit, settled ? N(b.deposit_returned) : back));
  const givenBack = parts(r2(Math.max(0, back - depositBack)));
  const neverTaken = held && taken !== null ? Math.min(sum(givenBack), Math.max(0, r2(total - taken - depositBack))) : 0;
  const released = neverTaken >= sum(givenBack) - 0.005 ? givenBack : parts(neverTaken);
  const paid = less({ sales, tax1, tax2, fees }, released);
  const refunded = less(givenBack, released);

  const paidDay = prDay(b.paid_at);
  const backDay = prDay(b.refunded_at) || paidDay; // refunds made before refund dates were kept fall on the payment day
  const depositKept = settled || closed ? r2(deposit - depositBack) : 0;
  return {
    total, deposit, card, held, settled, closed, depositBack, paid, refunded,
    received: r2(sum(paid) + (held ? 0 : deposit)),
    refund: sum(refunded),
    depositKept,
    late: lateParts(b, depositKept),
    depositOpen: settled || closed ? 0 : r2(deposit - depositBack),
    paidDay, backDay,
    depositDay: settled ? prDay(b.deposit_returned_at) : backDay
  };
}

/**
 * Revenue (ride price + fees, no IVU, no deposit) received by `asOf` for a ride that ends after it.
 * A canceled booking stops being unearned the day it is canceled: what was kept is earned.
 */
export function unearnedOn(b, asOf, L = ledger(b)) {
  if (!L.paidDay || L.paidDay > asOf || rideEnd(b) <= asOf) return 0;
  if (L.closed && L.backDay <= asOf) return 0;
  const back = L.refund > 0 && L.backDay <= asOf ? L.refunded.sales + L.refunded.fees : 0;
  return r2(L.paid.sales + L.paid.fees - back);
}

/** One booking's money inside [from, to]; null when nothing happened to it in the period. */
export function periodAmounts(b, { from, to, asOf }) {
  const L = ledger(b);
  const within = (day) => Boolean(day) && day >= from && day <= to;
  const inPaid = within(L.paidDay);
  const inBack = L.refund > 0 && within(L.backDay);
  const inDeposit = (L.depositBack > 0 || L.depositKept > 0) && within(L.depositDay);
  // Late charge money that moved in the period: the deposit part on the day the deposit was settled, card and cash on the day paid
  const late = L.late ? [inDeposit && L.late.deposit, within(L.late.day) && L.late.card, within(L.late.cashDay) && L.late.cash].map((p) => (p && p.gross > 0 ? p : null)) : [null, null, null];
  const lateOf = (k) => r2(late.reduce((s, p) => s + (p ? p[k] : 0), 0));
  if (!inPaid && !inBack && !inDeposit && !late.some(Boolean)) return null;

  const paid = (n) => (inPaid ? n : 0);
  const back = (n) => (inBack ? n : 0);
  const sales = r2(paid(L.paid.sales) - back(L.refunded.sales));
  const stateIvu = r2(paid(L.paid.tax1) - back(L.refunded.tax1) + lateOf('tax1'));
  const municipalIvu = r2(paid(L.paid.tax2) - back(L.refunded.tax2) + lateOf('tax2'));
  const fees = r2(paid(L.paid.fees) - back(L.refunded.fees));
  const depositKept = inDeposit ? L.depositKept : 0;
  const lateCharge = lateOf('charge'); // before IVU
  const lateCard = late[1]?.gross || 0;
  const lateCash = late[2]?.gross || 0;
  const damage = r2(depositKept - (late[0]?.gross || 0)); // deposit kept for anything but the late charge
  const ahead = rideEnd(b) > asOf && !(L.closed && L.backDay <= asOf); // the ride is still to come at the end of the period
  return {
    inPaid,
    counted: inPaid && b.payment_status === 'paid',
    received: r2(paid(L.received) + lateCard + lateCash),
    depositCharged: paid(L.held ? 0 : L.deposit),
    refunded: back(L.refund),
    depositKept,
    sales, stateIvu, municipalIvu, fees,
    lateCharge, lateCard, lateCash,
    netReceipts: r2(sales + stateIvu + municipalIvu + fees + damage + lateCharge),
    netRevenue: r2(sales + fees + damage + lateCharge),
    unearned: ahead ? r2(sales + fees) : 0,
    depositReturned: inDeposit && !L.held ? L.depositBack : 0,
    depositReleased: inDeposit && L.held ? L.depositBack : 0,
    depositStillHeld: paid(L.held ? 0 : L.depositOpen),
    depositOnHold: paid(L.held ? L.depositOpen : 0)
  };
}

/** The Puerto Rico days on which a booking's money moved: paid, refunded, deposit settled, late charge paid. */
export function eventDays(b) {
  const L = ledger(b);
  const late = [L.late?.card.gross > 0 ? L.late.day : '', L.late?.cash.gross > 0 ? L.late.cashDay : ''];
  return [...new Set([L.paidDay, L.refund > 0 ? L.backDay : '', L.depositBack > 0 || L.depositKept > 0 ? L.depositDay : '', ...late].filter(Boolean))];
}
