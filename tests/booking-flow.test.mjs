// A new offering added in the back office is sold like every other one: nothing in the code names it.
// One dummy rental and one dummy session go through the whole path here, with stand-ins for the database, Stripe and email:
// published as a waitlist → refused at checkout → switched to on sale → booked (card and cash) → paid → waiver → manifest → report → canceled → archived.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { load, fake, day, request } from './helpers/setup.mjs';
import { SIGNATURE, ID_PHOTO } from './helpers/images.mjs';

const bookings = await load('api/bookings.js');
const catalog = await load('api/catalog.js');
const operator = await load('api/operator.js');
const waivers = await load('api/waivers.js');
const webhook = await load('api/webhooks/stripe.js');
const { DEFAULT_OFFERINGS } = await load('shared/catalog.js');

// What the "Add offering" form sends for each (prices and places are made up)
const RENTAL = {
  id: 'dummy-rental', type: 'duration_rental', titleEn: 'Dummy Kayak Rental', titleEs: 'Alquiler de Kayak de Prueba', hourlyRate: 20, firstDayRate: 90, additionalDayRate: 50, maxFleetCount: 3,
  meetingPoint: 'Dock A', operatorCode: 'kayaks', mode: 'book_only', fees: [{ id: 'fee-kayak-1', name: 'Security Deposit', amount: 40, refundable: true, active: true }]
};
const SESSION = { id: 'dummy-session', type: 'fixed_slot_activity', titleEn: 'Dummy Art Session', titleEs: 'Sesión de Arte de Prueba', durationEn: '60 mins', pricePerGuest: 30, maxCapacityPerSlot: 6, times: ['10:00 AM', '2:00 PM'], meetingPoint: 'Gallery' };

const ADMIN = 'user:admin@wheelz.test';
const KAYAKS = 'user:kai@kayaks.test';
const auth = (token) => (token ? { authorization: `Bearer ${token}` } : {});
const reply = async (res) => ({ status: res.status, ...(await res.json()) });
const act = async (action, body = {}, token = ADMIN) => reply(await operator.POST(request('/api/operator', { method: 'POST', body: { action, ...body }, headers: auth(token) })));
const portal = async (token = ADMIN) => reply(await operator.GET(request('/api/operator', { headers: auth(token) })));
const book = async (body) => reply(await bookings.POST(request('/api/bookings', { method: 'POST', body: { guestName: 'Ana Ruiz', guestEmail: 'ana@example.com', guestPhone: '787-555-0100', ...body } })));
const storefront = async () => (await (await catalog.GET(request('/api/catalog?live=1'))).json()).offerings;
const homepage = async () => (await (await catalog.GET(request('/api/catalog'))).json()).offerings;
/** Stripe tells the app the card was charged. */
const stripeSays = async (type, intentId, bookingId, signature = 'valid') => {
  if (type === 'payment_intent.succeeded' && signature === 'valid') Object.assign(fake.db.intents[intentId], { status: 'succeeded', amount_received: fake.db.intents[intentId].amount });
  return webhook.POST(request('/api/webhooks/stripe', { method: 'POST', headers: { 'stripe-signature': signature }, body: { type, data: { object: { id: intentId, metadata: { bookingId } } } } }));
};
const when = { session: { date: day(2), time: '10:00 AM' }, rental: { pickupDate: day(2), pickupTime: '10:00 AM', dropoffDate: day(2), dropoffTime: '12:00 PM' } };
const sessionOrder = (extra) => ({ offeringId: 'dummy-session', quantity: 2, ...when.session, ...extra });
const rentalOrder = (extra) => ({ offeringId: 'dummy-rental', quantity: 2, ...when.rental, ...extra });
const mailTo = (address) => fake.db.emails.filter((m) => [].concat(m.to).includes(address));

/** The back office adds both offerings with the given status; everything else is what an admin already has. */
async function addBoth(status) {
  const before = (await portal()).catalog.offerings;
  return act('publishCatalog', { offerings: [...before.filter((o) => !['dummy-rental', 'dummy-session'].includes(o.id)), { ...RENTAL, status }, { ...SESSION, status }] });
}
/** The status switch in the back office. */
async function setStatus(status, ids = ['dummy-rental', 'dummy-session']) {
  const before = (await portal()).catalog.offerings;
  return act('publishCatalog', { offerings: before.map((o) => (ids.includes(o.id) ? { ...o, status } : o)) });
}
const start = () => {
  fake.reset();
  fake.db.operators.push({ code: 'kayaks', name: 'Kayak Co', active: true });
  fake.db.team.push({ email: 'kai@kayaks.test', role: 'operator', operator_code: 'kayaks' });
};

