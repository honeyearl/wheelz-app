// Return check-in and security deposit, inside the booking's check-in window.
import React, { useEffect, useState } from 'react';
import { toJpegDataUrl } from './WaiverModals.jsx';
import { inputCls, primaryBtn, plainBtn, Field } from './ui.jsx';
import { lateCharge } from '../shared/late.js';
import { wallMs, nowWall } from '../shared/schedule.js';

const MAX_PHOTOS = 6;
const money = (n) => `$${Number(n || 0).toFixed(2)}`;
const round2 = (n) => Math.round(n * 100) / 100;
/** Whole minutes past the booked return time, kept current while the form is open. */
function useMinutesLate(b) {
  const read = () => (b.lateQuote && b.dropoffDate && b.dropoffTime ? Math.max(0, Math.floor((nowWall() - wallMs(b.dropoffDate, b.dropoffTime)) / 60000)) : 0);
  const [minutes, setMinutes] = useState(read);
  useEffect(() => {
    const timer = setInterval(() => setMinutes(read()), 30000);
    return () => clearInterval(timer);
  }, [b.id]); // eslint-disable-line react-hooks/exhaustive-deps
  return minutes;
}
const when = (iso) => new Date(iso).toLocaleString('en-US', { timeZone: 'America/Puerto_Rico', dateStyle: 'medium', timeStyle: 'short' });
const box = 'p-4 rounded-2xl border-2 border-[#ECECEC] space-y-3';
const heading = 'font-bold text-sm text-[#3D3D40]';

const readFile = (file) => new Promise((resolve, reject) => {
  const url = URL.createObjectURL(file);
  toJpegDataUrl(url, 1280, 0.75).then(resolve, reject).finally(() => URL.revokeObjectURL(url));
});

