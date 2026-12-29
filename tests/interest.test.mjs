// POST /api/interest: the waitlist form the homepage shows for an offering that is not on sale yet.
import test from 'node:test';
import assert from 'node:assert/strict';
import { load, fake, request } from './helpers/setup.mjs';

const { POST, OPTIONS } = await load('api/interest.js');
const { DEFAULT_OFFERINGS, sanitizeOfferings } = await load('shared/catalog.js');

const session = { id: 'dummy-session', type: 'fixed_slot_activity', titleEn: 'Dummy Art Session', pricePerGuest: 30, maxCapacityPerSlot: 6, times: ['10:00 AM'] };
const seed = () => {
  fake.reset();
  fake.db.catalog.push({
    id: 'live',
    offerings: sanitizeOfferings([
      ...DEFAULT_OFFERINGS,
      { ...session, status: 'waitlist' },
      { ...session, id: 'draft-one', titleEn: 'Draft One', status: 'draft' },
      { ...session, id: 'old-one', titleEn: 'Old One', status: 'archived' },
      { ...session, id: 'elsewhere', titleEn: 'Booked Elsewhere', status: 'waitlist', mode: 'track_only' }
    ])
  });
};
const HOME = 'https://descubrecatano.com';
const send = async (body, { origin = HOME, ip = '203.0.113.7', headers = {} } = {}) => {
  const res = await POST(request('/api/interest', { method: 'POST', origin, body, headers: { 'x-forwarded-for': ip, 'content-type': 'application/json', ...headers } }));
  return { res, status: res.status, body: await res.json() };
};
const good = { offering: 'dummy-art-session', email: 'Ana@Example.com ', name: ' Ana Ruiz ', locale: 'es', src: 'home' };

test('a sign-up for a waitlist offering is saved with what the form sent', async () => {
  seed();
  const { status, body, res } = await send(good);
  assert.equal(status, 200);
  assert.deepEqual(body, { ok: true });
  assert.equal(res.headers.get('access-control-allow-origin'), HOME);
  assert.equal(res.headers.get('cache-control'), 'no-store');
  assert.match(res.headers.get('content-type'), /application\/json/);
  assert.equal(fake.db.interest.length, 1);
  const row = fake.db.interest[0];
  assert.deepEqual(
    { offering_id: row.offering_id, email: row.email, name: row.name, locale: row.locale, src: row.src, user_agent: row.user_agent },
    { offering_id: 'dummy-session', email: 'ana@example.com', name: 'Ana Ruiz', locale: 'es', src: 'home', user_agent: 'test' }
  );
});

test('name, language and source are optional', async () => {
  seed();
  const { status } = await send({ offering: 'dummy-art-session', email: 'b@example.com' });
  assert.equal(status, 200);
  const row = fake.db.interest[0];
  assert.deepEqual([row.name, row.locale, row.src], [null, 'en', null]);
});

test('a bad email is refused and nothing is saved', async () => {
  seed();
  for (const email of ['', 'ana', 'ana@', 'ana@example', '@example.com', 'a b@example.com', undefined, 42]) {
    const { status, body } = await send({ ...good, email });
    assert.equal(status, 400, String(email));
    assert.equal(body.code, 'invalid_email');
  }
  assert.equal(fake.db.interest.length, 0);
});

test('only an offering on a waitlist takes sign-ups', async () => {
  seed();
  assert.deepEqual([(await send({ ...good, offering: 'no-such-thing' })).status, (await send({ ...good, offering: '' })).status, (await send({ email: good.email })).status], [404, 404, 404]);
  // Drafts, archived offerings and ones booked elsewhere look exactly like ones that do not exist
  for (const offering of ['draft-one', 'old-one', 'booked-elsewhere']) {
    const { status, body } = await send({ ...good, offering });
    assert.deepEqual([status, body.code], [404, 'unknown_offering'], offering);
  }
  const onSale = await send({ ...good, offering: 'stand-alone-scooter-rental' });
  assert.deepEqual([onSale.status, onSale.body.code], [409, 'not_waitlist']);
  assert.equal(fake.db.interest.length, 0);
});