test('the back office adds a rental and a session with no code change; on a waitlist they show on the homepage only', async () => {
  start();
  const saved = await addBoth('waitlist');
  assert.equal(saved.status, 200, saved.error);
  assert.equal(saved.catalog.offerings.length, DEFAULT_OFFERINGS.length + 2);
  const cards = (await homepage()).filter((o) => o.slug.startsWith('dummy'));
  assert.deepEqual(cards.map((o) => [o.slug, o.type, o.status]), [['dummy-art-session', 'session', 'waitlist'], ['dummy-kayak-rental', 'rental', 'waitlist']]);
  assert.deepEqual((await storefront()).map((o) => o.id), DEFAULT_OFFERINGS.map((o) => o.id)); // the booking page does not sell them yet
});

test('an offering that is not on sale cannot be paid for, whatever the browser sends', async () => {
  start();
  for (const status of ['waitlist', 'draft', 'archived']) {
    await addBoth(status);
    for (const order of [sessionOrder(), rentalOrder(), sessionOrder({ paymentMethod: 'cash' }), rentalOrder({ paymentMethod: 'cash' })]) {
      const r = await book(order);
      assert.deepEqual([r.status, r.error], [400, 'This experience is not open for booking right now'], `${status} ${order.offeringId}`);
    }
  }
  assert.equal(fake.db.bookings.length, 0);
  assert.equal(fake.db.created.length, 0); // Stripe was never asked for money
});

test('switching to on sale takes effect at once on the homepage feed and the booking page', async () => {
  start();
  await addBoth('waitlist');
  const saved = await setStatus('bookable');
  assert.equal(saved.status, 200, saved.error);
  assert.deepEqual((await homepage()).filter((o) => o.slug.startsWith('dummy')).map((o) => o.status), ['bookable', 'bookable']);
  const live = await storefront();
  assert.deepEqual(live.map((o) => o.id), [...DEFAULT_OFFERINGS.map((o) => o.id), 'dummy-rental', 'dummy-session']);
  assert.deepEqual([live.find((o) => o.id === 'dummy-session').pricePerGuest, live.find((o) => o.id === 'dummy-rental').hourlyRate], [30, 20]);
});

test('session, paid by card: the server sets the price, Stripe confirms, the guest gets one confirmation with the waiver link', async () => {
  start();
  await addBoth('bookable');
  const r = await book(sessionOrder({ pricePerGuest: 1, totalAmount: 1, baseSubtotal: 1 })); // a tampered price is ignored
  assert.equal(r.status, 200, r.error);
  assert.deepEqual([r.title, r.baseSubtotal, r.taxAmount, r.totalAmount, r.paymentMethod], ['Dummy Art Session', 60, 6.9, 66.9, 'card']); // 2 × $30 + 10.5% + 1%
  assert.ok(r.clientSecret);
  const [intent] = fake.db.created;
  assert.deepEqual([intent.amount, intent.currency, intent.metadata.offeringId, intent.metadata.bookingId], [6690, 'usd', 'dummy-session', r.bookingId]);
  const row = fake.db.bookings[0];
  assert.deepEqual(
    [row.offering_id, row.offering_type, row.payment_status, row.booking_date, row.booking_time, row.quantity, row.meeting_point, Number(row.total_amount)],
    ['dummy-session', 'fixed_slot_activity', 'pending_payment', when.session.date, '10:00 AM', 2, 'Gallery', 66.9]
  );
  assert.equal(fake.db.emails.length, 0); // nothing is sent before the money arrives

  assert.equal((await stripeSays('payment_intent.succeeded', row.payment_intent_id, r.bookingId, 'forged')).status, 400);
  assert.equal(fake.db.bookings[0].payment_status, 'pending_payment');
  assert.equal((await stripeSays('payment_intent.succeeded', row.payment_intent_id, r.bookingId)).status, 200);
  assert.equal(fake.db.bookings[0].payment_status, 'paid');
  assert.ok(fake.db.bookings[0].paid_at);
  const [mail] = mailTo('ana@example.com');
  assert.ok(mail.html.includes('Dummy Art Session'));
  assert.ok(mail.html.includes(`waiver=${r.bookingId}`));
  // No single other operator serves it, so the email is Wheelz's beside Descubre, each logo linked to its own page
  assert.equal(mail.subject, `Your Wheelz booking is confirmed (${r.bookingId})`);
  assert.match(mail.html, /href="https:\/\/book\.descubrecatano\.com\/wheelz"[^>]*><img src="cid:wheelz-logo"/);
  assert.match(mail.html, /href="https:\/\/descubrecatano\.com"[^>]*><img src="cid:descubre-logo"/);
  await stripeSays('payment_intent.succeeded', row.payment_intent_id, r.bookingId); // Stripe repeats itself
  assert.equal(mailTo('ana@example.com').length, 1);
});

