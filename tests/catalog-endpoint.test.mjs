// GET /api/catalog: what the homepage reads (public, cached a minute, open to the homepage's addresses)
// and GET /api/catalog?live=1: what the booking page reads (on-sale offerings, never cached).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { load, fake, request } from './helpers/setup.mjs';

const { GET, OPTIONS } = await load('api/catalog.js');
const { DEFAULT_OFFERINGS, sanitizeOfferings, slugify, publicCards } = await load('shared/catalog.js');

const rental = { id: 'dummy-rental', type: 'duration_rental', titleEn: 'Dummy Kayak Rental', hourlyRate: 20, firstDayRate: 90, additionalDayRate: 50, maxFleetCount: 4, operatorCode: 'mariah', mode: 'book_only' };
const session = { id: 'dummy-session', type: 'fixed_slot_activity', titleEn: 'Dummy Art Session', pricePerGuest: 30, maxCapacityPerSlot: 6, times: ['10:00 AM', '2:00 PM'] };
const seed = () => {
  fake.reset();
  fake.db.catalog.push({
    id: 'live',
    updated_at: '2026-12-29T12:00:00.000Z',
    offerings: sanitizeOfferings([
      ...DEFAULT_OFFERINGS,
      { ...rental, status: 'bookable' },
      { ...session, status: 'waitlist' },
      { ...session, id: 'draft-one', titleEn: 'Draft One', status: 'draft' },
      { ...session, id: 'old-one', titleEn: 'Old One', status: 'archived' },
      { ...rental, id: 'elsewhere', titleEn: 'Booked Elsewhere', mode: 'track_only' }
    ])
  });
};
const HOME = 'https://descubrecatano.com';
const read = async (url, origin) => {
  const res = await GET(request(url, { origin }));
  return { res, body: await res.json() };
};

test('the public catalog lists offerings on sale or on a waitlist, and nothing else', async () => {
  seed();
  const { res, body } = await read('/api/catalog', HOME);
  assert.equal(res.status, 200);
  assert.equal(body.ok, true);
  assert.deepEqual(Object.keys(body).sort(), ['offerings', 'ok', 'updatedAt']);
  const slugs = body.offerings.map((o) => o.slug);
  assert.ok(slugs.includes('dummy-kayak-rental'));
  assert.ok(slugs.includes('dummy-art-session'));
  for (const hidden of ['draft-one', 'old-one', 'booked-elsewhere']) assert.equal(slugs.includes(hidden), false, hidden);
  assert.equal(body.offerings.find((o) => o.slug === 'dummy-art-session').status, 'waitlist');
  assert.equal(body.offerings.find((o) => o.slug === 'dummy-kayak-rental').status, 'bookable');
  assert.deepEqual(body.offerings.find((o) => o.slug === 'dummy-art-session').times, ['10:00 AM', '2:00 PM']);
});

test('a card an admin keeps off the homepage is left out of the public catalog, and stays on the storefront and on sale', async () => {
  seed();
  const row = fake.db.catalog.find((r) => r.id === 'live');
  row.offerings = sanitizeOfferings(row.offerings.map((o) => (o.id === 'dummy-rental' ? { ...o, homeHidden: true } : o.id === 'dummy-session' ? { ...o, marketHidden: true } : o)));
  const home = (await read('/api/catalog', HOME)).body.offerings.map((o) => o.slug);
  assert.equal(home.includes('dummy-kayak-rental'), false);
  assert.ok(home.includes('dummy-art-session'), 'the marketplace switch does not apply to the homepage');
  const live = (await read('/api/catalog?live=1')).body;
  const card = (slug) => live.cards.find((c) => c.slug === slug);
  assert.equal(card('dummy-kayak-rental').market, true);
  assert.equal(card('dummy-art-session').market, false);
  assert.ok(live.offerings.some((o) => o.id === 'dummy-rental'), 'still on sale at its own address');
  assert.equal(JSON.stringify(live.cards).includes('homeHidden'), false);
});

