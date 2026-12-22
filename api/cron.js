// GET /api/cron — run every 15 minutes by Vercel (see vercel.json). Needs the CRON_SECRET environment variable.
//   1. Confirms card payments whose Stripe webhook never arrived
//   2. Sends one reminder for each abandoned cart
import { catchMissedPayments } from '../server/payments.js';
import { sendCartReminders } from '../server/carts.js';
import { siteOrigin } from '../server/links.js';

export async function GET(request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || request.headers.get('authorization') !== `Bearer ${secret}`) return Response.json({ ok: false, error: 'Not authorized' }, { status: 401 });
  if (process.env.VERCEL_ENV === 'preview') return Response.json({ ok: true, skipped: 'preview' }); // only the live site sends reminders
  const origin = siteOrigin(request);
  try {
    const payments = await catchMissedPayments(origin);
    const reminders = await sendCartReminders(origin);
    return Response.json({ ok: true, payments, reminders });
  } catch (err) {
    console.error('/api/cron error:', err);
    return Response.json({ ok: false, error: 'Scheduled job failed' }, { status: 500 });
  }
}
