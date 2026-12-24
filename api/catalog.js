// GET /api/catalog — live offerings, prices and availability for the storefront (the same ones the server charges and checks).
import { getCatalog, getLocations, cashEnabled } from '../server/catalog.js';
import { activeBookings, publicBusy } from '../server/capacity.js';

export async function GET() {
  const [{ offerings, updatedAt }, locations, busy] = await Promise.all([
    getCatalog(),
    getLocations(),
    activeBookings().catch((err) => {
      console.error(err); // the server checks availability again at checkout
      return [];
    })
  ]);
  // Who runs each ride is internal; rides booked elsewhere are not sold here
  const forCustomers = offerings.filter((o) => o.mode !== 'track_only').map(({ operatorCode, mode, ...o }) => o);
  const places = locations.map(({ operatorCode, ...l }) => l);
  return Response.json({ ok: true, offerings: forCustomers, locations: places, busy: publicBusy(busy), updatedAt, cashEnabled: cashEnabled() }, { headers: { 'Cache-Control': 'no-store' } });
}