test('the public catalog carries no operator-only fields', async () => {
  seed();
  const { body } = await read('/api/catalog', HOME);
  const json = JSON.stringify(body);
  for (const word of ['operatorCode', 'mariah', 'book_only', 'track_only', '"mode"', '"id"', 'locationId', 'tagPattern', 'busy', 'locations', 'cashEnabled']) assert.equal(json.includes(word), false, word);
});

test('the public catalog is kept for about a minute and varies by the site asking', async () => {
  seed();
  const { res } = await read('/api/catalog', HOME);
  assert.equal(res.headers.get('cache-control'), 'public, max-age=60, s-maxage=60');
  assert.equal(res.headers.get('vary'), 'Origin');
});

test('the homepage (with and without www) and a developer machine may read it; other sites may not', async () => {
  seed();
  for (const origin of [HOME, 'https://www.descubrecatano.com', 'http://localhost:5173', 'http://localhost', 'http://127.0.0.1:8788', 'https://localhost:3000']) {
    const { res } = await read('/api/catalog', origin);
    assert.equal(res.headers.get('access-control-allow-origin'), origin, origin);
  }
  for (const origin of ['https://evil.example', 'http://descubrecatano.com', 'https://descubrecatano.com.evil.example', 'https://map.descubrecatano.com', 'https://catalog-cards-descubre-home.nveintimilla.workers.dev', 'http://localhost.evil.example', 'null', undefined]) {
    const { res, body } = await read('/api/catalog', origin);
    assert.equal(res.headers.get('access-control-allow-origin'), null, String(origin));
    assert.equal(res.headers.get('vary'), 'Origin');
    assert.equal(body.ok, true); // the data is public; the browser on another site just may not read it
  }
});

test('the browser\'s pre-check gets an answer with no body', async () => {
  const ok = OPTIONS(request('/api/catalog', { method: 'OPTIONS', origin: HOME }));
  assert.equal(ok.status, 204);
  assert.equal(ok.headers.get('access-control-allow-origin'), HOME);
  assert.match(ok.headers.get('access-control-allow-methods'), /GET/);
  const no = OPTIONS(request('/api/catalog', { method: 'OPTIONS', origin: 'https://evil.example' }));
  assert.equal(no.status, 204);
  assert.equal(no.headers.get('access-control-allow-origin'), null);
});

test('the booking page view (?live=1) has prices, places and what is taken, only for offerings on sale, never cached', async () => {
  seed();
  const { res, body } = await read('/api/catalog?live=1', HOME);
  assert.equal(res.headers.get('cache-control'), 'no-store');
  assert.equal(res.headers.get('access-control-allow-origin'), null); // not for other sites
  assert.ok(Array.isArray(body.locations) && Array.isArray(body.busy));
  assert.equal(body.cashEnabled, true);
  const ids = body.offerings.map((o) => o.id);
  assert.deepEqual(ids, ['tour-catano', 'tour-osj', 'tour-joint', 'rental-scooter', 'dummy-rental']);
  for (const o of body.offerings) {
    assert.equal('operatorCode' in o, false);
    assert.equal('mode' in o, false);
  }
  assert.equal(body.offerings.find((o) => o.id === 'dummy-rental').hourlyRate, 20);
  assert.ok(!JSON.stringify(body.locations).includes('operatorCode'));
});

test('before a catalog is published, both views show the built-in offerings, unchanged', async () => {
  fake.reset();
  const cards = (await read('/api/catalog')).body;
  assert.equal(cards.offerings.length, DEFAULT_OFFERINGS.length);
  assert.ok(cards.offerings.every((o) => o.status === 'bookable'));
  const live = (await read('/api/catalog?live=1')).body;
  assert.deepEqual(live.offerings.map((o) => o.id), DEFAULT_OFFERINGS.map((o) => o.id));
  const scooter = live.offerings.find((o) => o.id === 'rental-scooter');
  const before = DEFAULT_OFFERINGS.find((o) => o.id === 'rental-scooter');
  for (const k of ['hourlyRate', 'firstDayRate', 'additionalDayRate', 'maxFleetCount', 'meetingPoint', 'titleEn', 'titleEs']) assert.equal(scooter[k], before[k], k);
  assert.deepEqual(scooter.fees, before.fees);
});

