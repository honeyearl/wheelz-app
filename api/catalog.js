// GET /api/catalog — the live offerings and prices the storefront shows (the same ones the server charges).
import { getCatalog } from '../server/catalog.js';

export async function GET() {
  const { offerings, updatedAt } = await getCatalog();
  return Response.json({ ok: true, offerings, updatedAt }, { headers: { 'Cache-Control': 'no-store' } });
}
