// GET /api/partners?code=MARIA10 → { ok, partner: { code, name } }  (public: checks a code at checkout)
import { findPartner } from '../server/partners.js';

export async function GET(request) {
  const code = new URL(request.url).searchParams.get('code');
  const partner = await findPartner(code);
  if (!partner) return Response.json({ ok: false, error: 'That partner code was not found.' }, { status: 404 });
  return Response.json({ ok: true, partner: { code: partner.code, name: partner.name } });
}
