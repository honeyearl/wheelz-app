// GET /api/promos?code=SUMMER10 → { ok, promo }  (public: checks a promo code at checkout)
import { findPromo } from '../server/promos.js';
import { BookingError } from '../server/pricing.js';

export async function GET(request) {
  try {
    const promo = await findPromo(new URL(request.url).searchParams.get('code'));
    if (!promo) return Response.json({ ok: false, error: 'Enter a promo code.' }, { status: 400 });
    const { code, kind, value, offeringIds } = promo;
    return Response.json({ ok: true, promo: { code, kind, value, offeringIds } });
  } catch (err) {
    if (err instanceof BookingError) return Response.json({ ok: false, error: err.message }, { status: 404 });
    console.error('/api/promos error:', err);
    return Response.json({ ok: false, error: 'Could not check that code. Please try again.' }, { status: 500 });
  }
}
