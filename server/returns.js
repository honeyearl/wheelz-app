// Scooters coming back, and security deposits.
import crypto from 'node:crypto';
import { supabase } from './clients.js';
import { loadFor } from './cancellations.js';
import { returnMoney, moneyReturned } from './holds.js';
import { loadFleet } from './fleet.js';
import { todayInPR } from './partners.js';
import { sendCancellationEmails } from './emails.js';
import { WAIVER_BUCKET, parseImageDataUrl } from './waivers.js';
import { depositHeld } from '../shared/pricing.js';
import { getCatalog } from './catalog.js';
import { lateQuote, chargeLate } from './late.js';
import { lateCharge, lateMinutes } from '../shared/late.js';
import { actor } from './actor.js';

const round2 = (n) => Math.round(n * 100) / 100;
const text = (v, max = 500) => String(v ?? '').trim().slice(0, max) || null;
const MAX_PHOTOS = 6;

/** Return records by booking, with 1-hour private links to the photos. */
export async function returnsFor(bookingIds) {
  if (!bookingIds.length) return {};
  const { data, error } = await supabase.from('booking_returns').select('*').in('booking_id', bookingIds);
  if (error) throw error;
  const paths = data.flatMap((r) => r.photo_paths || []);
  const urls = {};
  if (paths.length) {
    const { data: signed } = await supabase.storage.from(WAIVER_BUCKET).createSignedUrls(paths, 3600);
    for (const s of signed || []) if (s.signedUrl) urls[s.path] = s.signedUrl;
  }
  return Object.fromEntries(
    data.map((r) => [r.booking_id, { by: r.returned_by, scooters: r.scooters || [], note: r.note, photos: (r.photo_paths || []).map((p) => urls[p]).filter(Boolean) }])
  );
}