test('a database hiccup: the public catalog says so and is not kept; the booking page still gets the built-in offerings', async () => {
  seed();
  fake.db.failing = (table) => table === 'catalog';
  const { res, body } = await read('/api/catalog', HOME);
  assert.equal(res.status, 503);
  assert.equal(body.ok, false);
  assert.equal('offerings' in body, false);
  assert.equal(res.headers.get('cache-control'), 'no-store');
  assert.equal(res.headers.get('access-control-allow-origin'), HOME); // so the homepage can read the answer and use its saved copy
  const live = await read('/api/catalog?live=1');
  assert.equal(live.res.status, 200);
  assert.deepEqual(live.body.offerings.map((o) => o.id), DEFAULT_OFFERINGS.map((o) => o.id));
});

// The four placeholders in the migration are saved exactly as the app itself would save them
test('the seeded placeholders pass the catalog check untouched, as waitlist and draft', () => {
  const sql = readFileSync(new URL('../supabase/migrations/20261229_02_offerings_backfill_seed.sql', import.meta.url), 'utf8');
  const seeds = [...sql.matchAll(/\(\d, '(\{[\s\S]*?\})'::jsonb\)/g)].map((m) => JSON.parse(m[1]));
  assert.deepEqual(seeds.map((o) => [o.titleEn, o.status]), [['Immersive Art Museum', 'waitlist'], ['Sip & Draw', 'waitlist'], ['Pizza Experience', 'waitlist'], ['Jet ski tour', 'draft']]);
  const clean = sanitizeOfferings([...DEFAULT_OFFERINGS, ...seeds]).slice(-4);
  assert.deepEqual(clean, seeds);
  for (const o of seeds) assert.equal(o.slug, slugify(o.titleEn));
  // On the homepage: the three waitlist ones show under Experiences with their photo; the draft stays hidden
  const cards = publicCards([...DEFAULT_OFFERINGS, ...seeds]).filter((c) => seeds.some((o) => o.slug === c.slug));
  assert.deepEqual(cards.map((c) => [c.slug, c.status, c.category]), [['immersive-art-museum', 'waitlist', 'exp'], ['sip-draw', 'waitlist', 'exp'], ['pizza-experience', 'waitlist', 'exp']]);
  assert.ok(cards.every((c) => c.heroImage.startsWith('https://descubrecatano.com/img/')));
  assert.equal(cards[2].priceUnit, 'group');
});

test('the address rule: lower case, no accents, hyphens (the SQL backfill follows the same rule)', () => {
  const titles = {
    'Cataño Waterfront Guided Scooter Tour': 'catano-waterfront-guided-scooter-tour',
    'Cataño + Old San Juan Joint Guided Scooter Tour': 'catano-old-san-juan-joint-guided-scooter-tour',
    'EL SANSE MERCADO DEL MALECON': 'el-sanse-mercado-del-malecon',
    'OSJ Scooter Rental': 'osj-scooter-rental',
    '  ¡Día de Playa!  ': 'dia-de-playa'
  };
  for (const [title, slug] of Object.entries(titles)) assert.equal(slugify(title), slug);
});

test('an offering without an address gets its title\'s, numbered when that one is taken', () => {
  const clean = sanitizeOfferings([
    ...DEFAULT_OFFERINGS,
    { ...session, id: 'a', titleEn: 'Same Name' },
    { ...session, id: 'b', titleEn: 'Same Name' },
    { ...session, id: 'c', titleEn: 'Plan' },
    { ...session, id: 'd', titleEn: 'Typed', slug: 'same-name-3' },
    { ...session, id: 'e', titleEn: 'Same Name' }
  ]).slice(-5);
  assert.deepEqual(clean.map((o) => o.slug), ['same-name', 'same-name-2', 'plan-2', 'same-name-3', 'same-name-4']);
});