test('a script that fills the hidden field is told all went well, and nothing is saved', async () => {
  seed();
  const { status, body } = await send({ ...good, website: 'https://spam.example' });
  assert.deepEqual([status, body], [200, { ok: true }]);
  assert.equal(fake.db.interest.length, 0);
  assert.equal(fake.db.interest_hits.length, 0);
});

test('signing up twice for the same offering keeps one row', async () => {
  seed();
  assert.equal((await send(good)).status, 200);
  assert.equal((await send({ ...good, name: 'Someone Else' })).status, 200);
  assert.equal(fake.db.interest.length, 1);
  assert.equal(fake.db.interest[0].name, 'Ana Ruiz');
});

test('one address may send five sign-ups in ten minutes; the sixth waits, and another address is not affected', async () => {
  seed();
  for (let i = 1; i <= 5; i += 1) assert.equal((await send({ ...good, email: `p${i}@example.com` })).status, 200, `sign-up ${i}`);
  const sixth = await send({ ...good, email: 'p6@example.com' });
  assert.deepEqual([sixth.status, sixth.body.code], [429, 'rate_limited']);
  assert.equal(fake.db.interest.length, 5);
  assert.equal((await send({ ...good, email: 'p6@example.com' }, { ip: '198.51.100.9' })).status, 200);
  // Eleven minutes later the first address may sign up again
  for (const hit of fake.db.interest_hits) hit.created_at = new Date(Date.now() - 11 * 60000).toISOString();
  assert.equal((await send({ ...good, email: 'p7@example.com' })).status, 200);
});

test('the address itself is never stored, only a fingerprint', async () => {
  seed();
  await send(good, { ip: '203.0.113.77' });
  const saved = JSON.stringify([fake.db.interest, fake.db.interest_hits]);
  assert.equal(saved.includes('203.0.113.77'), false);
  assert.match(fake.db.interest_hits[0].ip_hash, /^[0-9a-f]{32}$/);
});

test('if the sign-up counter cannot be read, nothing is saved (no way around the limit)', async () => {
  seed();
  fake.db.failing = (table) => table === 'interest_hits';
  const { status, body } = await send(good);
  assert.deepEqual([status, body.code], [500, 'server_error']);
  assert.equal(fake.db.interest.length, 0);
});

test('anything that is not a JSON object gets a JSON error', async () => {
  seed();
  for (const body of ['not json', '"text"', 'null', '[]']) {
    const { status, body: reply, res } = await send(body);
    assert.equal(status, body === '[]' ? 400 : 400, body);
    assert.equal(reply.ok, false);
    assert.match(res.headers.get('content-type'), /application\/json/);
  }
  assert.equal(fake.db.interest.length, 0);
});

test('long or odd input is cut to size', async () => {
  seed();
  const { status } = await send({ offering: 'dummy-art-session', email: 'c@example.com', name: 'x'.repeat(500), locale: 'fr', src: 'Home Page!<script>' });
  assert.equal(status, 200);
  const row = fake.db.interest[0];
  assert.equal(row.name.length, 120);
  assert.equal(row.locale, 'en');
  assert.equal(row.src, 'homepagescript');
});

test('other sites cannot read the answer; the homepage and a developer machine can', async () => {
  seed();
  for (const origin of ['https://www.descubrecatano.com', 'http://localhost:8788']) assert.equal((await send({ ...good, email: `${origin.length}@example.com` }, { origin })).res.headers.get('access-control-allow-origin'), origin);
  const other = await send({ ...good, email: 'z@example.com' }, { origin: 'https://evil.example' });
  assert.equal(other.res.headers.get('access-control-allow-origin'), null);
  assert.equal(other.res.headers.get('vary'), 'Origin');
  const pre = OPTIONS(request('/api/interest', { method: 'OPTIONS', origin: HOME }));
  assert.equal(pre.status, 204);
  assert.match(pre.headers.get('access-control-allow-methods'), /POST/);
  assert.match(pre.headers.get('access-control-allow-headers'), /Content-Type/i);
  assert.equal(OPTIONS(request('/api/interest', { method: 'OPTIONS', origin: 'https://evil.example' })).headers.get('access-control-allow-origin'), null);
});