export const returnActions = {
  /** Records the scooters handed back. Damaged ones go to maintenance. */
  async recordReturn(user, body) {
    const b = await loadFor(user, body.bookingId);
    if (!b) return { status: 404, error: 'Booking not found' };
    if (!['paid', 'cash_due'].includes(b.payment_status)) return { status: 409, error: 'This booking is no longer active.' };
    if (b.returned_at) return { status: 409, error: 'This return was already recorded. Refresh the page.' };
    // Late charge, when staff chose to apply one: checked before anything is saved
    const lateAsked = Math.floor(Number(body.lateMinutes) || 0);
    if (lateAsked > 0) {
      if (b.late_at) return { status: 409, error: 'A late charge was already recorded for this booking.' };
      if (!lateCharge(lateQuote(b, (await getCatalog()).offerings), lateAsked)) return { status: 400, error: 'No late charge applies to this booking.' };
      if (lateAsked > lateMinutes(b) + 1) return { status: 400, error: 'This return is not that late. Refresh the page.' };
    }

    const fleet = await loadFleet(user.operatorCode);
    const scooters = [];
    for (const s of (Array.isArray(body.scooters) ? body.scooters : []).slice(0, 50)) {
      const id = String(s.id || '').trim().toUpperCase().slice(0, 20);
      if (!id) continue;
      if (scooters.some((x) => x.id === id)) return { status: 400, error: `Scooter ${id} is listed twice.` };
      const battery = s.battery === '' || s.battery == null ? null : Number(s.battery);
      if (battery !== null && !(battery >= 0 && battery <= 100)) return { status: 400, error: 'Battery must be from 0 to 100.' };
      scooters.push({ id, battery, damaged: Boolean(s.damaged) });
    }
    const note = text(body.note);
    if (scooters.some((s) => s.damaged) && !note) return { status: 400, error: 'Describe the damage.' };
    const photos = (Array.isArray(body.photos) ? body.photos : []).slice(0, MAX_PHOTOS).map((p) => parseImageDataUrl(p, { maxBytes: 1500000 }));
    if (photos.includes(null)) return { status: 400, error: 'One of the photos could not be read. Take it again.' };

    // One return per booking: the first person to save wins
    const row = { booking_id: b.id, returned_by: actor(user), scooters, note, photo_paths: [] };
    const { error } = await supabase.from('booking_returns').insert(row);
    if (error?.code === '23505') return { status: 409, error: 'This return was already recorded. Refresh the page.' };
    if (error) throw error;
    const returnedAt = new Date().toISOString();
    const { error: bookingError } = await supabase.from('bookings').update({ returned_at: returnedAt }).eq('id', b.id);
    if (bookingError) {
      await supabase.from('booking_returns').delete().eq('booking_id', b.id);
      throw bookingError;
    }

    const bucket = supabase.storage.from(WAIVER_BUCKET);
    const paths = [];
    for (const photo of photos) {
      const path = `returns/${b.id}/${crypto.randomUUID()}.${photo.ext}`;
      const { error: uploadError } = await bucket.upload(path, photo.buffer, { contentType: photo.contentType });
      if (uploadError) console.error(`Return photo failed for ${b.id}:`, uploadError.message);
      else paths.push(path);
    }
    if (paths.length) await supabase.from('booking_returns').update({ photo_paths: paths }).eq('booking_id', b.id);

    for (const s of scooters.filter((x) => x.damaged && fleet.some((f) => f.id === x.id))) {
      await supabase.from('fleet').update({ status: 'maintenance' }).eq('id', s.id);
      await supabase.from('fleet_log').insert({ scooter_id: s.id, done_on: todayInPR(), kind: 'Damage', note: `${b.id}: ${note}`.slice(0, 500), cost: 0, logged_by: actor(user) });
    }
    const late = lateAsked > 0
      ? await chargeLate(user, b, lateAsked, returnedAt).catch((err) => {
          console.error(`Late charge failed for ${b.id}:`, err);
          return { lateFailed: 'The return was saved, but the late charge was not. Keep it from the deposit or collect it in cash.' };
        })
      : {};
    return {
      patch: { id: b.id, returnedAt, returnInfo: (await returnsFor([b.id]))[b.id], ...(late.late ? { late: late.late } : {}) },
      fleet: await loadFleet(user.operatorCode),
      photosFailed: photos.length - paths.length,
      lateFailed: late.lateFailed || null
    };
  },

  /** Gives back all, part or none of the security deposit. The booking stays active. */
  async settleDeposit(user, body) {
    const b = await loadFor(user, body.bookingId);
    if (!b) return { status: 404, error: 'Booking not found' };
    if (b.payment_status !== 'paid') return { status: 409, error: 'This booking has no payment to refund.' };
    if (b.deposit_returned_at) return { status: 409, error: 'This deposit was already settled.' };
    const before = Number(b.amount_refunded || 0);
    const held = depositHeld({ paid: true, deposit: Number(b.refundable_fees_total || 0), refunded: before });
    const amount = Number(body.amount);
    if (!held) return { status: 409, error: 'There is no deposit left to return.' };
    if (body.amount === '' || body.amount == null || !(amount >= 0) || Math.abs(round2(amount) - amount) > 1e-9) return { status: 400, error: 'Enter a valid amount.' };
    // A late charge taken from the deposit stays back
    const reserved = b.late_at && b.late ? Math.min(held, Number(b.late.deposit || 0)) : 0;
    const most = round2(held - reserved);
    if (amount > most + 0.009) return { status: 400, error: `The most you can return is $${most.toFixed(2)}.` };
    const reason = text(body.reason) || (reserved > 0 && Math.abs(most - amount) < 0.005 ? `Late return: ${b.late.billed} min` : null);
    if (amount < held && !reason) return { status: 400, error: 'Enter the reason for keeping part of the deposit.' };
    const isCard = b.payment_method !== 'cash';
    if (isCard && amount > 0 && !b.payment_intent_id) return { status: 409, error: 'No Stripe payment is linked to this booking.' };

    // 1. Record it first, so nobody can return it twice and the Stripe webhook stays quiet
    const total = round2(before + amount);
    const { data: saved, error } = await supabase
      .from('bookings')
      .update({ amount_refunded: total, deposit_returned: amount, deposit_returned_at: new Date().toISOString(), deposit_returned_by: actor(user), deposit_note: reason })
      .eq('id', b.id).eq('payment_status', 'paid').eq('amount_refunded', before).is('deposit_returned_at', null)
      .select().maybeSingle();
    if (error) throw error;
    if (!saved) return { status: 409, error: 'This booking was just changed by someone else. Refresh the page.' };

    // 2. Release the hold (or refund the card). If Stripe says no, put everything back.
    let released = false;
    if (isCard && b.payment_intent_id) {
      try {
        released = (await returnMoney(b, { refund: amount, totalRefunded: total, key: `deposit-${b.id}-${saved.deposit_returned_at}`, metadata: { bookingId: b.id, deposit: 'true', by: actor(user) } })) === 'released';
      } catch (err) {
        console.error(`Deposit refund failed for ${b.id}:`, err);
        const done = await moneyReturned(b, total);
        if (done === null) return { status: 502, error: 'Stripe did not answer. Check this payment in Stripe before trying again.' };
        if (!done) {
          await supabase.from('bookings').update({ amount_refunded: before, deposit_returned: null, deposit_returned_at: null, deposit_returned_by: null, deposit_note: null }).eq('id', b.id);
          return { status: 502, error: `Stripe could not refund the deposit. ${err.message || ''}`.trim() };
        }
      }
    }
    if (amount > 0) {
      await sendCancellationEmails(saved, { kind: 'partial_refund', refundAmount: amount, totalRefunded: total, by: actor(user), reason: reason || 'Security deposit', released })
        .catch((e) => console.error('Deposit email failed:', e));
    }
    return { patch: { id: b.id, amountRefunded: total, depositHeld: 0, depositReturned: amount, depositSettledAt: saved.deposit_returned_at, depositSettledBy: actor(user), depositNote: reason } };
  }
};
