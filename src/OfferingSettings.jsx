// Per-offering settings in Offerings: rental rates with on/off switches, and who runs the experience.
import React, { useState } from 'react';
import { cleanTimes, scootersFrom, timesFor } from '../shared/schedule.js';
import { RATE_SWITCHES, OFFERING_MODES, JUMP_SEAT_TYPES, JUMP_SEAT_PRICE } from '../shared/catalog.js';
import { rentalRates, rentalSummary } from '../shared/pricing.js';

/** Lengths a "Ride now" booking can have: the packages, or 1 to 4 hours on an hourly rate */
const rideChoices = (o) => {
  const r = rentalRates(o);
  return r.packages.length ? r.packages.map((p) => p.hours) : r.hourly.on ? [1, 2, 3, 4] : [];
};

const label = 'block text-[11px] font-medium uppercase tracking-wide text-[#636368] mb-1';
const RATES = [
  ['firstHourOn', 'firstHourRate', 'First hour'],
  ['hourlyOn', 'hourlyRate', 'Hourly'],
  ['firstDayOn', 'firstDayRate', '24 hours'],
  ['additionalDayOn', 'additionalDayRate', 'Extra day']
];

export function RentalRatesEditor({ offering: o, onChange }) {
  const isOn = (k) => (typeof o[k] === 'boolean' ? o[k] : RATE_SWITCHES[k]);
  const packages = o.packages || [];
  const byPackage = packages.length > 0;
  const setPackage = (i, patch) => onChange({ packages: packages.map((p, j) => (j === i ? { ...p, ...patch } : p)) });
  const small = 'w-20 px-2 py-1.5 rounded-lg border border-[#D9D9DB] bg-white text-xs tabular-nums';
  return (
    <div className="space-y-2.5">
      <div className="inline-flex p-1 rounded-full border border-[#ECECEC] bg-white" role="group" aria-label="Pricing">
        {[['Hourly', false], ['Packages', true]].map(([name, pack]) => (
          <button
            key={name}
            type="button"
            aria-pressed={byPackage === pack}
            onClick={() => byPackage !== pack && onChange(pack ? { packages: [{ hours: 2, price: 0 }], firstHourOn: false, hourlyOn: false, dayCapOn: false, firstDayOn: true } : { packages: [], hourlyOn: true })}
            className={`px-3 py-1 rounded-full text-xs font-semibold cursor-pointer ${byPackage === pack ? 'bg-[#FEC008]' : 'text-[#636368]'}`}
          >
            {name}
          </button>
        ))}
      </div>
      {byPackage && (
        <div className="space-y-1.5">
          {packages.map((p, i) => (
            <div key={i} className="flex items-center gap-2 text-xs">
              <input type="number" min="1" max="11" aria-label={`Package ${i + 1} hours`} value={p.hours} onChange={(e) => setPackage(i, { hours: e.target.value === '' ? '' : Number(e.target.value) })} className={small} />
              hours
              <span className="ml-2">$</span>
              <input type="number" min="0" step="0.5" aria-label={`Package ${i + 1} price`} value={p.price} onChange={(e) => setPackage(i, { price: e.target.value === '' ? '' : Math.max(0, Number(e.target.value)) })} className={small} />
              {packages.length > 1 && <button type="button" aria-label={`Remove package ${i + 1}`} onClick={() => onChange({ packages: packages.filter((_, j) => j !== i) })} className="w-6 h-6 rounded-full hover:bg-[#ECECEC] cursor-pointer">✕</button>}
            </div>
          ))}
          <button type="button" onClick={() => onChange({ packages: [...packages, { hours: Math.min(11, Number(packages.at(-1).hours || 0) + 2), price: 0 }] })} className="px-3 py-1 rounded-full border border-[#D9D9DB] bg-white text-xs font-semibold cursor-pointer">+ Package</button>
        </div>
      )}
      <div className="grid grid-cols-2 gap-2">
        {RATES.filter(([k]) => !byPackage || k.includes('Day')).map(([flag, rate, name]) => (
          <div key={flag} className={`p-2.5 rounded-xl border ${isOn(flag) ? 'border-[#FEC008] bg-[#FFFBEA]' : 'border-[#ECECEC] bg-[#FAFAFA]'}`}>
            <label className="flex items-center gap-2 text-xs font-medium cursor-pointer">
              <input type="checkbox" checked={isOn(flag)} onChange={(e) => onChange({ [flag]: e.target.checked })} className="accent-[#3D3D40]" />
              {name}
            </label>
            <div className="flex items-center gap-1 mt-1.5 text-xs">
              $
              <input
                type="number"
                min="0"
                step="0.5"
                aria-label={`${name} price`}
                disabled={!isOn(flag)}
                value={o[rate] ?? 0}
                onChange={(e) => onChange({ [rate]: Math.max(0, Number(e.target.value)) })}
                className="w-full px-2 py-1.5 rounded-lg border border-[#D9D9DB] bg-white text-xs tabular-nums disabled:opacity-50"
              />
            </div>
          </div>
        ))}
      </div>
      {!byPackage && <label className={`flex items-start gap-2 text-xs ${isOn('firstDayOn') ? 'cursor-pointer' : 'opacity-50'}`}>
        <input type="checkbox" disabled={!isOn('firstDayOn')} checked={isOn('dayCapOn') && isOn('firstDayOn')} onChange={(e) => onChange({ dayCapOn: e.target.checked })} className="accent-[#3D3D40] mt-0.5" />
        Same-day rentals never cost more than the 24-hour price
      </label>}
      {!rentalSummary(o) && <div className="text-[11px] font-semibold text-[#D9251C]">No price set</div>}
    </div>
  );
}

