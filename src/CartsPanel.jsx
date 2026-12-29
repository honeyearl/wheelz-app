// CARTS: guests who reached payment but never paid (last 14 days)
import React, { useState } from 'react';
import { bookedAt, formatPhone } from './Manifests.jsx';
import { card, Empty, Chip, plainBtn } from './ui.jsx';

function status(c) {
  if (c.reminderSentAt) return ['ok', `Emailed ${bookedAt(c.reminderSentAt)}`];
  if (c.paymentStatus === 'payment_failed') return ['bad', 'Card declined'];
  return ['muted', 'Not emailed'];
}

function Offer({ cart, busy, onSend }) {
  const [percent, setPercent] = useState(10);
  return (
    <form onSubmit={(e) => { e.preventDefault(); onSend(cart, Number(percent)); }} className="flex items-center gap-2 text-xs">
      <input type="number" required min="1" max="100" step="1" aria-label={`Percent off for ${cart.guestName}`} value={percent} onChange={(e) => setPercent(e.target.value)} className="w-16 px-2 py-2 rounded-xl border border-[#D9D9DB] bg-white text-sm tabular-nums" />
      <span>% off</span>
      <button type="submit" disabled={busy} className={plainBtn}>{busy ? 'Sending…' : 'Send offer'}</button>
    </form>
  );
}

export default function CartsPanel({ carts, reminders, busyKey, onSend }) {
  return (
    <div className="space-y-4">
      {reminders && <div className="text-xs text-[#636368]">Auto reminders last ran {bookedAt(reminders.at)}{reminders.note ? ` • ${reminders.note}` : ''}</div>}
      {!carts.length && <Empty>No open carts.</Empty>}
      {carts.map((c) => {
        const [tone, text] = status(c);
        return (
          <div key={c.id} className={`${card} flex flex-wrap items-center justify-between gap-3`}>
            <div className="text-xs space-y-0.5 min-w-0">
              <div className="text-sm font-semibold">{c.guestName} <span className="font-normal text-[#636368]">× {c.quantity}</span> <span className="tabular-nums">${c.totalAmount.toFixed(2)}</span></div>
              <div>{c.title} • {c.scheduleSummary}</div>
              <div className="text-[#636368] break-words">
                <a href={`mailto:${c.guestEmail}`} className="underline">{c.guestEmail}</a>
                {c.guestPhone && <> • <a href={`tel:${c.guestPhone}`} className="underline">{formatPhone(c.guestPhone)}</a></>}
                {' '}• {bookedAt(c.createdAt)}
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <Chip tone={tone}>{text}</Chip>
              <Offer cart={c} busy={busyKey === `offer-${c.id}`} onSend={onSend} />
            </div>
          </div>
        );
      })}
    </div>
  );
}