test('rental, paid in cash at check-in: priced by its own rates and deposit, confirmed at once', async () => {
  start();
  await addBoth('bookable');
  const r = await book(rentalOrder({ paymentMethod: 'cash' }));
  assert.equal(r.status, 200, r.error);
  // 2 kayaks × 2 h × $20 = $80, + $8.40 + $0.80 tax, + 2 × $40 deposit
  assert.deepEqual([r.title, r.baseSubtotal, r.taxAmount, r.totalAmount, r.paymentMethod, r.clientSecret], ['Dummy Kayak Rental', 80, 9.2, 169.2, 'cash', null]);
  assert.deepEqual(r.fees.map((f) => [f.name, f.amount, f.refundable]), [['Security Deposit', 80, true]]);
  const row = fake.db.bookings[0];
  assert.deepEqual(
    [row.offering_type, row.payment_status, row.payment_method, row.dropoff_date, row.dropoff_time, row.meeting_point, row.operator_codes],
    ['duration_rental', 'cash_due', 'cash', when.rental.dropoffDate, '12:00 PM', 'Dock A', ['kayaks']]
  );
  assert.equal(fake.db.created.length, 0); // no Stripe for cash
  assert.equal(mailTo('ana@example.com').length, 1);
  // The guest's email carries the operator who serves the booking beside Descubre, each linked to its own page
  const mail = mailTo('ana@example.com')[0];
  assert.equal(mail.subject, `Your Kayak Co booking is confirmed (${r.bookingId})`);
  assert.match(mail.html, /href="https:\/\/book\.descubrecatano\.com\/kayaks"[^>]*><div[^>]*>Kayak Co<\/div><\/a>/);
  assert.match(mail.html, /href="https:\/\/descubrecatano\.com"[^>]*><img src="cid:descubre-logo"/);
  assert.ok(!mail.html.includes('cid:wheelz-logo') && !/Wheelz/.test(mail.html), 'no Wheelz name or logo on another operator\'s email');
  assert.deepEqual(mail.attachments.map((f) => f.contentId), ['descubre-logo', 'wheelz-qr']);

  const paid = await act('collectCash', { bookingId: r.bookingId });
  assert.deepEqual([paid.status, paid.booking.paymentStatus, paid.booking.cashCollectedBy], [200, 'paid', 'admin@wheelz.test']);
});

test('places are limited by what each offering has: session seats per time, rental units at the same hours', async () => {
  start();
  await addBoth('bookable');
  assert.equal((await book(sessionOrder({ quantity: 4, paymentMethod: 'cash' }))).status, 200);
  const full = await book(sessionOrder({ quantity: 3, paymentMethod: 'cash', guestEmail: 'b@example.com' }));
  assert.deepEqual([full.status, full.error], [409, 'That time slot is sold out']);
  assert.equal((await book(sessionOrder({ quantity: 3, time: '2:00 PM', paymentMethod: 'cash', guestEmail: 'b@example.com' }))).status, 200); // another time is free
  assert.equal((await book(sessionOrder({ quantity: 7, time: '2:00 PM', date: day(3), paymentMethod: 'cash' }))).error, 'Too many guests for one slot');
  assert.equal((await book(sessionOrder({ time: '11:00 AM', paymentMethod: 'cash' }))).error, 'Invalid time'); // not one of its times

  assert.equal((await book(rentalOrder({ paymentMethod: 'cash' }))).status, 200);
  const none = await book(rentalOrder({ paymentMethod: 'cash', guestEmail: 'b@example.com' }));
  assert.deepEqual([none.status, none.error], [409, 'Not enough scooters available for those dates']); // the app's wording today, see CIRCLE_BACK.md
  assert.equal((await book(rentalOrder({ quantity: 1, paymentMethod: 'cash', guestEmail: 'b@example.com' }))).status, 200); // 3 units: 2 + 1
  assert.equal((await book(rentalOrder({ pickupTime: '1:00 PM', dropoffTime: '3:00 PM', paymentMethod: 'cash', guestEmail: 'c@example.com' }))).status, 200); // later, after they are back
});

