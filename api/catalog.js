// GET /api/catalog — the live offerings and prices the storefront shows (the same ones the server charges).
import { getCatalog, cashEnabled } from '../server/catalog.js';

export async function GET() {
  const { offerings, updatedAt } = await getCatalog();
  // Who runs each ride is internal; rides booked elsewhere are not sold here
  const forCustomers = offerings.filter((o) => o.mode !== 'track_only').map(({ operatorCode, mode, ...o }) => o);
  return Response.json({ ok: true, offerings: forCustomers, updatedAt, cashEnabled: cashEnabled() }, { headers: { 'Cache-Control': 'no-store' } });
}
