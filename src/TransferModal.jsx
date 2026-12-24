// TRANSFER IN: a guest who paid another operator rides with Wheelz. Price it, collect the difference, book.
import React, { useState } from 'react';
import { RENTAL_HOURS, nextPickup, pickupTimes, timesFor, toMinutes, dateOf, nowWall } from '../shared/schedule.js';
import { inputCls, plainBtn, primaryBtn, Field } from './ui.jsx';

const usd = (n) => `$${Number(n).toFixed(2)}`;

export default function TransferModal({ offerings, operators, locations, run, onClose, onDone }) {
  const rides = offerings.filter((o) => !o.operatorCode && o.mode !== 'track_only' && o.type !== 'multi_leg_bundle');
  const start = nextPickup(2);
  const [f, setF] = useState({
    from: (operators.find((o) => o.code === 'mariah') || operators[0])?.code || '', ref: '', paid: '',
    guestName: '', guestEmail: '', guestPhone: '', offeringId: rides[0]?.id || '', quantity: 1,
    date: start.date, time: start.time, endDate: start.date, endTime: '', pickup: ''
  });
  const [quote, setQuote] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const set = (patch) => { setF((prev) => ({ ...prev, ...patch })); setQuote(null); };

  const ride = rides.find((o) => o.id === f.offeringId);
  const rental = ride?.type === 'duration_rental';
  const tour = ride?.type === 'fixed_slot_activity';
  const starts = rental ? pickupTimes(f.date, 0, f.time) : tour ? timesFor(ride) : [];
  const time = starts.includes(f.time) ? f.time : starts[0] || '';
  const ends = [...new Set([...RENTAL_HOURS, time])].filter((t) => f.endDate > f.date || toMinutes(t) > toMinutes(time)).sort((a, b) => toMinutes(a) - toMinutes(b));
  const endTime = ends.includes(f.endTime) ? f.endTime : ends[Math.min(1, ends.length - 1)] || '';
  const places = (ride?.pickups || []).map((id) => locations.find((l) => l.id === id)).filter(Boolean);
  const from = operators.find((o) => o.code === f.from)?.name || '';

  const send = async (review) => {
    setBusy(true);
    setError('');
    try {
      const data = await run({
        review, from: f.from, ref: f.ref, paid: Number(f.paid || 0), guestName: f.guestName, guestEmail: f.guestEmail, guestPhone: f.guestPhone,
        offeringId: f.offeringId, quantity: Number(f.quantity), pickup: f.pickup || places[0]?.id,
        ...(rental ? { pickupDate: f.date, pickupTime: time, dropoffDate: f.endDate, dropoffTime: endTime } : { date: f.date, time })
      });
      if (review) setQuote(data.quote);
      else onDone(data);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4" role="dialog" aria-modal="true" aria-labelledby="transfer-title">
      <form onSubmit={(e) => { e.preventDefault(); send(!quote); }} className="bg-white rounded-2xl p-6 w-full max-w-lg space-y-4 max-h-[90vh] overflow-y-auto">
        <h3 id="transfer-title" className="text-lg font-semibold">Transfer in</h3>
        <div className="grid grid-cols-3 gap-3">
          <Field label="Booked with">
            <select required className={inputCls} value={f.from} onChange={(e) => set({ from: e.target.value })}>
              {operators.map((o) => <option key={o.code} value={o.code}>{o.name}</option>)}
            </select>
          </Field>
          <Field label="Order #"><input className={inputCls} maxLength={60} value={f.ref} onChange={(e) => set({ ref: e.target.value })} /></Field>
          <Field label="Paid there ($)"><input required type="number" min="0" step="0.01" inputMode="decimal" className={inputCls} value={f.paid} onChange={(e) => set({ paid: e.target.value })} /></Field>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <Field label="Guest"><input required className={inputCls} value={f.guestName} onChange={(e) => set({ guestName: e.target.value })} /></Field>
          <Field label="Email"><input required type="email" className={inputCls} value={f.guestEmail} onChange={(e) => set({ guestEmail: e.target.value })} /></Field>
          <Field label="Phone"><input type="tel" className={inputCls} value={f.guestPhone} onChange={(e) => set({ guestPhone: e.target.value })} /></Field>
        </div>
        <div className="grid grid-cols-[1fr_5rem] gap-3">
          <Field label="Ride">
            <select required className={inputCls} value={f.offeringId} onChange={(e) => set({ offeringId: e.target.value, pickup: '' })}>
              {rides.map((o) => <option key={o.id} value={o.id}>{o.titleEn}</option>)}
            </select>
          </Field>
          <Field label="Qty"><input required type="number" min="1" step="1" className={inputCls} value={f.quantity} onChange={(e) => set({ quantity: e.target.value })} /></Field>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <Field label={rental ? 'Pickup' : 'Date'}><input required type="date" min={dateOf(nowWall())} className={inputCls} value={f.date} onChange={(e) => set({ date: e.target.value, endDate: e.target.value > f.endDate ? e.target.value : f.endDate })} /></Field>
          {(rental || tour) && (
            <Field label="Time">
              <select required className={inputCls} value={time} onChange={(e) => set({ time: e.target.value })}>
                {starts.map((t) => <option key={t}>{t}</option>)}
              </select>
            </Field>
          )}
          {rental && (
            <>
              <Field label="Return"><input required type="date" min={f.date} className={inputCls} value={f.endDate} onChange={(e) => set({ endDate: e.target.value })} /></Field>
              <Field label="Time">
                <select required aria-label="Return time" className={inputCls} value={endTime} onChange={(e) => set({ endTime: e.target.value })}>
                  {ends.map((t) => <option key={t}>{t}</option>)}
                </select>
              </Field>
            </>
          )}
        </div>
        {places.length > 1 && (
          <Field label="Pickup at">
            <select className={inputCls} value={f.pickup || places[0].id} onChange={(e) => set({ pickup: e.target.value })}>
              {places.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
            </select>
          </Field>
        )}
        {quote && (
          <dl className="rounded-xl border border-[#ECECEC] divide-y divide-[#ECECEC] text-sm">
            {[[quote.title, usd(quote.total)], [`Paid to ${from}`, `-${usd(quote.credit)}`], ['Collect now', usd(quote.due)]].map(([k, v], i) => (
              <div key={k} className={`flex justify-between gap-3 px-3 py-2 ${i === 2 ? 'font-semibold' : ''}`}><dt>{k}</dt><dd className="tabular-nums">{v}</dd></div>
            ))}
          </dl>
        )}
        {error && <p className="text-xs font-semibold text-[#D9251C]">{error}</p>}
        <div className="flex justify-end gap-2">
          <button type="button" onClick={onClose} disabled={busy} className={plainBtn}>Close</button>
          <button type="submit" disabled={busy || !ride} className={primaryBtn}>{busy ? 'Working…' : quote ? (quote.due > 0 ? `Collected ${usd(quote.due)}, book` : 'Book') : 'Price'}</button>
        </div>
      </form>
    </div>
  );
}