test('each booking opens the rider agreement for its kind, and a signed one is kept', async () => {
  start();
  await addBoth('bookable');
  const session = await book(sessionOrder({ paymentMethod: 'cash' }));
  const rental = await book(rentalOrder({ paymentMethod: 'cash', guestEmail: 'b@example.com' }));
  const open = async (b, token = b.waiverToken) => reply(await waivers.GET(request(`/api/waivers?booking=${b.bookingId}&t=${token}`)));
  const s = await open(session);
  const k = await open(rental);
  assert.deepEqual([s.status, s.booking.title, s.booking.activity, s.booking.quantity], [200, 'Dummy Art Session', 'type_guided', 2]);
  assert.deepEqual([k.status, k.booking.title, k.booking.activity, k.booking.meetingPoint], [200, 'Dummy Kayak Rental', 'type_rental', 'Dock A']);
  assert.equal((await open(session, 'wrong-token')).status, 404);

  const signed = await reply(await waivers.POST(request('/api/waivers', {
    method: 'POST',
    body: { bookingId: rental.bookingId, token: rental.waiverToken, legalName: 'Ana Ruiz', dob: '1990-05-01', emergencyContact: 'Luis Ruiz', emergencyPhone: '787-555-0101', agreed: true, signature: SIGNATURE, idPhoto: ID_PHOTO, lang: 'en' }
  })));
  assert.equal(signed.status, 200, signed.error);
  assert.deepEqual([signed.booking.signedCount, signed.booking.signers], [1, ['Ana Ruiz']]);
  const record = fake.db.booking_waivers[0];
  assert.deepEqual([record.booking_id, record.kind, record.signer_name], [rental.bookingId, 'rider', 'Ana Ruiz']);
  assert.ok(record.pdf_path && fake.db.files.has(`waivers/${record.pdf_path}`)); // the filled form was made
});

test('the manifest lists both bookings with their signed forms; a partner operator sees only its own', async () => {
  start();
  await addBoth('bookable');
  const session = await book(sessionOrder({ paymentMethod: 'cash' }));
  const rental = await book(rentalOrder({ paymentMethod: 'cash', guestEmail: 'b@example.com' }));
  await waivers.POST(request('/api/waivers', {
    method: 'POST',
    body: { bookingId: session.bookingId, token: session.waiverToken, legalName: 'Ana Ruiz', dob: '1990-05-01', emergencyContact: 'Luis Ruiz', emergencyPhone: '787-555-0101', agreed: true, signature: SIGNATURE, idPhoto: ID_PHOTO, lang: 'es' }
  }));

  const all = await portal();
  assert.equal(all.status, 200);
  const line = (id) => all.bookings.find((b) => b.id === id);
  assert.deepEqual(
    [line(session.bookingId).offeringId, line(session.bookingId).offeringType, line(session.bookingId).title, line(session.bookingId).date, line(session.bookingId).time, line(session.bookingId).quantity, line(session.bookingId).paymentStatus],
    ['dummy-session', 'fixed_slot_activity', 'Dummy Art Session', when.session.date, '10:00 AM', 2, 'cash_due']
  );
  assert.deepEqual(line(session.bookingId).waivers.map((w) => [w.signerName, w.lang]), [['Ana Ruiz', 'es']]);
  assert.deepEqual([line(rental.bookingId).offeringType, line(rental.bookingId).dropoffTime, line(rental.bookingId).deposit, line(rental.bookingId).operatorCodes], ['duration_rental', '12:00 PM', 80, ['kayaks']]);

  const theirs = await portal(KAYAKS);
  assert.deepEqual([theirs.status, theirs.role, theirs.operatorCode], [200, 'operator', 'kayaks']);
  assert.deepEqual(theirs.bookings.map((b) => b.id), [rental.bookingId]);
  assert.deepEqual(theirs.catalog.offerings.map((o) => o.id), ['dummy-rental']);
});

