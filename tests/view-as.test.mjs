// "Act as": an admin opens the back office as someone on the team, with what that person can see and do.
// Whatever is recorded as done names the admin with the person.
import test from 'node:test';
import assert from 'node:assert/strict';
import { load, fake, day, request } from './helpers/setup.mjs';

const operator = await load('api/operator.js');
const ADMIN = 'user:admin@wheelz.test';
const reply = async (res) => ({ status: res.status, ...(await res.json()) });
const headers = (token, viewAs) => ({ authorization: `Bearer ${token}`, ...(viewAs ? { 'x-view-as': viewAs } : {}) });
const portal = async (token, viewAs) => reply(await operator.GET(request('/api/operator', { headers: headers(token, viewAs) })));
const act = async (action, body, token, viewAs) => reply(await operator.POST(request('/api/operator', { method: 'POST', body: { action, ...body }, headers: headers(token, viewAs) })));

const booking = (id, codes) => ({
  id, title: 'Scooter Rental', quantity: 1, guest_name: `Guest ${id}`, guest_email: `${id}@test.com`, payment_method: 'cash', payment_status: 'cash_due', base_subtotal: 50, total_amount: 50,
  amount_refunded: 0, booking_date: day(1), operator_codes: codes, created_at: new Date().toISOString()
});
const start = () => {
  fake.reset();
  fake.db.operators.push({ code: 'kayaks', name: 'Kayak Co', active: true, page: 'kayaks' }, { code: 'bikes', name: 'Bike Co', active: true });
  fake.db.team.push(
    { email: 'kai@kayaks.test', role: 'operator', operator_code: 'kayaks' },
    { email: 'dock@kayaks.test', role: 'staff', operator_code: 'kayaks' },
    { email: 'crew@wheelz.test', role: 'staff', operator_code: null }
  );
  fake.db.bookings.push(booking('B1', ['kayaks']), booking('B2', ['bikes']), booking('B3', []));
};

test('an admin sees the back office as an operator does: that company only, marked as viewed', async () => {
  start();
  const own = await portal(ADMIN);
  assert.equal(own.role, 'admin');
  assert.equal(own.viewedBy, null);
  assert.deepEqual(own.bookings.map((b) => b.id).sort(), ['B1', 'B2', 'B3']);

  const seen = await portal(ADMIN, 'kai@kayaks.test');
  const theirs = await portal('user:kai@kayaks.test');
  assert.equal(seen.status, 200);
  assert.deepEqual([seen.operator, seen.role, seen.operatorCode, seen.operatorName], ['kai@kayaks.test', 'operator', 'kayaks', 'Kayak Co']);
  assert.equal(seen.viewedBy, 'admin@wheelz.test');
  assert.deepEqual(seen.bookings.map((b) => b.id), ['B1']);
  assert.deepEqual({ ...seen, viewedBy: null }, theirs, 'the same answer that person gets');
});

test('staff are seen as staff; an email in capitals or with spaces still matches', async () => {
  start();
  const seen = await portal(ADMIN, '  Dock@Kayaks.test ');
  assert.deepEqual([seen.operator, seen.role, seen.operatorCode], ['dock@kayaks.test', 'staff', 'kayaks']);
  assert.equal(seen.team, null, 'staff have no Team list');
  const crew = await portal(ADMIN, 'crew@wheelz.test');
  assert.deepEqual([crew.role, crew.operatorCode], ['staff', null]);
});

test('only admins may act as someone else; an unknown person is refused', async () => {
  start();
  assert.equal((await portal('user:kai@kayaks.test', 'admin@wheelz.test')).status, 403, 'an operator cannot look as the admin');
  assert.equal((await portal('user:kai@kayaks.test', 'dock@kayaks.test')).status, 403, 'nor as their own staff');
  assert.equal((await portal('user:crew@wheelz.test', 'kai@kayaks.test')).status, 403);
  assert.equal((await portal(ADMIN, 'nobody@nowhere.test')).status, 403);
  assert.equal((await portal('user:stranger@nowhere.test', 'kai@kayaks.test')).status, 403);
  assert.equal((await portal(ADMIN, 'admin@wheelz.test')).role, 'admin', 'naming yourself changes nothing');
});

test('acting as someone: what they may do goes through, recorded under the admin with that person', async () => {
  start();
  const done = await act('collectCash', { bookingId: 'B1' }, ADMIN, 'kai@kayaks.test');
  assert.equal(done.status, 200);
  const b1 = fake.db.bookings.find((b) => b.id === 'B1');
  assert.equal(b1.payment_status, 'paid');
  assert.equal(b1.cash_collected_by, 'admin@wheelz.test as kai@kayaks.test', 'the record names the admin, with the person');
  assert.equal(done.booking.cashCollectedBy, 'admin@wheelz.test as kai@kayaks.test');

  const report = await act('report', { from: day(-30), to: day(30) }, ADMIN, 'kai@kayaks.test');
  assert.equal(report.status, 200);
  assert.ok(report.rows.every((r) => r.id === 'B1'), 'the report is that company\'s');

  // Without the header the admin acts as themselves
  assert.equal((await act('collectCash', { bookingId: 'B3' }, ADMIN)).status, 200);
  assert.equal(fake.db.bookings.find((b) => b.id === 'B3').cash_collected_by, 'admin@wheelz.test');
});

test('acting as someone gives their reach, never the admin\'s', async () => {
  start();
  const other = await act('collectCash', { bookingId: 'B2' }, ADMIN, 'kai@kayaks.test');
  assert.notEqual(other.status, 200, 'another company\'s booking stays out of reach');
  assert.equal(fake.db.bookings.find((b) => b.id === 'B2').payment_status, 'cash_due');
  assert.equal((await act('saveOperator', { operator: { code: 'kayaks', name: 'Kayak Co', share: 100 } }, ADMIN, 'kai@kayaks.test')).status, 403, 'admin-only actions are refused');
  assert.equal((await act('saveMember', { member: { email: 'new@kayaks.test', role: 'staff' } }, ADMIN, 'dock@kayaks.test')).status, 403, 'staff cannot manage the team');
  assert.equal(fake.db.team.length, 3, 'nobody was added');
  assert.equal((await act('collectCash', { bookingId: 'B1' }, 'user:kai@kayaks.test', 'admin@wheelz.test')).status, 403, 'an operator cannot act as the admin');
  assert.equal(fake.db.bookings.find((b) => b.id === 'B1').payment_status, 'cash_due');
});

test('a request filed while acting as someone stays theirs, with the admin named in its note', async () => {
  start();
  fake.db.bookings.find((b) => b.id === 'B1').payment_status = 'paid';
  const asked = await act('requestCancel', { bookingId: 'B1', note: 'Guest is ill' }, ADMIN, 'dock@kayaks.test');
  const b1 = fake.db.bookings.find((b) => b.id === 'B1');
  assert.equal(asked.status, 200, JSON.stringify(asked));
  assert.equal(b1.cancel_requested_by, 'dock@kayaks.test');
  assert.equal(b1.cancel_request_note, 'Guest is ill [admin@wheelz.test as dock@kayaks.test]');
});