/** Departure times of a guided tour: remove one with ✕, add one with the clock. */
export function TimesEditor({ times, onChange }) {
  const [next, setNext] = useState('');
  const add = () => {
    const [h, m] = next.split(':').map(Number);
    if (Number.isNaN(m)) return;
    onChange(cleanTimes([...times, `${h % 12 || 12}:${String(m).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`]));
    setNext('');
  };
  return (
    <div>
      <span className={label}>Departure times</span>
      <div className="flex flex-wrap items-center gap-1.5">
        {times.map((time) => (
          <span key={time} className="inline-flex items-center gap-1.5 pl-3 pr-1.5 py-1 rounded-full bg-[#FFFBEA] border border-[#FEC008] text-xs font-medium tabular-nums">
            {time}
            {times.length > 1 && <button type="button" aria-label={`Remove ${time}`} onClick={() => onChange(times.filter((x) => x !== time))} className="w-5 h-5 rounded-full hover:bg-[#FEC008] cursor-pointer">✕</button>}
          </span>
        ))}
        <input
          type="time"
          aria-label="New departure time"
          value={next}
          onChange={(e) => setNext(e.target.value)}
          onKeyDown={(e) => {
            if (e.key !== 'Enter') return;
            e.preventDefault();
            add();
          }}
          className="px-2 py-1 rounded-lg border border-[#D9D9DB] bg-white text-xs"
        />
        <button type="button" disabled={!next} onClick={add} className="px-3 py-1 rounded-full border border-[#D9D9DB] bg-white text-xs font-semibold cursor-pointer disabled:opacity-50">Add</button>
      </div>
    </div>
  );
}

export function PlaceSettings({ offering: o, onChange }) {
  return (
    <div className="space-y-3">
      {o.type === 'fixed_slot_activity' && <TimesEditor times={timesFor(o)} onChange={(times) => onChange({ times })} />}
      {!(o.pickups?.length > 1) && (
        <div>
          <label className={label} htmlFor={`place-${o.id}`}>{o.type === 'duration_rental' ? 'Pickup address' : 'Meeting point'}</label>
          <input id={`place-${o.id}`} className="w-full px-3 py-2 rounded-xl border border-[#D9D9DB] bg-white text-xs" value={o.meetingPoint || ''} onChange={(e) => onChange({ meetingPoint: e.target.value })} />
        </div>
      )}
    </div>
  );
}