test('the report counts the money of both', async () => {
  start();
  await addBoth('bookable');
  const session = await book(sessionOrder());
  await stripeSays('payment_intent.succeeded', fake.db.bookings[0].payment_intent_id, session.bookingId);
  const rental = await book(rentalOrder({ paymentMethod: 'cash', guestEmail: 'b@example.com' }));
  await act('collectCash', { bookingId: rental.bookingId });

  const report = await act('report', { from: day(0), to: day(0) });
  assert.equal(report.status, 200, report.error);
  const row = (id) => report.rows.find((x) => x.id === id);
  assert.deepEqual([row(session.bookingId).experience, row(session.bookingId).method, row(session.bookingId).total, row(session.bookingId).guests, row(session.bookingId).operator], ['Dummy Art Session', 'card', 66.9, 2, 'Descubre']);
  assert.deepEqual([row(rental.bookingId).experience, row(rental.bookingId).method, row(rental.bookingId).total, row(rental.bookingId).operator], ['Dummy Kayak Rental', 'cash', 169.2, 'kayaks']);
  assert.equal(report.days.length, 1);
  assert.deepEqual([report.days[0].bookings, report.days[0].guests, report.days[0].received], [2, 4, 236.1]);

  const theirs = await act('report', { from: day(0), to: day(0) }, KAYAKS);
  assert.deepEqual(theirs.rows.map((x) => x.id), [rental.bookingId]);
});

test('a paid session is canceled with a full refund to the card; an unpaid cash rental is canceled and frees its units', async () => {
  start();
  await addBoth('bookable');
  const session = await book(sessionOrder());
  const intentId = fake.db.bookings[0].payment_intent_id;
  await stripeSays('payment_intent.succeeded', intentId, session.bookingId);
  const canceled = await act('cancelPaidBooking', { bookingId: session.bookingId, refund: 'full', expectedRefund: 66.9, reason: 'Rain' });
  assert.equal(canceled.status, 200, canceled.error);
  assert.deepEqual([canceled.canceled.paymentStatus, canceled.canceled.amountRefunded], ['refunded', 66.9]);
  assert.deepEqual(fake.db.refunds.map((x) => [x.payment_intent, x.amount]), [[intentId, 6690]]);
  assert.equal((await act('cancelPaidBooking', { bookingId: session.bookingId, refund: 'full', expectedRefund: 66.9 })).status, 409); // not twice

  for (let i = 0; i < 2; i += 1) {
    const r = i === 0 ? await book(rentalOrder({ quantity: 3, paymentMethod: 'cash' })) : await book(rentalOrder({ quantity: 3, paymentMethod: 'cash', guestEmail: 'b@example.com' }));
    assert.equal(r.status, 200, `rental ${i + 1}: ${r.error}`); // the second one fits only because the first was canceled
    if (i === 0) assert.equal((await act('cancelCashBooking', { bookingId: r.bookingId })).canceled.paymentStatus, 'canceled');
  }
  assert.equal(fake.db.refunds.length, 1); // cash was never charged, so nothing more went back
});

test('an operator moves a guest in from its own system: only a ride on sale that it runs, and only the balance is due', async () => {
  start();
  await addBoth('waitlist');
  const order = rentalOrder({ quantity: 1, paid: 44.6, ref: 'BQ-1001', guestName: 'Ana Ruiz', guestEmail: 'ana@example.com', guestPhone: '787-555-0100' });
  const early = await act('transferIn', order, KAYAKS);
  assert.deepEqual([early.status, early.error], [400, 'Choose a ride.']); // not on sale yet
  await setStatus('bookable');
  assert.equal((await portal(KAYAKS)).rides.some((o) => o.id === 'dummy-rental'), true);

  const moved = await act('transferIn', order, KAYAKS);
  assert.equal(moved.status, 200, moved.error);
  assert.equal(moved.due, 40); // $20 × 2 h + tax = $44.60 was paid there; the $40 deposit is collected here
  const row = fake.db.bookings[0];
  assert.deepEqual([row.offering_id, row.transfer_from, row.transfer_ref, Number(row.transfer_paid), row.payment_status, row.operator_codes], ['dummy-rental', 'kayaks', 'BQ-1001', 44.6, 'cash_due', ['kayaks']]);
  assert.equal((await act('transferIn', order, KAYAKS)).status, 409); // the same order number is not booked twice
  assert.equal((await act('transferIn', order)).status, 403); // transfers are for operators
});

