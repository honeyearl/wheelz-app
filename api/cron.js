// GET /api/cron — run every 15 minutes by Vercel (see vercel.json). Needs no settings:
// it does nothing when called again within 10 minutes, so it is safe to leave open.
//   1. Confirms card payments whose Stripe webhook never arrived
//   2. Sends one reminder for each abandoned cart
//   3. Charges deposit holds that are about to expire unsettled
import { supabase } from '../server/clients.js';
import { catchMissedPayments } from '../server/payments.js';
import { captureExpiringHolds } from '../server/holds.js';
import { sendCartReminders } from '../server/carts.js';
import { siteOrigin } from '../server/links.js';
import { isMissingTable } from '../server/operators.js';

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

/** Runs one step. A failure is logged and reported, and never stops the other step. */
const run = (step) =>
  step.catch((err) => {
    console.error('/api/cron error:', err);
    return { failed: isMissingTable(err) ? 'database needs an update' : 'error', detail: String(err?.message || err).slice(0, 140) };
  });

export async function GET(request) {
  if (process.env.VERCEL_ENV === 'preview') return Response.json({ ok: true, skipped: 'preview' }); // only the live site sends reminders
  const origin = siteOrigin(request);
  try {
    if (!(await takeTurn())) return Response.json({ ok: true, skipped: 'ran recently' });
    const payments = await run(catchMissedPayments(origin));
    const reminders = await run(sendCartReminders(origin));
    const holds = await run(captureExpiringHolds());
    // The Carts tab shows this note to admins
    const note = [
      payments.failed && `payment check failed: ${payments.detail}`,
      holds.failed && `payment check failed: ${holds.detail || 'hold not captured'}`,
      reminders.failed ? `reminders failed: ${reminders.detail}` : reminders.skipped || `${reminders.sent} sent`
    ].filter(Boolean).join(' • ');
    await supabase.from('catalog').update({ updated_by: note }).eq('id', 'cron');
    const ok = !payments.failed && !reminders.failed && !holds.failed;
    return Response.json({
      ok,
      payments: payments.failed || { checked: payments.checked, fixed: payments.fixed?.length || 0 },
      reminders: reminders.failed || { sent: reminders.sent, ...(reminders.skipped ? { skipped: reminders.skipped } : {}) },
      holds: holds.failed ? 'failed' : { checked: holds.checked, captured: holds.captured.length }
    }, { status: ok ? 200 : 500 });
  } catch (err) {
    console.error('/api/cron error:', err);
    return Response.json({ ok: false, error: 'Scheduled job failed' }, { status: 500 });
  }
}