export function ServiceSettings({ offering: o, operators, locations, onChange }) {
  const select = 'w-full px-2.5 py-2 rounded-xl border border-[#D9D9DB] bg-white text-xs';
  const pickOperator = (operatorCode) => {
    // A partner-run experience defaults to "we only take the booking"
    const mode = o.mode === 'track_only' ? 'track_only' : operatorCode ? 'book_only' : 'own';
    onChange({ operatorCode, mode });
  };
  const pickLocation = (locationId) => {
    const place = locations.find((l) => l.id === locationId);
    onChange({ locationId, pickups: [], ...(place && o.type === 'duration_rental' ? { meetingPoint: place.address } : {}) });
  };
  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
      <div>
        <label className={label} htmlFor={`op-${o.id}`}>Operated by</label>
        <select id={`op-${o.id}`} className={select} value={o.operatorCode || ''} onChange={(e) => pickOperator(e.target.value)}>
          <option value="">Wheelz</option>
          {operators.map((x) => <option key={x.code} value={x.code}>{x.name}</option>)}
        </select>
      </div>
      <div>
        <label className={label} htmlFor={`mode-${o.id}`}>Booking</label>
        <select id={`mode-${o.id}`} className={select} value={o.mode || 'own'} onChange={(e) => onChange({ mode: e.target.value })}>
          {Object.entries(OFFERING_MODES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select>
      </div>
      {['fixed_slot_activity', 'duration_rental'].includes(o.type) && (
        <div>
          <label className={label} htmlFor={`from-${o.id}`}>Scooters from</label>
          <select id={`from-${o.id}`} className={select} value={scootersFrom(o)} onChange={(e) => pickLocation(e.target.value)}>
            <option value="">None</option>
            {locations.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
          </select>
        </div>
      )}
      {o.type === 'duration_rental' && scootersFrom(o) && locations.length > 1 && (
        <fieldset className="sm:col-span-2 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs">
          <legend className={label}>Also pick up at</legend>
          {locations.filter((l) => l.id !== scootersFrom(o)).map((l) => {
            const on = (o.pickups || []).includes(l.id);
            const rest = (o.pickups || []).filter((id) => id !== l.id && id !== scootersFrom(o));
            return (
              <label key={l.id} className="flex items-center gap-1.5 cursor-pointer">
                <input type="checkbox" className="accent-[#3D3D40]" checked={on} onChange={() => onChange({ pickups: on ? (rest.length ? [scootersFrom(o), ...rest] : []) : [scootersFrom(o), ...rest, l.id] })} />
                {l.name}
              </label>
            );
          })}
        </fieldset>
      )}
      {o.type === 'duration_rental' && !(o.pickups || []).length && (rideChoices(o).length > 0) && (
        <div className="sm:col-span-2 flex items-center gap-2 text-xs font-medium">
          <label className="flex items-center gap-2 cursor-pointer">
            <input type="checkbox" checked={o.rideNow > 0} onChange={(e) => onChange({ rideNow: e.target.checked ? (rideChoices(o).includes(2) ? 2 : rideChoices(o)[0]) : 0 })} className="accent-[#3D3D40]" />
            Ride now
          </label>
          {o.rideNow > 0 && (
            <select aria-label="Ride now hours" value={o.rideNow} onChange={(e) => onChange({ rideNow: Number(e.target.value) })} className="px-2 py-1 rounded-lg border border-[#D9D9DB] bg-white">
              {rideChoices(o).map((h) => <option key={h} value={h}>{h} h</option>)}
            </select>
          )}
        </div>
      )}
      <label className="sm:col-span-2 flex items-center gap-2 text-xs font-medium cursor-pointer">
        <input type="checkbox" checked={o.taxable !== false} onChange={(e) => onChange({ taxable: e.target.checked })} className="accent-[#3D3D40]" />
        Charge taxes
      </label>
      {JUMP_SEAT_TYPES.includes(o.type) && (
        <div className="sm:col-span-2 flex flex-wrap items-center gap-2 text-xs font-medium">
          <label className="flex items-center gap-2 cursor-pointer">
            <input type="checkbox" checked={Boolean(o.jumpSeatOn)} onChange={(e) => onChange({ jumpSeatOn: e.target.checked, jumpSeatPrice: o.jumpSeatPrice ?? JUMP_SEAT_PRICE })} className="accent-[#3D3D40]" />
            Jump seat add-on
          </label>
          {o.jumpSeatOn && (
            <label className="flex items-center gap-1">
              $
              <input type="number" min="0" step="0.01" aria-label="Jump seat price" value={o.jumpSeatPrice ?? JUMP_SEAT_PRICE} onChange={(e) => onChange({ jumpSeatPrice: e.target.value })} className="w-20 px-2 py-1 rounded-lg border border-[#D9D9DB] bg-white tabular-nums" />
              each
            </label>
          )}
        </div>
      )}
    </div>
  );
}