test('a photo added in the back office gets a public link, saved with the offering and shown on the homepage feed', async () => {
  start();
  await addBoth('waitlist');
  const up = await act('uploadOfferingImage', { image: ID_PHOTO });
  assert.equal(up.status, 200, up.error);
  assert.match(up.url, /^https:\/\/files\.test\/storage\/v1\/object\/public\/offerings\/[\w-]+\.jpg$/);
  assert.equal(fake.db.files.size, 1);
  const before = (await portal()).catalog.offerings;
  const saved = await act('publishCatalog', { offerings: before.map((o) => (o.id === 'dummy-session' ? { ...o, heroImage: up.url, gallery: [up.url, 'javascript:alert(1)', 'http://plain.test/a.jpg'] } : o)) });
  assert.equal(saved.status, 200, saved.error);
  const card = (await homepage()).find((o) => o.slug === 'dummy-art-session');
  assert.equal(card.heroImage, up.url);
  assert.deepEqual(card.gallery, [up.url]); // only https links are kept
  // Not a picture, a file that is not what it says, too big, or sent by staff: refused and nothing is stored
  const big = `data:image/jpeg;base64,${Buffer.concat([Buffer.from([0xff, 0xd8, 0xff]), Buffer.alloc(3_100_000)]).toString('base64')}`;
  for (const image of ['data:image/svg+xml;base64,PHN2Zy8+', 'data:text/html;base64,PGI+', SIGNATURE.replace('image/png', 'image/jpeg'), big, '']) {
    assert.equal((await act('uploadOfferingImage', { image })).status, 400);
  }
  fake.db.team.push({ email: 'sam@wheelz.test', role: 'staff', operator_code: null });
  assert.equal((await act('uploadOfferingImage', { image: ID_PHOTO }, 'user:sam@wheelz.test')).status, 403);
  assert.equal(fake.db.files.size, 1);
});

test('archived: off the homepage and the booking page, no new bookings, earlier ones stay on the manifest', async () => {
  start();
  await addBoth('bookable');
  const kept = await book(sessionOrder({ paymentMethod: 'cash' }));
  const saved = await setStatus('archived');
  assert.equal(saved.status, 200, saved.error);
  assert.equal((await homepage()).some((o) => o.slug.startsWith('dummy')), false);
  assert.deepEqual((await storefront()).map((o) => o.id), DEFAULT_OFFERINGS.map((o) => o.id));
  assert.equal((await book(sessionOrder({ paymentMethod: 'cash', guestEmail: 'b@example.com' }))).error, 'This experience is not open for booking right now');
  const after = await portal();
  assert.deepEqual(after.bookings.map((b) => b.id), [kept.bookingId]);
  assert.deepEqual(after.catalog.offerings.filter((o) => o.id.startsWith('dummy')).map((o) => o.status), ['archived', 'archived']); // still there for the back office
});

test('the scooter rental and tours cost what they did before', async () => {
  start();
  await addBoth('bookable');
  const scooter = await book({ offeringId: 'rental-scooter', quantity: 1, ...when.rental, paymentMethod: 'cash' });
  assert.equal(scooter.status, 200, scooter.error);
  // 2 h × $25 = $50, + $5.25 + $0.50 tax, + $100 deposit + $19 damage waiver
  assert.deepEqual([scooter.baseSubtotal, scooter.taxAmount, scooter.totalAmount, scooter.meetingPoint], [50, 5.75, 174.75, '1939 Las Nereidas Ave, Cataño, PR 00962']);
  assert.deepEqual(scooter.fees.map((f) => [f.name, f.amount, f.refundable]), [['Security Deposit', 100, true], ['Damage Waiver', 19, false]]);
  const tour = await book({ offeringId: 'tour-catano', quantity: 2, date: day(2), time: '10:00 AM', paymentMethod: 'cash', guestEmail: 'b@example.com' });
  assert.deepEqual([tour.status, tour.baseSubtotal, tour.totalAmount], [200, 178, 198.47]);
  const combo = await book({ offeringId: 'tour-joint', quantity: 1, leg1Date: day(3), leg1Time: '10:00 AM', leg2Date: day(3), leg2Time: '2:00 PM', paymentMethod: 'cash', guestEmail: 'c@example.com' });
  assert.deepEqual([combo.status, combo.baseSubtotal, combo.totalAmount], [200, 133.5, 148.86]); // $133.50 + $14.02 + $1.34
});

