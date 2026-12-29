// GET /api/codes?code=SUMMER10 → { ok, code, promo, partner }  (public: checks a code at checkout)
import { findCode } from '../server/codes.js';
import { BookingError } from '../server/pricing.js';

export async function GET(request) {
  try {
    const { code, promo, partner } = await findCode(new URL(request.url).searchParams.get('code'));
    if (!promo && !partner) return Response.json({ ok: false, error: 'That code was not found.' }, { status: 404 });
    return Response.json({ ok: true, code, promo: promo && { code, kind: promo.kind, value: promo.value, offeringIds: promo.offeringIds, rules: promo.rules }, partner: partner?.name || null });
  } catch (err) {
    if (err instanceof BookingError) return Response.json({ ok: false, error: err.message }, { status: 404 });
    console.error('/api/codes error:', err);
    return Response.json({ ok: false, error: 'Could not check that code. Please try again.' }, { status: 500 });
  }
}
