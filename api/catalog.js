// GET /api/catalog — the live offerings and prices the storefront shows (the same ones the server charges).
import { getCatalog, cashEnabled } from '../server/catalog.js';

export async function GET() {
  const { offerings, updatedAt } = await getCatalog();
  return Response.json({ ok: true, offerings, updatedAt, cashEnabled: cashEnabled() }, { headers: { 'Cache-Control': 'no-store' } });
}
