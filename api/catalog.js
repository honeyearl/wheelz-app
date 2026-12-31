// GET /api/catalog — what other sites (the homepage) may show: offerings on sale or taking a waitlist, public fields only.
//                    Kept for a minute by browsers and the CDN; readable from the homepage's addresses (server/cors.js).
// GET /api/catalog?live=1 — the booking page: offerings on sale with their prices, places and what is already taken
//                    (the same ones the server charges and checks). Never cached.
import { getCatalog, getLocations, cashEnabled, publicOperators } from '../server/catalog.js';
import { activeBookings, publicBusy } from '../server/capacity.js';
import { corsHeaders, preflight } from '../server/cors.js';
import { publicCards, isBookable, slugOf } from '../shared/catalog.js';

const CARDS_SECONDS = 60;

export async function GET(request) {
  if (new URL(request.url).searchParams.get('live') !== '1') {
    const { offerings, updatedAt, failed } = await getCatalog();
    // Never hand out (or let anyone keep) stand-in offerings: the homepage shows its own saved copy instead
    if (failed) return Response.json({ ok: false, error: 'The catalog is not available right now.' }, { status: 503, headers: { ...corsHeaders(request), 'Cache-Control': 'no-store' } });
    return Response.json(
      { ok: true, offerings: publicCards(offerings.filter((o) => !o.homeHidden)), updatedAt }, // an admin may keep a card off the homepage
      { headers: { ...corsHeaders(request), 'Cache-Control': `public, max-age=${CARDS_SECONDS}, s-maxage=${CARDS_SECONDS}` } }
    );
  }
  const [{ offerings, updatedAt }, locations, operators, busy] = await Promise.all([
    getCatalog(),
    getLocations(),
    publicOperators(),
    activeBookings().catch((err) => {
      console.error(err); // the server checks availability again at checkout
      return [];
    })
  ]);
  // Who runs each ride is internal; rides booked elsewhere and offerings that are not on sale are not sold here
  const forCustomers = offerings.filter((o) => o.mode !== 'track_only' && isBookable(o)).map(({ operatorCode, mode, ...o }) => o);
  const places = locations.map(({ operatorCode, ...l }) => l);
  // The storefront: the same cards the homepage shows, each with the operator that runs it, plus those operators' names and logos
  // `market`: false when an admin keeps the card off the marketplace
  const by = Object.fromEntries(offerings.map((o) => [slugOf(o), o]));
  const cards = publicCards(offerings).map((c) => {
    const code = by[c.slug]?.operatorCode || '';
    return { ...c, operator: operators.some((op) => op.code === code) ? code : '', market: !by[c.slug]?.marketHidden };
  });
  return Response.json({ ok: true, offerings: forCustomers, locations: places, busy: publicBusy(busy), cards, operators, updatedAt, cashEnabled: cashEnabled() }, { headers: { 'Cache-Control': 'no-store' } });
}

export const OPTIONS = (request) => preflight(request, 'GET, OPTIONS');
