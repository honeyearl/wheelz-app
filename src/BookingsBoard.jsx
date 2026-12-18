// Operator Portal → Bookings tab: search, status filters, and a day/week manifest.
import React, { useMemo, useState } from 'react';
import { CashDueBar } from './WaiverModals.jsx';

const TZ = 'America/Puerto_Rico';
const prDate = (d = new Date()) => new Intl.DateTimeFormat('en-CA', { timeZone: TZ }).format(d); // YYYY-MM-DD
const addDays = (ymd, n) => {
  const d = new Date(`${ymd}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};
const weekStart = (ymd) => addDays(ymd, -((new Date(`${ymd}T12:00:00Z`).getUTCDay() + 6) % 7)); // Monday
const dayLabel = (ymd, opts = { weekday: 'long', month: 'short', day: 'numeric' }) =>
  new Date(`${ymd}T12:00:00Z`).toLocaleDateString('en-US', { ...opts, timeZone: 'UTC' });
const minutes = (t) => {
  const m = /^(\d{1,2}):(\d{2})\s*(AM|PM)$/i.exec(String(t || '').trim());
  if (!m) return -1; // "All day" first
  return ((Number(m[1]) % 12) + (m[3].toUpperCase() === 'PM' ? 12 : 0)) * 60 + Number(m[2]);
};
const bookedAt = (iso) =>
  iso ? new Date(iso).toLocaleString('en-US', { timeZone: TZ, month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' }) : '';

/** Every moment a booking needs staff: one stop for a tour, two legs for the combo, pickup + return for rentals. */
function serviceStops(b) {
  if (b.leg1Date || b.leg2Date) {
    return [
      b.leg1Date && { date: b.leg1Date, time: b.leg1Time, label: 'Cataño leg' },
      b.leg2Date && { date: b.leg2Date, time: b.leg2Time, label: 'Old San Juan leg' }
    ].filter(Boolean);
  }
  if (b.dropoffDate) {
    return [
      { date: b.date, time: b.time, label: 'Pickup' },
      { date: b.dropoffDate, time: b.dropoffTime, label: 'Return' }
    ];
  }
  return [{ date: b.date, time: b.time || 'All day', label: '' }];
}
const firstDate = (b) => serviceStops(b)[0]?.date || b.date || '';
const lastDate = (b) => serviceStops(b).slice(-1)[0]?.date || b.date || '';

const statusOf = (b) =>
  b.paymentStatus === 'refunded' ? 'Refunded'
  : b.paymentStatus === 'canceled' ? 'Canceled'
  : b.paymentStatus === 'cash_due' ? 'Cash • due'
  : b.paymentMethod === 'cash' ? 'Cash • paid'
  : b.amountRefunded > 0 ? `Card • paid (refunded $${b.amountRefunded.toFixed(2)})`
  : 'Card • paid';

const pill = 'text-[11px] font-bold px-2.5 py-0.5 rounded-full';
const segBtn = (on) => `px-3.5 py-1.5 rounded-full text-xs font-bold cursor-pointer ${on ? 'bg-[#FEC008] text-[#3D3D40]' : 'text-[#636368]'}`;

function matches(b, q) {
  if (!q) return true;
  const digits = q.replace(/\D/g, '');
  const hay = [b.id, b.guestName, b.guestEmail, b.partnerCode, b.affiliateId, b.title].join(' ').toLowerCase();
  return hay.includes(q.toLowerCase()) || (digits.length >= 3 && String(b.guestPhone || '').replace(/\D/g, '').includes(digits));
}

function BookingCard({ b, checkinId, clearCheckin, onOpenWaivers, portalBusy, onCollectCash, onCancelCash }) {
  const waivers = b.waivers || [];
  const signed = waivers.length;
  const verified = waivers.filter((w) => w.dockVerifiedAt).length;
  const isCheckin = b.id === checkinId;
  const closed = b.paymentStatus === 'canceled' || b.paymentStatus === 'refunded';
  const details = [b.createdAt && `Booked ${bookedAt(b.createdAt)}`, b.bookedDevice, b.bookedLocation].filter(Boolean).join(' • ');
  return (
    <div
      className={`bg-white p-4 rounded-2xl border-2 flex flex-col sm:flex-row sm:items-center justify-between gap-4 ${
        isCheckin ? 'border-[#F96015] shadow-md' : 'border-[#ECECEC]'
      } ${closed ? 'opacity-70' : ''}`}
    >
      <div className="space-y-1.5 min-w-0">
        <div className="flex flex-wrap items-center gap-2">
          {isCheckin && (
            <span className={`${pill} bg-[#F96015] text-white`}>
              Scanned check-in{' '}
              <button type="button" onClick={clearCheckin} className="ml-1 cursor-pointer" aria-label="Clear check-in">
                ✕
              </button>
            </span>
          )}
          <span className="font-mono text-xs font-bold px-2 py-0.5 rounded bg-[#F6F6F6] border border-[#ECECEC]">{b.id}</span>
          <span className={`${pill} bg-[#FDEDEB] text-[#F96015]`}>{b.affiliateId}</span>
          {closed ? (
            <span className={`${pill} bg-[#FDEDEB] text-[#D9251C]`}>{statusOf(b)}{b.canceledBy ? ` by ${b.canceledBy}` : ''}</span>
          ) : (
            <>
              <span
                className={`${pill} border ${
                  signed >= b.quantity ? 'bg-[#F3F8E6] text-[#3D3D40] border-[#D9E8B0]' : 'bg-[#F6F6F6] text-[#636368] border-[#ECECEC]'
                }`}
              >
                Waivers {signed}/{b.quantity}
              </span>
              {signed > 0 && (
                <span className={`${pill} ${verified >= b.quantity ? 'bg-[#5F7F16] text-white' : 'bg-[#F6F6F6] text-[#636368] border border-[#ECECEC]'}`}>
                  Dock verified {verified}/{b.quantity}
                </span>
              )}
            </>
          )}
        </div>
        <div className="font-bold text-sm">
          {b.guestName}{' '}
          <span className="font-normal text-xs text-[#636368] break-all">
            ({b.guestEmail}
            {b.guestPhone ? ` • ${b.guestPhone}` : ''})
          </span>
        </div>
        <div className="text-xs text-[#636368] tabular-nums">
          <strong>{b.title}</strong> • {b.scheduleSummary} • Qty: {b.quantity}
        </div>
        {details && <div className="text-[11px] text-[#636368]">{details}</div>}
        {!closed && <CashDueBar booking={b} compact busy={portalBusy === `cash-${b.id}`} onCollect={onCollectCash} onCancel={onCancelCash} />}
      </div>

      <div className="flex flex-wrap sm:flex-col items-end justify-between gap-2 shrink-0">
        <div className="font-display text-lg font-bold text-[#3D3D40] tabular-nums">${b.totalAmount.toFixed(2)}</div>
        <span className="text-[10px] font-bold uppercase tracking-wider text-[#636368]">{statusOf(b)}</span>
        {!closed && (
          <button
            type="button"
            onClick={() => onOpenWaivers(b.id)}
            className="px-3 py-1.5 rounded-full border border-[#D9D9DB] bg-[#F6F6F6] hover:border-[#FEC008] text-[11px] font-bold text-[#3D3D40] cursor-pointer"
          >
            {signed > 0 ? 'View IDs & Waivers' : 'Waivers & Check-in'}
          </button>
        )}
      </div>
    </div>
  );
}

