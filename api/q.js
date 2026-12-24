// GET /q/CODE (rewritten to /api/q?code=CODE) — counts the scan and opens the page behind a printed QR code.
import { followQr } from '../server/qr.js';

const BOT = /bot|crawl|spider|preview|facebookexternalhit|whatsapp|slack/i;

export async function GET(request) {
  const code = new URL(request.url).searchParams.get('code');
  const to = await followQr(code, !BOT.test(request.headers.get('user-agent') || '')).catch((err) => {
    console.error('/q error:', err);
    return '/'; // a printed code must always open the site
  });
  return new Response(null, { status: 302, headers: { Location: to, 'Cache-Control': 'no-store' } });
}
