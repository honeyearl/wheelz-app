// Offerings as data: listing fields, statuses and the public view the homepage reads.
import test from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_OFFERINGS, sanitizeOfferings, publicCards, statusOf, isBookable, kindOf, slugOf, mergeOperatorOfferings, keepServiceSettings } from '../shared/catalog.js';

const rental = { id: 'dummy-rental', type: 'duration_rental', titleEn: 'Dummy Kayak Rental', hourlyRate: 20, firstDayRate: 90, additionalDayRate: 50, maxFleetCount: 4 };
const session = { id: 'dummy-session', type: 'fixed_slot_activity', titleEn: 'Dummy Art Session', pricePerGuest: 30, maxCapacityPerSlot: 6, times: ['10:00 AM', '2:00 PM'] };
const withExtra = (...more) => sanitizeOfferings([...DEFAULT_OFFERINGS, ...more]);

test('offerings saved before statuses existed stay on sale, with an address of their own', () => {
  const clean = sanitizeOfferings(DEFAULT_OFFERINGS);
  assert.equal(clean.length, DEFAULT_OFFERINGS.length);
  for (const o of clean) {
    assert.equal(o.status, 'bookable');
    assert.equal(isBookable(o), true);
    assert.match(o.slug, /^[a-z0-9]+(-[a-z0-9]+)*$/);
  }
  assert.equal(new Set(clean.map((o) => o.slug)).size, clean.length);
  const scooter = clean.find((o) => o.id === 'rental-scooter');
  const before = DEFAULT_OFFERINGS.find((o) => o.id === 'rental-scooter');
  for (const k of ['hourlyRate', 'firstDayRate', 'additionalDayRate', 'maxFleetCount', 'meetingPoint', 'titleEn']) assert.equal(scooter[k], before[k]);
  assert.deepEqual(scooter.fees, before.fees);
});

test('a rental is a rental, everything with a set time is a session', () => {
  assert.equal(kindOf(rental), 'rental');
  assert.equal(kindOf(session), 'session');
  assert.equal(kindOf({ type: 'open_day_pass' }), 'session');
});

test('listing fields are kept, cleaned and limited', () => {
  const [o] = withExtra({
    ...session, slug: 'art-session', status: 'waitlist', category: 'Experiences', sortOrder: 3, featured: true,
    descEn: 'Long text', heroImage: 'https://img.test/a.jpg', gallery: ['https://img.test/b.jpg', 'javascript:alert(1)', 'http://plain.test/c.jpg'],
    mapUrl: 'https://maps.test/x', minAge: 12, maxWeightLb: 250, days: [6, 0, 6, 9], blackoutDates: ['2027-01-01', 'soon'],
    waiverTemplate: 'General Activity', shipRule: { on: true, bufferMinutes: 90 }, pricingModel: 'per_group', secretNote: 'dropped'
  }).slice(-1);
  assert.equal(o.slug, 'art-session');
  assert.equal(o.status, 'waitlist');
  assert.equal(o.category, 'experiences');
  assert.equal(o.featured, true);
  assert.deepEqual(o.gallery, ['https://img.test/b.jpg']);
  assert.deepEqual(o.days, [0, 6]);
  assert.deepEqual(o.blackoutDates, ['2027-01-01']);
  assert.equal(o.waiverTemplate, 'general-activity');
  assert.deepEqual(o.shipRule, { on: true, bufferMinutes: 90 });
  assert.equal(o.pricingModel, 'per_group');
  assert.equal('secretNote' in o, false);
});

test('an unknown status means on sale; a bad slug falls back to the title', () => {
  const [o] = withExtra({ ...rental, status: 'whatever', slug: 'Not A Slug!' }).slice(-1);
  assert.equal(statusOf(o), 'bookable');
  assert.equal(o.slug, 'dummy-kayak-rental');
  assert.equal(slugOf({ titleEn: 'Cataño Año Nuevo', id: 'x' }), 'catano-ano-nuevo');
});

test('two offerings cannot share an address, and app addresses are off limits', () => {
  assert.throws(() => withExtra({ ...rental, slug: 'same' }, { ...session, slug: 'same' }), /already uses the address/);
  assert.throws(() => withExtra({ ...rental, slug: 'plan' }), /already used by the app/);
  assert.throws(() => withExtra({ ...rental, slug: 'srpr' }), /already used by the app/);
});

test('the homepage sees offerings on sale or on a waitlist, never drafts, archived or hidden ones', () => {
  const clean = withExtra(
    { ...rental, status: 'bookable', operatorCode: 'mariah', mode: 'book_only' },
    { ...session, status: 'waitlist' },
    { ...session, id: 'draft-one', titleEn: 'Draft One', status: 'draft' },
    { ...session, id: 'old-one', titleEn: 'Old One', status: 'archived' },
    { ...rental, id: 'elsewhere', titleEn: 'Booked Elsewhere', mode: 'track_only' }
  );
  const cards = publicCards(clean);
  const slugs = cards.map((c) => c.slug);
  assert.ok(slugs.includes('dummy-kayak-rental'));
  assert.ok(slugs.includes('dummy-art-session'));
  for (const hidden of ['draft-one', 'old-one', 'booked-elsewhere']) assert.equal(slugs.includes(hidden), false);
  assert.equal(cards.find((c) => c.slug === 'dummy-art-session').status, 'waitlist');
});

