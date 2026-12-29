// /api/carts — private links from the abandoned-cart email (id + secret token)
//   GET  ?id=…&t=…                → what the guest had picked, to refill the checkout
//   GET  ?id=…&t=…&unsubscribe=1  → "stop these emails" page;  POST to the same address does it
import { supabase } from '../server/clients.js';
import { tokenMatches } from '../server/waivers.js';
import { UNPAID } from '../server/payments.js';
import { todayInPR } from '../server/partners.js';

async function load(request) {
  const q = new URL(request.url).searchParams;
  const { data } = await supabase.from('bookings').select('*').eq('id', String(q.get('id') || '').slice(0, 40)).maybeSingle();
  return data && tokenMatches(data.waiver_token, q.get('t')) ? data : null;
}

const page = (inner, status = 200) =>
  new Response(
    `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>Wheelz emails</title>
<body style="margin:0;background:#F6F6F6;font-family:Arial,sans-serif;color:#3D3D40"><div style="max-width:420px;margin:15vh auto 0;background:#fff;border-top:8px solid #FEC008;border-radius:12px;padding:28px">${inner}</div></body></html>`,
    { status, headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' } }
  );

export async function GET(request) {
  const b = await load(request);
  if (new URL(request.url).searchParams.has('unsubscribe')) {
    if (!b) return page('<h2>This link is not valid.</h2>', 404);
    return page('<h2>Stop reminder emails?</h2><p>You will still get emails about bookings you make.</p><form method="post"><button style="background:#3D3D40;color:#fff;border:0;border-radius:999px;padding:12px 22px;font-weight:bold;cursor:pointer">Unsubscribe</button></form>');
  }
  if (!b || !UNPAID.includes(b.payment_status)) return Response.json({ ok: false, error: 'This checkout link has expired. Pick your ride again below.' }, { status: 404 });
  const { data: promo } = await supabase
    .from('promo_codes').select('code').eq('guest_email', b.guest_email).eq('active', true).gte('expires_on', todayInPR())
    .order('created_at', { ascending: false }).limit(1).maybeSingle();
  return Response.json({
    ok: true,
    cart: {
      id: b.id, token: b.waiver_token, offeringId: b.offering_id, quantity: b.quantity, jumpSeats: b.jump_seats || 0, lang: b.lang,
      guestName: b.guest_name, guestEmail: b.guest_email, guestPhone: b.guest_phone || '', partnerCode: b.partner_code || '',
      date: b.booking_date, time: b.booking_time, leg1Date: b.leg1_date, leg1Time: b.leg1_time, leg2Date: b.leg2_date, leg2Time: b.leg2_time,
      dropoffDate: b.dropoff_date, dropoffTime: b.dropoff_time, promoCode: promo?.code || '', pickup: b.pickup || ''
    }
  });
}

export async function POST(request) {
  const b = await load(request);
  if (!b) return page('<h2>This link is not valid.</h2>', 404);
  const { error } = await supabase.from('email_optouts').upsert({ email: b.guest_email });
  if (error) return page('<h2>That did not work. Please try again.</h2>', 500);
  return page('<h2>You are unsubscribed.</h2><p>We will not send you reminder emails again.</p>');
}
