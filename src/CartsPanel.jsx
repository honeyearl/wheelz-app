// ABANDONED CARTS: guests who reached payment but never paid (last 14 days)
import React from 'react';
import { bookedAt } from './Manifests.jsx';
import { card, Empty, Chip } from './ui.jsx';

function reminderStatus(c) {
  if (c.reminderSentAt) return ['ok', `Reminder sent ${bookedAt(c.reminderSentAt)}`];
  if (c.paymentStatus === 'payment_failed') return ['bad', 'Card declined'];
  return ['muted', 'No reminder sent'];
}

export default function CartsPanel({ carts }) {
  return (
    <div className="space-y-4">
      <p className="text-xs text-[#636368] max-w-2xl">
        Guests who entered their details and reached payment, but did not pay, in the last 14 days. Each guest gets one reminder email with a personal 10% code that lasts 7 days.
      </p>
      {!carts.length && <Empty>No abandoned carts right now.</Empty>}
      {carts.map((c) => {
        const [tone, text] = reminderStatus(c);
        return (
          <div key={c.id} className={`${card} flex flex-wrap items-center justify-between gap-3`}>
            <div className="text-xs space-y-0.5 min-w-0">
              <div className="text-sm font-semibold">{c.guestName} <span className="font-normal text-[#636368]">× {c.quantity}</span></div>
              <div>{c.title} • {c.scheduleSummary}</div>
              <div className="text-[#636368] break-words">
                <a href={`mailto:${c.guestEmail}`} className="underline">{c.guestEmail}</a>
                {c.guestPhone && <> • <a href={`tel:${c.guestPhone}`} className="underline">{c.guestPhone}</a></>}
                {' '}• started {bookedAt(c.createdAt)}
              </div>
            </div>
            <div className="flex items-center gap-3">
              <Chip tone={tone}>{text}</Chip>
              <span className="text-sm font-semibold tabular-nums">${c.totalAmount.toFixed(2)}</span>
            </div>
          </div>
        );
      })}
    </div>
  );
}