// Every portal call checks who is asking, on the server, before it does anything
test('an admin gives an operator a tagline in two languages; its page gets it, and saving something else leaves it alone', async () => {
  start();
  const saved = await act('saveOperator', { operator: { code: 'kayaks', name: 'Kayak Co', active: true, tagline: '  Paddle the   bay at sunrise.  ', taglineEs: 'Rema la bahía al amanecer.' } });
  assert.equal(saved.status, 200, JSON.stringify(saved));
  assert.deepEqual([saved.operators[0].tagline, saved.operators[0].taglineEs], ['Paddle the bay at sunrise.', 'Rema la bahía al amanecer.']);
  const seen = async () => (await (await catalog.GET(request('/api/catalog?live=1'))).json()).operators.find((o) => o.code === 'kayaks');
  assert.deepEqual([(await seen()).tagline, (await seen()).taglineEs], ['Paddle the bay at sunrise.', 'Rema la bahía al amanecer.']);

  // Pausing, a new share, a logo: none of them sends a tagline, so it stays
  assert.equal((await act('saveOperator', { operator: { code: 'kayaks', name: 'Kayak Co', active: true, share: 70, feesSplit: false } })).status, 200);
  assert.equal((await seen()).tagline, 'Paddle the bay at sunrise.');

  // Too long is cut at 120; empty clears both
  const long = await act('saveOperator', { operator: { code: 'kayaks', name: 'Kayak Co', active: true, tagline: 'x'.repeat(300), taglineEs: '' } });
  assert.deepEqual([long.operators[0].tagline.length, long.operators[0].taglineEs], [120, '']);
  const cleared = await act('saveOperator', { operator: { code: 'kayaks', name: 'Kayak Co', active: true, tagline: '', taglineEs: '' } });
  assert.deepEqual([cleared.operators[0].tagline, cleared.operators[0].taglineEs], ['', '']);
  assert.deepEqual([fake.db.operators[0].tagline, fake.db.operators[0].tagline_es], [null, null]);

  // Only admins
  assert.equal((await act('saveOperator', { operator: { code: 'kayaks', name: 'Kayak Co', tagline: 'Mine' } }, 'user:kai@kayaks.test')).status, 403);
});

test('the operator portal answers nobody without a valid sign-in', async () => {
  start();
  await addBoth('bookable');
  const before = JSON.stringify(fake.db);
  const sources = ['api/operator.js', ...readdirSync(new URL('../server/', import.meta.url)).map((f) => `server/${f}`)].map((f) => readFileSync(new URL(`../${f}`, import.meta.url), 'utf8')).join('\n');
  const actions = [...new Set([...sources.matchAll(/^\s+(?:async )?([A-Za-z]+)(?:\(user\b|: \(user\b)/gm)].map((m) => m[1]))];
  for (const must of ['publishCatalog', 'cancelPaidBooking', 'collectCash', 'report', 'transferIn', 'saveMember', 'saveCode', 'recordPayout', 'syncPayments', 'settleDeposit']) assert.ok(actions.includes(must), `${must} is checked`);
  for (const token of [null, 'not-a-sign-in', 'user:stranger@example.com']) {
    assert.equal((await portal(token)).status, 403);
    for (const action of [...actions, 'noSuchAction']) {
      const r = await act(action, { offerings: [{ ...SESSION, pricePerGuest: 1 }], bookingId: 'WLZ-X', from: day(0), to: day(0) }, token);
      assert.deepEqual([r.status, r.error], [403, 'Not authorized'], `${action} with ${token}`);
    }
  }
  assert.equal(JSON.stringify(fake.db), before); // and nothing changed
});
