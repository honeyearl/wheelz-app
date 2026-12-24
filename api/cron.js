// GET /api/cron — run every 15 minutes by Vercel (see vercel.json). Needs no settings:
// it does nothing when called again within 10 minutes, so it is safe to leave open.
//   1. Confirms card payments whose Stripe webhook never arrived
//   2. Sends one reminder for each abandoned cart
import { supabase } from '../server/clients.js';
import { catchMissedPayments } from '../server/payments.js';
import { sendCartReminders } from '../server/carts.js';
import { siteOrigin } from '../server/links.js';

const GAP = 10 * 60000;

/** Takes this turn if the last one was long enough ago. The time lives in the catalog table as the row 'cron'. */
async function takeTurn() {
  const now = new Date();
  const { data, error } = await supabase.from('catalog').update({ updated_at: now.toISOString() }).eq('id', 'cron').lte('updated_at', new Date(now - GAP).toISOString()).select('id');
  if (error) throw error;
  if (data.length) return true;
  const { error: exists } = await supabase.from('catalog').insert({ id: 'cron', offerings: [], updated_at: now.toISOString() });
  return !exists;
}

export async function GET(request) {
  if (process.env.VERCEL_ENV === 'preview') return Response.json({ ok: true, skipped: 'preview' }); // only the live site sends reminders
  const origin = siteOrigin(request);
  try {
    if (!(await takeTurn())) return Response.json({ ok: true, skipped: 'ran recently' });
    const payments = await catchMissedPayments(origin);
    const reminders = await sendCartReminders(origin);
    const note = reminders.skipped || `${reminders.sent} sent`;
    await supabase.from('catalog').update({ updated_by: note }).eq('id', 'cron');
    return Response.json({ ok: true, payments, reminders });
  } catch (err) {
    console.error('/api/cron error:', err);
    return Response.json({ ok: false, error: 'Scheduled job failed' }, { status: 500 });
  }
}