test('the homepage view carries nothing internal', () => {
  const clean = withExtra({ ...rental, operatorCode: 'mariah', mode: 'book_only' });
  const cards = publicCards(clean);
  const json = JSON.stringify(cards);
  for (const word of ['operatorCode', 'mariah', 'book_only', '"mode"', '"id"', 'locationId', 'tagPattern']) assert.equal(json.includes(word), false, word);
  const card = cards.find((c) => c.slug === 'dummy-kayak-rental');
  assert.equal(card.type, 'rental');
  assert.deepEqual([card.basePrice, card.priceUnit, card.pricingModel], [20, 'hour', 'per_unit']);
  const tour = cards.find((c) => c.type === 'session' && c.times.length);
  assert.ok(tour.name.en && tour.name.es);
  assert.equal(tour.priceUnit, 'person');
});

test('cards come out in sort order, then by name', () => {
  const cards = publicCards(withExtra({ ...rental, sortOrder: 2 }, { ...session, sortOrder: 1 })).filter((c) => c.slug.startsWith('dummy'));
  assert.deepEqual(cards.map((c) => c.slug), ['dummy-art-session', 'dummy-kayak-rental']);
});

test('off the marketplace: stored only when switched off, and only an admin can change it', () => {
  const clean = withExtra({ ...rental, marketHidden: true }, { ...session, marketHidden: false });
  assert.equal(clean.find((o) => o.id === 'dummy-rental').marketHidden, true);
  assert.ok(!('marketHidden' in clean.find((o) => o.id === 'dummy-session')), 'nothing is stored for a card that is shown');
  assert.ok(!('marketHidden' in publicCards(clean).find((c) => c.slug === 'dummy-kayak-rental')), 'the homepage list does not carry it');

  // A company operator publishes its own offering: the switch stays as the admin left it
  const live = sanitizeOfferings([...DEFAULT_OFFERINGS, { ...rental, operatorCode: 'acme', marketHidden: true }, { ...session, operatorCode: 'acme' }]);
  const merged = sanitizeOfferings(mergeOperatorOfferings(live, [{ ...rental, marketHidden: false, titleEn: 'Dummy Kayak Rental 2' }, { ...session, marketHidden: true }, { ...session, id: 'dummy-new', titleEn: 'Dummy New', marketHidden: true }], 'acme'));
  assert.equal(merged.find((o) => o.id === 'dummy-rental').marketHidden, true);
  assert.equal(merged.find((o) => o.id === 'dummy-rental').titleEn, 'Dummy Kayak Rental 2');
  assert.ok(!merged.find((o) => o.id === 'dummy-session').marketHidden);
  assert.ok(!merged.find((o) => o.id === 'dummy-new').marketHidden);

  // A platform operator who is not an admin: the same
  const kept = sanitizeOfferings(keepServiceSettings(live, live.map((o) => ({ ...o, marketHidden: !o.marketHidden }))));
  assert.deepEqual(kept.map((o) => Boolean(o.marketHidden)), live.map((o) => Boolean(o.marketHidden)));
});

test('off the homepage: stored only when switched off, apart from the marketplace switch, and only an admin can change it', () => {
  const clean = withExtra({ ...rental, homeHidden: true }, { ...session, homeHidden: false, marketHidden: true });
  assert.equal(clean.find((o) => o.id === 'dummy-rental').homeHidden, true);
  assert.ok(!('marketHidden' in clean.find((o) => o.id === 'dummy-rental')), 'the two switches are separate');
  assert.ok(!('homeHidden' in clean.find((o) => o.id === 'dummy-session')), 'nothing is stored for a card that is shown');
  assert.equal(clean.find((o) => o.id === 'dummy-session').marketHidden, true);

  const live = sanitizeOfferings([...DEFAULT_OFFERINGS, { ...rental, operatorCode: 'acme', homeHidden: true }, { ...session, operatorCode: 'acme' }]);
  const merged = sanitizeOfferings(mergeOperatorOfferings(live, [{ ...rental, homeHidden: false }, { ...session, homeHidden: true }, { ...session, id: 'dummy-new', titleEn: 'Dummy New', homeHidden: true }], 'acme'));
  assert.equal(merged.find((o) => o.id === 'dummy-rental').homeHidden, true);
  assert.ok(!merged.find((o) => o.id === 'dummy-session').homeHidden);
  assert.ok(!merged.find((o) => o.id === 'dummy-new').homeHidden);
  const kept = sanitizeOfferings(keepServiceSettings(live, live.map((o) => ({ ...o, homeHidden: !o.homeHidden }))));
  assert.deepEqual(kept.map((o) => Boolean(o.homeHidden)), live.map((o) => Boolean(o.homeHidden)));
});