function ReturnForm({ booking, fleet, busy, onReturn, onSettle }) {
  const [scooters, setScooters] = useState(() => Array.from({ length: booking.quantity }, () => ({ id: '', battery: '', damaged: false })));
  const [note, setNote] = useState('');
  const [photos, setPhotos] = useState([]);
  const [error, setError] = useState('');
  const damaged = scooters.some((s) => s.damaged);
  // Late return: staff decide whether to charge, for no more than the minutes really late
  const minutesLate = useMinutesLate(booking);
  const [charging, setCharging] = useState(false);
  const [lateInput, setLateInput] = useState(null); // null = not edited: follows the clock
  const lateFor = lateInput === null ? minutesLate : Math.min(minutesLate, Math.max(0, Math.floor(Number(lateInput) || 0)));
  const late = charging ? lateCharge(booking.lateQuote, lateFor) : null;
  // No damage: the same tap returns the whole deposit, which also finalizes the rental charge. Damage: the deposit waits for a decision.
  const deposit = !damaged && !booking.depositSettledAt ? booking.depositHeld : 0;
  const set = (i, patch) => setScooters((prev) => prev.map((s, n) => (n === i ? { ...s, ...patch } : s)));

  const addPhotos = async (e) => {
    const files = [...e.target.files].slice(0, MAX_PHOTOS - photos.length);
    e.target.value = '';
    setError('');
    try {
      const added = await Promise.all(files.map(readFile));
      setPhotos((prev) => [...prev, ...added].slice(0, MAX_PHOTOS));
    } catch {
      setError('We could not read that photo. Take it again or use a JPG/PNG.');
    }
  };

  return (
    <form
      onSubmit={async (e) => {
        e.preventDefault();
        const saved = await onReturn({ bookingId: booking.id, scooters, note, photos, lateMinutes: late ? lateFor : 0 });
        if (!saved || saved.lateFailed || !(deposit > 0)) return; // a late charge that failed leaves the deposit open, to keep it from there
        await onSettle({ bookingId: booking.id, amount: round2(deposit - (saved.patch.late?.deposit || 0)), reason: '' });
      }}
      className={box}
    >
      <div className={heading}>Return</div>
      {scooters.map((s, i) => (
        <div key={i} className="grid grid-cols-[minmax(0,1fr)_92px_auto] gap-2 items-end">
          <Field label={`Scooter ${booking.quantity > 1 ? i + 1 : ''} *`}>
            <input required list="return-scooters" placeholder="C80-01" autoCapitalize="characters" autoComplete="off" className={`${inputCls} uppercase`} value={s.id} onChange={(e) => set(i, { id: e.target.value.toUpperCase() })} />
          </Field>
          <Field label="Battery %">
            <input type="number" inputMode="numeric" min="0" max="100" className={inputCls} value={s.battery} onChange={(e) => set(i, { battery: e.target.value })} />
          </Field>
          <label className="flex items-center gap-1.5 text-xs font-semibold cursor-pointer pb-2.5">
            <input type="checkbox" className="accent-[#D9251C]" checked={s.damaged} onChange={(e) => set(i, { damaged: e.target.checked })} />
            Damaged
          </label>
        </div>
      ))}
      <datalist id="return-scooters">{fleet.filter((s) => s.status !== 'retired').map((s) => <option key={s.id} value={s.id}>{s.color}</option>)}</datalist>
      <Field label={damaged ? 'Damage *' : 'Notes'}>
        <input required={damaged} className={inputCls} value={note} onChange={(e) => setNote(e.target.value)} />
      </Field>
      <div className="flex flex-wrap items-center gap-2">
        {photos.map((p, i) => (
          <button key={i} type="button" aria-label={`Remove photo ${i + 1}`} onClick={() => setPhotos((prev) => prev.filter((_, n) => n !== i))} className="relative cursor-pointer">
            <img src={p} alt="" className="w-16 h-16 object-cover rounded-xl border border-[#D9D9DB]" />
            <span className="absolute -top-1.5 -right-1.5 w-5 h-5 rounded-full bg-[#3D3D40] text-white text-[11px] leading-5">✕</span>
          </button>
        ))}
        {photos.length < MAX_PHOTOS && (
          <label className={plainBtn}>
            + Photos
            <input type="file" accept="image/*" multiple className="sr-only" onChange={addPhotos} />
          </label>
        )}
      </div>
      {minutesLate >= 15 && (
        <div className="grid grid-cols-[minmax(0,1fr)_110px] gap-2 items-end">
          <label className="flex items-center gap-1.5 text-xs font-semibold cursor-pointer pb-2.5">
            <input type="checkbox" className="accent-[#D9251C]" checked={charging} onChange={(e) => setCharging(e.target.checked)} />
            {late ? `Late charge: ${money(late.charge)} + ${money(late.tax1 + late.tax2)} IVU = ${money(late.total)}` : `Late charge (${minutesLate} min late)`}
          </label>
          {charging && (
            <Field label="Minutes late">
              <input type="number" inputMode="numeric" min="15" max={minutesLate} className={inputCls} value={lateInput === null ? minutesLate : lateInput} onChange={(e) => setLateInput(e.target.value)} />
            </Field>
          )}
        </div>
      )}
      {error && <div role="alert" className="text-xs font-bold text-[#D9251C]">{error}</div>}
      <button type="submit" disabled={busy || (charging && !late)} className={primaryBtn}>
        {busy ? 'Saving…' : ['Complete return', late && `charge ${money(late.total)} late`, deposit - (late ? Math.min(late.total, deposit) : 0) > 0 && `${booking.paymentMethod === 'cash' ? 'hand back' : 'return'} ${money(deposit - (late ? Math.min(late.total, deposit) : 0))} deposit`].filter(Boolean).join(', ')}
      </button>
    </form>
  );
}

function ReturnRecord({ booking: b }) {
  const r = b.returnInfo;
  return (
    <div className={`${box} text-xs`}>
      <div className={heading}>Returned {when(b.returnedAt)}</div>
      {r && (
        <>
          <div>{r.scooters.map((s) => [s.id, s.battery != null && `${s.battery}% battery`, s.damaged && 'damaged'].filter(Boolean).join(', ')).join(' • ')}</div>
          {r.note && <div>{r.note}</div>}
          <div className="text-[#636368]">{r.by}</div>
          {r.photos.length > 0 && (
            <div className="flex flex-wrap gap-2">
              {r.photos.map((url, i) => <a key={url} href={url} target="_blank" rel="noreferrer"><img src={url} alt={`Return ${i + 1}`} className="w-20 h-20 object-cover rounded-xl border border-[#D9D9DB]" /></a>)}
            </div>
          )}
        </>
      )}
    </div>
  );
}

