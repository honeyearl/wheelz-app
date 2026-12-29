// Operator Portal → Bookings tab: day and week manifests (who to expect, and when).
import React, { useMemo } from 'react';
import { moneyBack } from '../shared/pricing.js';

const TZ = 'America/Puerto_Rico';
export const prDate = (d = new Date()) => new Intl.DateTimeFormat('en-CA', { timeZone: TZ }).format(d); // YYYY-MM-DD
export const addDays = (ymd, n) => {
  const d = new Date(`${ymd}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};
export const weekStart = (ymd) => addDays(ymd, -((new Date(`${ymd}T12:00:00Z`).getUTCDay() + 6) % 7)); // Monday
export const dayLabel = (ymd, opts = { weekday: 'long', month: 'short', day: 'numeric' }) =>
  new Date(`${ymd}T12:00:00Z`).toLocaleDateString('en-US', { ...opts, timeZone: 'UTC' });
const minutes = (t) => {
  const m = /^(\d{1,2}):(\d{2})\s*(AM|PM)$/i.exec(String(t || '').trim());
  if (!m) return -1; // "All day" first
  return ((Number(m[1]) % 12) + (m[3].toUpperCase() === 'PM' ? 12 : 0)) * 60 + Number(m[2]);
};
export const bookedAt = (iso) =>
  iso ? new Date(iso).toLocaleString('en-US', { timeZone: TZ, month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' }) : '';

/** Every moment a booking needs staff: one stop for a tour, two legs for the combo, pickup + return for rentals (one stop with both times when the rental is back the same day). */
function serviceStops(b) {
  if (b.leg1Date || b.leg2Date) {
    return [
      b.leg1Date && { date: b.leg1Date, time: b.leg1Time, label: 'Cataño leg' },
      b.leg2Date && { date: b.leg2Date, time: b.leg2Time, label: 'Old San Juan leg' }
    ].filter(Boolean);
  }
  if (b.dropoffDate) {
    if (b.dropoffDate === b.date) return [{ date: b.date, time: b.time, until: b.dropoffTime, label: 'Pickup – Return' }];
    return [
      { date: b.date, time: b.time, label: 'Pickup' },
      { date: b.dropoffDate, time: b.dropoffTime, label: 'Return' }
    ];
  }
  return [{ date: b.date, time: b.time || 'All day', label: '' }];
}
/** Bookings that need staff on any day from `from` to `to` (YYYY-MM-DD), each once. */
export const bookingsBetween = (bookings, from, to) => bookings.filter((b) => serviceStops(b).some((s) => s.date >= from && s.date <= to));
const backLabel = ({ deposit, refunded }) => [deposit > 0 && `deposit returned $${deposit.toFixed(2)}`, refunded > 0 && `refunded $${refunded.toFixed(2)}`].filter(Boolean).join(', ');
export const statusOf = (b) =>
  b.paymentStatus === 'refunded' ? 'Refunded'
  : b.paymentStatus === 'canceled' ? 'Canceled'
  : b.paymentStatus === 'cash_due' ? 'Cash • due'
  : b.paymentMethod === 'cash' ? 'Cash • paid'
  : b.amountRefunded > 0 ? `Card • paid (${backLabel(moneyBack(b))})`
  : 'Card • paid';

/** (860) 910-6675 for US numbers; anything else is shown as typed. */
export const formatPhone = (v) => {
  const raw = String(v || '').trim();
  const d = raw.replace(/\D/g, '');
  const ten = d.length === 11 && d[0] === '1' ? d.slice(1) : d;
  return ten.length === 10 ? `(${ten.slice(0, 3)}) ${ten.slice(3, 6)}-${ten.slice(6)}` : raw;
};
/** Money taken on a booking, after refunds, by how it was paid. A late charge can be paid in cash on a card booking. */
export const collectedOf = (b) => {
  const paid = b.paidAt ? Number(b.totalAmount || 0) - Number(b.amountRefunded || 0) : 0;
  const isCash = b.paymentMethod === 'cash';
  return { card: (isCash ? 0 : paid) + Number(b.late?.card || 0), cash: (isCash ? paid : 0) + Number(b.late?.cash || 0) };
};
/** 'Card paid $74.75', 'Cash paid $40.00', or both; '' when nothing was taken. */
export const paidLabel = (b) => {
  const { card, cash } = collectedOf(b);
  if (card > 0 && cash > 0) return `Card paid $${card.toFixed(2)} + cash $${cash.toFixed(2)}`;
  return card > 0 ? `Card paid $${card.toFixed(2)}` : cash > 0 ? `Cash paid $${cash.toFixed(2)}` : '';
};
/** The scooters are back: the rental is over. */
export const isCompleted = (b) => Boolean(b.returnedAt);

const pill = 'text-[11px] font-bold px-2.5 py-0.5 rounded-full';
const alertPill = 'text-xs font-bold px-3 py-1 rounded-full shadow-sm';
/**
 * Groups the stops on one date: time → experience → bookings. Completed rentals go last.
 * `first` (a Set of booking ids) puts those bookings on top.
 */
function slotsForDay(bookings, ymd, first = null) {
  const groups = new Map();
  for (const b of bookings) {
    for (const s of serviceStops(b)) {
      if (s.date !== ymd) continue;
      const key = `${String(minutes(s.time)).padStart(5, '0')}|${b.title}|${s.label}|${s.until || ''}`;
      if (!groups.has(key)) groups.set(key, { key, time: `${s.time || 'All day'}${s.until ? ` – ${s.until}` : ''}`, title: b.title, label: s.label, offeringId: b.offeringId, rows: [] });
      groups.get(key).rows.push(b);
    }
  }
  const rank = (b) => (first?.has(b.id) ? 0 : isCompleted(b) ? 2 : 1);
  return [...groups.entries()]
    .sort(([a], [z]) => a.localeCompare(z))
    .map(([, g]) => {
      const rows = [...g.rows].sort((a, z) => rank(a) - rank(z));
      return { ...g, rows, rank: rank(rows[0]), guests: rows.reduce((n, b) => n + b.quantity, 0) };
    })
    .sort((a, z) => a.rank - z.rank);
}
/** Guests expected across a day's stops, each booking counted once (a combo has two stops the same day). */
const guestsIn = (slots) => [...new Map(slots.flatMap((g) => g.rows).map((b) => [b.id, b.quantity])).values()].reduce((n, q) => n + q, 0);

function printManifest(ymd, slots) {
  const esc = (v) => String(v ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
  const body = slots
    .map(
      (g) => `<h2>${esc(g.time)} — ${esc(g.title)}${g.label ? ` (${esc(g.label)})` : ''} • ${g.guests} guest(s)</h2>
      <table><tr><th>✓</th><th>Booking</th><th>Guest</th><th>Phone</th><th>Qty</th><th>Waivers</th><th>Payment</th></tr>
      ${g.rows
        .map(
          (b) => `<tr><td class="box"></td><td>${esc(b.id)}</td><td>${esc(b.guestName)}</td><td>${esc(formatPhone(b.guestPhone))}</td><td>${b.quantity}${b.jumpSeats ? ` + ${b.jumpSeats} jump seat` : ''}</td>
          <td>${(b.waivers || []).length}/${b.quantity}${b.jumpSeats ? ` + ${(b.secondRiders || []).length}/${b.jumpSeats}` : ''}</td><td>${esc(b.paymentStatus === 'cash_due' ? `CASH DUE $${b.totalAmount.toFixed(2)}` : statusOf(b))}</td></tr>`
        )
        .join('')}</table>`
    )
    .join('');
  const w = window.open('', '_blank');
  if (!w) return;
  w.document.write(`<!doctype html><html><head><title>Wheelz manifest ${esc(ymd)}</title><style>
    body{font-family:Poppins,Arial,sans-serif;color:#3D3D40;margin:24px}h1{font-size:20px;margin:0 0 4px}
    h2{font-size:14px;margin:18px 0 6px;background:#FEC008;padding:6px 10px;border-radius:6px}
    table{width:100%;border-collapse:collapse;font-size:12px}th,td{text-align:left;padding:5px 6px;border-bottom:1px solid #D9D9DB}
    th{color:#636368;font-size:11px}.box{width:14px;height:14px;border:1px solid #3D3D40}
    </style></head><body><h1>Manifest • ${esc(dayLabel(ymd))}</h1>
    <div style="font-size:11px;color:#636368">Printed ${esc(new Date().toLocaleString('en-US', { timeZone: TZ }))}</div>
    ${body || '<p>No bookings this day.</p>'}<script>window.onload=()=>window.print()</script></body></html>`);
  w.document.close();
}

export function DayManifest({ bookings, day, capacityFor, onOpenWaivers, first = null }) {
  const firstKey = first ? [...first].join(',') : '';
  const slots = useMemo(() => slotsForDay(bookings, day, first), [bookings, day, firstKey]); // eslint-disable-line react-hooks/exhaustive-deps
  const guests = guestsIn(slots);
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="text-xs text-[#636368]">
          <strong className="text-[#3D3D40]">{dayLabel(day)}</strong> • {slots.length} departure{slots.length === 1 ? '' : 's'} • {guests} guest{guests === 1 ? '' : 's'}
        </div>
        <button
          type="button"
          onClick={() => printManifest(day, slots)}
          className="px-3 py-1 rounded-full border border-[#D9D9DB] bg-white text-[11px] font-bold text-[#3D3D40] hover:border-[#FEC008] cursor-pointer"
        >
          Print manifest
        </button>
      </div>
      {slots.length === 0 && (
        <div className="p-6 rounded-2xl border border-dashed border-[#D9D9DB] text-center text-xs text-[#636368]">No bookings this day.</div>
      )}
      {slots.map((g) => {
        const cap = /Pickup|Return/.test(g.label) ? null : capacityFor(g.offeringId, g.label);
        return (
          <div key={g.key} className="bg-white rounded-2xl border-2 border-[#ECECEC] overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 bg-[#FEC008]/20 border-b border-[#ECECEC]">
              <div className="text-sm font-bold">
                <span className="tabular-nums">{g.time}</span> • {g.title}
                {g.label && <span className="font-normal text-[#636368]"> ({g.label})</span>}
              </div>
              <span className={`${pill} bg-white border border-[#D9D9DB] tabular-nums`}>
                {g.guests}
                {cap ? ` / ${cap}` : ''} guest{g.guests === 1 && !cap ? '' : 's'}
              </span>
            </div>
            <div className="divide-y divide-[#ECECEC]">
              {g.rows.map((b) => {
                const signed = (b.waivers || []).length;
                const verified = (b.waivers || []).filter((w) => w.dockVerifiedAt).length;
                const seats = b.jumpSeats || 0;
                const seconds = (b.secondRiders || []).length;
                const paid = b.paymentStatus === 'cash_due' ? '' : paidLabel(b);
                return (
                  <div key={b.id} className="px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div className="min-w-0">
                      <span className="font-bold text-sm">{b.guestName}</span> <span className="text-[#636368]">× {b.quantity}{seats ? ` + ${seats} jump seat` : ''}</span>
                      <div className="text-[#636368]">
                        <span className="font-mono">{b.id}</span>
                        {b.guestPhone ? ` • ${formatPhone(b.guestPhone)}` : ''}
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      {b.paymentStatus === 'cash_due' && <span className={`${alertPill} bg-[#F96015] text-white`}>Cash due ${b.totalAmount.toFixed(2)}</span>}
                      {paid && <span className={`${pill} bg-[#F3F8E6] text-[#3D3D40] tabular-nums`}>{paid}</span>}
                      <span className={`${pill} ${signed >= b.quantity && seconds >= seats ? 'bg-[#F3F8E6] text-[#3D3D40]' : 'bg-[#FDEDEB] text-[#D9251C] border border-[#D9251C]'}`}>
                        Waivers {signed}/{b.quantity}{seats ? ` + ${seconds}/${seats}` : ''}
                      </span>
                      {isCompleted(b) ? <span className={`${pill} bg-[#3D3D40] text-white`}>Completed</span> : verified >= b.quantity && <span className={`${pill} bg-[#5F7F16] text-white`}>Checked in</span>}
                      <button
                        type="button"
                        onClick={() => onOpenWaivers(b.id)}
                        className="px-3 py-1 rounded-full border border-[#D9D9DB] bg-[#F6F6F6] hover:border-[#FEC008] text-[11px] font-bold cursor-pointer"
                      >
                        Check In & Out
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        );
      })}
    </div>
  );
}

export function WeekManifest({ bookings, start, onPickDay, today }) {
  const days = Array.from({ length: 7 }, (_, i) => addDays(start, i));
  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
      {days.map((d) => {
        const slots = slotsForDay(bookings, d);
        const guests = guestsIn(slots);
        return (
          <button
            key={d}
            type="button"
            onClick={() => onPickDay(d)}
            className={`text-left bg-white rounded-2xl border-2 p-3 hover:border-[#FEC008] cursor-pointer ${d === today ? 'border-[#FEC008]' : 'border-[#ECECEC]'}`}
          >
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold">{dayLabel(d, { weekday: 'short', month: 'short', day: 'numeric' })}</span>
              <span className="text-[11px] text-[#636368] tabular-nums">{guests} guest{guests === 1 ? '' : 's'}</span>
            </div>
            <div className="mt-2 space-y-1">
              {slots.length === 0 && <div className="text-[11px] text-[#9A9AA0]">No bookings</div>}
              {slots.map((g) => (
                <div key={g.key} className="text-[11px] flex justify-between gap-2">
                  <span className="truncate">
                    <span className="tabular-nums font-bold">{g.time}</span> {g.title}
                    {g.label ? ` (${g.label})` : ''}
                  </span>
                  <span className="tabular-nums text-[#636368] shrink-0">{g.guests}</span>
                </div>
              ))}
            </div>
          </button>
        );
      })}
    </div>
  );
}