/** Groups the stops on one date: time → experience → bookings */
function slotsForDay(bookings, ymd) {
  const groups = new Map();
  for (const b of bookings) {
    for (const s of serviceStops(b)) {
      if (s.date !== ymd) continue;
      const key = `${String(minutes(s.time)).padStart(5, '0')}|${b.title}|${s.label}`;
      if (!groups.has(key)) groups.set(key, { time: s.time || 'All day', title: b.title, label: s.label, offeringId: b.offeringId, rows: [] });
      groups.get(key).rows.push(b);
    }
  }
  return [...groups.entries()].sort(([a], [z]) => a.localeCompare(z)).map(([, g]) => ({ ...g, guests: g.rows.reduce((n, b) => n + b.quantity, 0) }));
}

function printManifest(ymd, slots) {
  const esc = (v) => String(v ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
  const body = slots
    .map(
      (g) => `<h2>${esc(g.time)} — ${esc(g.title)}${g.label ? ` (${esc(g.label)})` : ''} • ${g.guests} guest(s)</h2>
      <table><tr><th>✓</th><th>Booking</th><th>Guest</th><th>Phone</th><th>Qty</th><th>Waivers</th><th>Payment</th></tr>
      ${g.rows
        .map(
          (b) => `<tr><td class="box"></td><td>${esc(b.id)}</td><td>${esc(b.guestName)}</td><td>${esc(b.guestPhone)}</td><td>${b.quantity}</td>
          <td>${(b.waivers || []).length}/${b.quantity}</td><td>${esc(b.paymentStatus === 'cash_due' ? `CASH DUE $${b.totalAmount.toFixed(2)}` : statusOf(b))}</td></tr>`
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

function DayManifest({ bookings, day, capacityFor, onOpenWaivers }) {
  const slots = useMemo(() => slotsForDay(bookings, day), [bookings, day]);
  const guests = slots.reduce((n, g) => n + g.guests, 0);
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
        const cap = g.label === 'Pickup' || g.label === 'Return' ? null : capacityFor(g.offeringId, g.label);
        return (
          <div key={`${g.time}${g.title}${g.label}`} className="bg-white rounded-2xl border-2 border-[#ECECEC] overflow-hidden">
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
                return (
                  <div key={b.id} className="px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div className="min-w-0">
                      <span className="font-bold text-sm">{b.guestName}</span> <span className="text-[#636368]">× {b.quantity}</span>
                      <div className="text-[#636368]">
                        <span className="font-mono">{b.id}</span>
                        {b.guestPhone ? ` • ${b.guestPhone}` : ''}
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      {b.paymentStatus === 'cash_due' && <span className={`${pill} bg-[#FEC008] text-[#3D3D40]`}>Cash due ${b.totalAmount.toFixed(2)}</span>}
                      <span className={`${pill} ${signed >= b.quantity ? 'bg-[#F3F8E6] text-[#3D3D40]' : 'bg-[#FDEDEB] text-[#D9251C]'}`}>
                        Waivers {signed}/{b.quantity}
                      </span>
                      {verified >= b.quantity && <span className={`${pill} bg-[#5F7F16] text-white`}>Checked in</span>}
                      <button
                        type="button"
                        onClick={() => onOpenWaivers(b.id)}
                        className="px-3 py-1 rounded-full border border-[#D9D9DB] bg-[#F6F6F6] hover:border-[#FEC008] text-[11px] font-bold cursor-pointer"
                      >
                        Check-in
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

function WeekManifest({ bookings, start, onPickDay, today }) {
  const days = Array.from({ length: 7 }, (_, i) => addDays(start, i));
  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
      {days.map((d) => {
        const slots = slotsForDay(bookings, d);
        const guests = slots.reduce((n, g) => n + g.guests, 0);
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
                <div key={`${g.time}${g.title}${g.label}`} className="text-[11px] flex justify-between gap-2">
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

export default function BookingsBoard({ bookings, closedBookings = [], offerings = [], checkinId, clearCheckin, onOpenWaivers, portalBusy, onCollectCash, onCancelCash, loading }) {
  const today = prDate();
  const [view, setView] = useState('list'); // list | day | week
  const [filter, setFilter] = useState('upcoming'); // upcoming | past | closed | all
  const [query, setQuery] = useState('');
  const [day, setDay] = useState(today);

  const capacityFor = (offeringId, label) => {
    const o = offerings.find((x) => x.id === offeringId);
    if (o?.type === 'multi_leg_bundle') {
      const leg = offerings.find((x) => x.id === (label === 'Old San Juan leg' ? 'tour-osj' : 'tour-catano'));
      return leg?.maxCapacityPerSlot || null;
    }
    return o?.maxCapacityPerSlot || null;
  };

  const q = query.trim();
  const list = useMemo(() => {
    const pool = q || filter === 'all' ? [...bookings, ...closedBookings] : filter === 'closed' ? closedBookings : bookings;
    const picked = pool.filter((b) => {
      if (!matches(b, q)) return false;
      if (q || filter === 'all' || filter === 'closed') return true;
      return filter === 'upcoming' ? lastDate(b) >= today : lastDate(b) < today;
    });
    const asc = filter === 'upcoming' && !q;
    picked.sort((a, z) => {
      if (a.id === checkinId) return -1;
      if (z.id === checkinId) return 1;
      const k = firstDate(a).localeCompare(firstDate(z)) || minutes(serviceStops(a)[0]?.time) - minutes(serviceStops(z)[0]?.time);
      return asc ? k : -k;
    });
    return picked;
  }, [bookings, closedBookings, filter, q, today, checkinId]);

  const counts = {
    upcoming: bookings.filter((b) => lastDate(b) >= today).length,
    past: bookings.filter((b) => lastDate(b) < today).length,
    closed: closedBookings.length,
    all: bookings.length + closedBookings.length
  };
  const showList = view === 'list' || q;

  return (
    <div className="space-y-3">
      <div className="flex flex-col sm:flex-row sm:items-center gap-2">
        <div className="relative flex-1">
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search name, email, phone or booking ID"
            aria-label="Search bookings"
            className="w-full pl-3.5 pr-3 py-2 rounded-full border border-[#D9D9DB] bg-white text-sm focus:outline-none focus:border-[#FEC008]"
          />
        </div>
        <div className="flex gap-1 bg-white p-1 rounded-full border border-[#ECECEC] self-start">
          {[
            ['list', 'List'],
            ['day', 'Day'],
            ['week', 'Week']
          ].map(([k, label]) => (
            <button key={k} type="button" onClick={() => { setView(k); setQuery(''); }} className={segBtn(view === k && !q)}>
              {label}
            </button>
          ))}
        </div>
      </div>

      {showList && !q && (
        <div className="flex flex-wrap gap-1.5">
          {[
            ['upcoming', 'Upcoming'],
            ['past', 'Past'],
            ['closed', 'Canceled & refunded'],
            ['all', 'All']
          ].map(([k, label]) => (
            <button
              key={k}
              type="button"
              onClick={() => setFilter(k)}
              className={`px-3 py-1 rounded-full text-[11px] font-bold border cursor-pointer ${
                filter === k ? 'bg-[#3D3D40] text-white border-[#3D3D40]' : 'bg-white text-[#636368] border-[#D9D9DB]'
              }`}
            >
              {label} ({counts[k]})
            </button>
          ))}
        </div>
      )}

      {!showList && (
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" onClick={() => setDay(addDays(day, view === 'week' ? -7 : -1))} className="px-3 py-1 rounded-full border border-[#D9D9DB] bg-white text-xs font-bold cursor-pointer" aria-label="Previous">
            ‹
          </button>
          <input type="date" value={day} onChange={(e) => e.target.value && setDay(e.target.value)} className="px-3 py-1 rounded-full border border-[#D9D9DB] bg-white text-xs" aria-label="Pick a date" />
          <button type="button" onClick={() => setDay(addDays(day, view === 'week' ? 7 : 1))} className="px-3 py-1 rounded-full border border-[#D9D9DB] bg-white text-xs font-bold cursor-pointer" aria-label="Next">
            ›
          </button>
          {day !== today && (
            <button type="button" onClick={() => setDay(today)} className="px-3 py-1 rounded-full text-[11px] font-bold text-[#F96015] cursor-pointer">
              Today
            </button>
          )}
          {view === 'week' && <span className="text-[11px] text-[#636368]">Week of {dayLabel(weekStart(day), { month: 'short', day: 'numeric' })}. Tap a day for its manifest.</span>}
        </div>
      )}

      {showList ? (
        <div className="space-y-2.5">
          {q && <div className="text-[11px] text-[#636368]">{list.length} match{list.length === 1 ? '' : 'es'} for “{q}” (all dates and statuses)</div>}
          {list.length === 0 && !loading && (
            <div className="p-6 rounded-2xl border border-dashed border-[#D9D9DB] text-center text-xs text-[#636368]">
              {q ? 'No bookings match your search.' : 'No bookings here yet.'}
            </div>
          )}
          {list.map((b) => (
            <BookingCard
              key={b.id}
              b={b}
              checkinId={checkinId}
              clearCheckin={clearCheckin}
              onOpenWaivers={onOpenWaivers}
              portalBusy={portalBusy}
              onCollectCash={onCollectCash}
              onCancelCash={onCancelCash}
            />
          ))}
        </div>
      ) : view === 'day' ? (
        <DayManifest bookings={bookings} day={day} capacityFor={capacityFor} onOpenWaivers={onOpenWaivers} />
      ) : (
        <WeekManifest bookings={bookings} start={weekStart(day)} today={today} onPickDay={(d) => { setDay(d); setView('day'); }} />
      )}
    </div>
  );
}