/** The late charge on a returned booking: what was charged, how it was collected, and cash still to take. */
function LatePanel({ booking: b, busy, onCash }) {
  const l = b.late;
  if (!l) return null;
  const from = [l.deposit > 0 && `Deposit ${money(l.deposit)}`, l.card > 0 && `Card ${money(l.card)}`, l.cash > 0 && `Cash ${money(l.cash)}`].filter(Boolean).join(' • ');
  return (
    <div className={`${box} text-xs`}>
      <div className={heading}>Late return: {l.minutes} min • {money(l.total)} ({money(l.charge)} + {money(l.tax)} IVU)</div>
      <div className="text-[#636368]">{[from, when(l.at), l.by].filter(Boolean).join(' • ')}</div>
      {l.owed > 0 && (
        <>
          <div role="alert" className="font-bold text-[#D9251C]">{[l.cardError, `Collect ${money(l.owed)} in cash.`].filter(Boolean).join(' ')}</div>
          <button type="button" disabled={busy} onClick={() => onCash({ bookingId: b.id })} className={primaryBtn}>{busy ? 'Saving…' : `Cash collected: ${money(l.owed)}`}</button>
        </>
      )}
    </div>
  );
}

/** Full, part or none of the deposit. Two taps, because a refund cannot be undone. */
export function DepositPanel({ booking: b, busy, onSettle }) {
  const reserved = Math.min(b.depositHeld, b.late?.deposit || 0); // a late charge taken from the deposit stays back
  const most = round2(b.depositHeld - reserved);
  const [amount, setAmount] = useState(most.toFixed(2));
  const [reason, setReason] = useState('');
  const [confirming, setConfirming] = useState(false);
  const value = Number(amount);
  const valid = amount !== '' && value >= 0 && value <= most + 0.001;
  const partial = valid && value < most;
  const cash = b.paymentMethod === 'cash';
  const action = value === 0 ? 'Keep the full deposit' : `${cash ? 'Hand back' : 'Return'} ${money(value)}`;

  if (b.depositSettledAt) {
    return (
      <div className={`${box} text-xs`}>
        <div className={heading}>Deposit: {b.depositReturned > 0 ? `${money(b.depositReturned)} returned` : 'kept'} • Final charge: {money(b.totalAmount - (b.amountRefunded || 0) + (b.late ? b.late.card + b.late.cash : 0))}</div>
        <div className="text-[#636368]">{[when(b.depositSettledAt), b.depositSettledBy, b.depositNote].filter(Boolean).join(' • ')}</div>
      </div>
    );
  }
  if (!b.depositHeld) return null;
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (!confirming) return setConfirming(true);
        onSettle({ bookingId: b.id, amount: value, reason }).then(() => setConfirming(false));
      }}
      className={box}
    >
      <div className={heading}>Security deposit: {money(b.depositHeld)}{reserved > 0 ? ` • ${money(reserved)} late charge` : ''}</div>
      <div className="grid grid-cols-[110px_minmax(0,1fr)] gap-2">
        <Field label="Return ($)">
          <input required type="number" inputMode="decimal" min="0" max={most} step="0.01" className={inputCls} value={amount} onChange={(e) => { setAmount(e.target.value); setConfirming(false); }} />
        </Field>
        {partial && (
          <Field label={`Reason for keeping ${money(most - value)} *`}>
            <input required className={inputCls} value={reason} onChange={(e) => setReason(e.target.value)} />
          </Field>
        )}
      </div>
      <div className="flex flex-wrap gap-2">
        <button type="submit" disabled={busy || !valid} className={primaryBtn}>{busy ? 'Saving…' : confirming ? `Confirm: ${action}` : action}</button>
        {confirming && !busy && <button type="button" onClick={() => setConfirming(false)} className={plainBtn}>Back</button>}
      </div>
    </form>
  );
}

export default function ReturnPanel({ booking, fleet, busyKey, onReturn, onSettle, onLateCash }) {
  const hasScooter = booking.offeringType !== 'open_day_pass';
  return (
    <>
      {hasScooter && (booking.returnedAt ? <ReturnRecord booking={booking} /> : <ReturnForm booking={booking} fleet={fleet} busy={busyKey === 'recordReturn' || busyKey === 'settleDeposit'} onReturn={onReturn} onSettle={onSettle} />)}
      <LatePanel booking={booking} busy={busyKey === 'lateCash'} onCash={onLateCash} />
      <DepositPanel key={`${booking.depositHeld}-${booking.late?.deposit || 0}`} booking={booking} busy={busyKey === 'settleDeposit'} onSettle={onSettle} />
    </>
  );
}
