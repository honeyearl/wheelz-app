// Per-offering settings in Offerings: rental rates with on/off switches, who runs the experience,
// and how it is listed on the homepage and at its own address.
import React, { useState } from 'react';
import { cleanTimes, scootersFrom, timesFor } from '../shared/schedule.js';
import { RATE_SWITCHES, OFFERING_MODES, JUMP_SEAT_TYPES, JUMP_SEAT_PRICE, OFFERING_STATUSES, PRICING_MODELS, statusOf, slugOf, slugify, pricingModelOf } from '../shared/catalog.js';
import { rentalRates, rentalSummary } from '../shared/pricing.js';
import OfferingIntro from './OfferingIntro.jsx';
import { toJpegDataUrl } from './WaiverModals.jsx';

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

// ---------------------------------------------------------------------------
// Listing: status, address, photos and the details shown on the homepage card and the booking page
// ---------------------------------------------------------------------------
const STATUS_NAMES = { draft: 'Draft', waitlist: 'Waitlist', bookable: 'Bookable', archived: 'Archived' };
const PRICING_NAMES = { per_person: 'Person', per_unit: 'Unit', per_group: 'Group' };
// The filters on descubrecatano.com
const HOME_CATEGORIES = [['', 'None'], ['exp', 'Experiences'], ['tours', 'Tours'], ['events', 'Events'], ['eat', 'Food & Drink'], ['see', 'See'], ['nature', 'Nature'], ['family', 'Family'], ['free', 'Free']];
const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MAX_GALLERY = 8;

/** The card on descubrecatano.com, close to how it looks there. */
function HomeCard({ offering: o, lang }) {
  const es = lang === 'es';
  const pick = (en, esText) => (es ? esText || en : en) || '';
  const waitlist = statusOf(o) === 'waitlist';
  const times = o.type === 'fixed_slot_activity' ? timesFor(o) : [];
  const when = waitlist ? (es ? 'Próximamente' : 'Coming soon') : times.length ? times.join(' · ') : es ? 'Consulta disponibilidad' : 'Check availability';
  const pill = { display: 'inline-flex', padding: '8px 12px', borderRadius: 999, fontWeight: 700, fontSize: 12.5, whiteSpace: 'nowrap', border: '1.5px solid #E3EAE9' };
  return (
    <div style={{ width: 260, background: '#fff', borderRadius: 20, overflow: 'hidden', display: 'flex', flexDirection: 'column', boxShadow: '0 0 0 1px #E3EAE9, 0 12px 30px -22px rgba(29,59,58,.45)', color: '#1D3B3A', fontFamily: 'Inter, system-ui, sans-serif' }}>
      <div style={{ height: 190, background: '#F5F8F8' }}>
        {o.heroImage && <img src={o.heroImage} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }} />}
      </div>
      <div style={{ padding: '16px 18px 18px', display: 'grid', gap: 6 }}>
        <div style={{ fontSize: 18, fontWeight: 700, lineHeight: 1.2 }}>{pick(o.titleEn, o.titleEs)}</div>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '4px 12px', fontSize: 12.5, color: '#4A6362' }}>
          {o.meetingPoint && <span>{o.meetingPoint}</span>}
          <span>{when}</span>
        </div>
        <div style={{ fontSize: 13.5, lineHeight: 1.45, color: '#4A6362' }}>{pick(o.highlightEn, o.highlightEs)}</div>
        <div style={{ display: 'flex', justifyContent: 'flex-end', paddingTop: 10 }}>
          <span style={{ ...pill, background: '#FF786B', borderColor: '#FF786B', color: '#fff' }}>{waitlist ? (es ? 'Únete a la lista de espera' : 'Join the waitlist') : es ? 'Reservar' : 'Book'}</span>
        </div>
      </div>
    </div>
  );
}

export function ListingSettings({ offering: o, lang = 'en', onChange, onUpload }) {
  const [busy, setBusy] = useState(''); // 'hero' | 'gallery' while photos upload
  const [problem, setProblem] = useState('');
  const [closedDay, setClosedDay] = useState('');
  const input = 'w-full px-3 py-2 rounded-xl border border-[#D9D9DB] bg-white text-xs';
  const status = statusOf(o);
  const gallery = o.gallery || [];
  const days = o.days || [];
  const closed = o.blackoutDates || [];
  const field = (id) => `${id}-${o.id}`;
  const whole = (v, max) => Math.max(0, Math.min(max, Math.round(Number(v) || 0)));
  const ownUnits = o.type === 'duration_rental' && !scootersFrom(o); // a rental with no scooter location has a count of its own
  const cell = ownUnits ? 'sm:col-span-3' : 'sm:col-span-4';

  const addPhotos = async (files, where) => {
    setProblem('');
    setBusy(where);
    const added = [];
    try {
      for (const file of [...files].slice(0, where === 'hero' ? 1 : MAX_GALLERY - gallery.length)) {
        const local = URL.createObjectURL(file);
        const url = await onUpload(await toJpegDataUrl(local, 1600, 0.82).finally(() => URL.revokeObjectURL(local)));
        if (!url) break; // the portal already shows why
        added.push(url);
      }
    } catch {
      setProblem('That photo could not be read. Use a JPEG or PNG.');
    }
    if (added.length) onChange(where === 'hero' ? { heroImage: added[0] } : { gallery: [...gallery, ...added].slice(0, MAX_GALLERY) });
    setBusy('');
  };
  const picker = (where, name, many) => (
    <label className={`inline-flex px-3 py-1 rounded-full border border-[#D9D9DB] bg-white text-xs font-semibold ${busy ? 'opacity-50' : 'cursor-pointer'}`}>
      {busy === where ? 'Uploading…' : name}
      <input type="file" accept="image/jpeg,image/png,image/webp" multiple={many} disabled={Boolean(busy)} className="sr-only" onChange={(e) => { addPhotos(e.target.files, where); e.target.value = ''; }} />
    </label>
  );

  return (
    <div className="p-4 rounded-2xl border border-[#ECECEC] bg-[#FAFAFA] space-y-3.5">
      <div>
        <span className={label}>Status</span>
        <div className="inline-flex p-1 rounded-full border border-[#ECECEC] bg-white" role="group" aria-label="Status">
          {OFFERING_STATUSES.map((k) => (
            <button key={k} type="button" aria-pressed={status === k} onClick={() => onChange({ status: k })} className={`px-3 py-1 rounded-full text-xs font-semibold cursor-pointer ${status === k ? 'bg-[#FEC008]' : 'text-[#636368]'}`}>
              {STATUS_NAMES[k]}
            </button>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-12 gap-2">
        <div className="sm:col-span-6">
          <label className={label} htmlFor={field('slug')}>Address</label>
          <div className="flex items-center gap-1 text-xs text-[#636368]">
            /
            <input id={field('slug')} className={input} placeholder={slugOf({ ...o, slug: '' })} value={o.slug || ''} onChange={(e) => onChange({ slug: e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, '-').slice(0, 60) })} onBlur={(e) => onChange({ slug: slugify(e.target.value) })} />
          </div>
        </div>
        <div className="sm:col-span-3">
          <label className={label} htmlFor={field('cat')}>Category</label>
          <select id={field('cat')} className={input} value={o.category || ''} onChange={(e) => onChange({ category: e.target.value })}>
            {HOME_CATEGORIES.map(([k, name]) => <option key={k} value={k}>{name}</option>)}
            {o.category && !HOME_CATEGORIES.some(([k]) => k === o.category) && <option value={o.category}>{o.category}</option>}
          </select>
        </div>
        <div className="sm:col-span-3">
          <label className={label} htmlFor={field('sort')}>Sort order</label>
          <input id={field('sort')} type="number" min="0" max="9999" className={`${input} tabular-nums`} value={o.sortOrder || 0} onChange={(e) => onChange({ sortOrder: whole(e.target.value, 9999) })} />
        </div>
        <label className="sm:col-span-12 flex items-center gap-2 text-xs font-medium cursor-pointer">
          <input type="checkbox" checked={Boolean(o.featured)} onChange={(e) => onChange({ featured: e.target.checked })} className="accent-[#3D3D40]" />
          Featured
        </label>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
        {[['descEn', 'Long description (EN)'], ['descEs', 'Descripción larga (ES)']].map(([k, name]) => (
          <div key={k}>
            <label className={label} htmlFor={field(k)}>{name}</label>
            <textarea id={field(k)} rows={4} maxLength={2000} className={input} value={o[k] || ''} onChange={(e) => onChange({ [k]: e.target.value })} />
          </div>
        ))}
        {[['durationEn', 'Duration (EN)'], ['durationEs', 'Duración (ES)']].map(([k, name]) => (
          <div key={k}>
            <label className={label} htmlFor={field(k)}>{name}</label>
            <input id={field(k)} className={input} value={o[k] || ''} onChange={(e) => onChange({ [k]: e.target.value })} />
          </div>
        ))}
      </div>

      <div className="space-y-2">
        <span className={label}>Photos</span>
        <div className="flex flex-wrap items-center gap-2">
          {o.heroImage && <img src={o.heroImage} alt="Main photo" className="h-16 w-24 object-cover rounded-xl border border-[#D9D9DB]" />}
          {onUpload && picker('hero', o.heroImage ? 'Replace main photo' : 'Add main photo', false)}
          {o.heroImage && <button type="button" onClick={() => onChange({ heroImage: '' })} className="px-3 py-1 rounded-full border border-[#D9D9DB] bg-white text-xs font-semibold cursor-pointer">Remove</button>}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {gallery.map((url, i) => (
            <span key={url} className="relative">
              <img src={url} alt={`Gallery photo ${i + 1}`} className="h-16 w-24 object-cover rounded-xl border border-[#D9D9DB]" />
              <button type="button" aria-label={`Remove gallery photo ${i + 1}`} onClick={() => onChange({ gallery: gallery.filter((x) => x !== url) })} className="absolute -top-1.5 -right-1.5 w-5 h-5 rounded-full bg-white border border-[#D9D9DB] text-[10px] cursor-pointer">✕</button>
            </span>
          ))}
          {onUpload && gallery.length < MAX_GALLERY && picker('gallery', 'Add gallery photos', true)}
        </div>
        {problem && <div className="text-[11px] font-semibold text-[#D9251C]">{problem}</div>}
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-12 gap-2">
        <div className={cell}>
          <label className={label} htmlFor={field('per')}>Price is per</label>
          <select id={field('per')} className={input} value={pricingModelOf(o)} onChange={(e) => onChange({ pricingModel: e.target.value })}>
            {PRICING_MODELS.map((k) => <option key={k} value={k}>{PRICING_NAMES[k]}</option>)}
          </select>
        </div>
        {ownUnits && (
          <div className={cell}>
            <label className={label} htmlFor={field('units')}>Units</label>
            <input id={field('units')} type="number" min="1" max="9999" className={`${input} tabular-nums`} value={o.maxFleetCount || 0} onChange={(e) => onChange({ maxFleetCount: Math.max(1, whole(e.target.value, 9999)) })} />
          </div>
        )}
        <div className={cell}>
          <label className={label} htmlFor={field('age')}>Minimum age</label>
          <input id={field('age')} type="number" min="0" max="99" className={`${input} tabular-nums`} value={o.minAge || 0} onChange={(e) => onChange({ minAge: whole(e.target.value, 99) })} />
        </div>
        <div className={cell}>
          <label className={label} htmlFor={field('lb')}>Maximum weight (lb)</label>
          <input id={field('lb')} type="number" min="0" max="1000" className={`${input} tabular-nums`} value={o.maxWeightLb || 0} onChange={(e) => onChange({ maxWeightLb: whole(e.target.value, 1000) })} />
        </div>
        {[['restrictionsEn', 'Restrictions (EN)'], ['restrictionsEs', 'Restricciones (ES)']].map(([k, name]) => (
          <div key={k} className="col-span-2 sm:col-span-6">
            <label className={label} htmlFor={field(k)}>{name}</label>
            <input id={field(k)} maxLength={300} className={input} value={o[k] || ''} onChange={(e) => onChange({ [k]: e.target.value })} />
          </div>
        ))}
        <div className="col-span-2 sm:col-span-6">
          <label className={label} htmlFor={field('map')}>Map link</label>
          <input id={field('map')} type="url" placeholder="https://" className={input} value={o.mapUrl || ''} onChange={(e) => onChange({ mapUrl: e.target.value.trim() })} />
        </div>
        <div className="col-span-2 sm:col-span-6">
          <label className={label} htmlFor={field('vendor')}>Partner name</label>
          <input id={field('vendor')} maxLength={80} className={input} value={o.vendorName || ''} onChange={(e) => onChange({ vendorName: e.target.value })} />
        </div>
      </div>

      <fieldset className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs">
        <legend className={label}>Days it runs</legend>
        {WEEKDAYS.map((name, d) => (
          <label key={name} className="flex items-center gap-1.5 cursor-pointer">
            <input type="checkbox" className="accent-[#3D3D40]" checked={!days.length || days.includes(d)} onChange={(e) => {
              const next = (days.length ? days : [0, 1, 2, 3, 4, 5, 6]).filter((x) => x !== d).concat(e.target.checked ? [d] : []).sort();
              onChange({ days: next.length === 7 ? [] : next });
            }} />
            {name}
          </label>
        ))}
      </fieldset>

      <div>
        <span className={label}>Closed dates</span>
        <div className="flex flex-wrap items-center gap-1.5">
          {closed.map((d) => (
            <span key={d} className="inline-flex items-center gap-1.5 pl-3 pr-1.5 py-1 rounded-full bg-[#FFFBEA] border border-[#FEC008] text-xs font-medium tabular-nums">
              {d}
              <button type="button" aria-label={`Remove ${d}`} onClick={() => onChange({ blackoutDates: closed.filter((x) => x !== d) })} className="w-5 h-5 rounded-full hover:bg-[#FEC008] cursor-pointer">✕</button>
            </span>
          ))}
          <input type="date" aria-label="New closed date" value={closedDay} onChange={(e) => setClosedDay(e.target.value)} className="px-2 py-1 rounded-lg border border-[#D9D9DB] bg-white text-xs" />
          <button type="button" disabled={!closedDay} onClick={() => { onChange({ blackoutDates: [...new Set([...closed, closedDay])].sort() }); setClosedDay(''); }} className="px-3 py-1 rounded-full border border-[#D9D9DB] bg-white text-xs font-semibold cursor-pointer disabled:opacity-50">Add</button>
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
        <div>
          <label className={label} htmlFor={field('waiver')}>Waiver template</label>
          <input id={field('waiver')} maxLength={40} className={input} value={o.waiverTemplate || ''} onChange={(e) => onChange({ waiverTemplate: e.target.value })} />
        </div>
        <div className="flex flex-wrap items-end gap-2 text-xs font-medium pb-2">
          <label className="flex items-center gap-2 cursor-pointer">
            <input type="checkbox" checked={Boolean(o.shipRule?.on)} onChange={(e) => onChange({ shipRule: { on: e.target.checked, bufferMinutes: o.shipRule?.bufferMinutes || 60 } })} className="accent-[#3D3D40]" />
            Back to your ship
          </label>
          {o.shipRule?.on && (
            <label className="flex items-center gap-1">
              <input type="number" min="1" max="600" aria-label="Back to your ship minutes" value={o.shipRule.bufferMinutes || 0} onChange={(e) => onChange({ shipRule: { on: true, bufferMinutes: whole(e.target.value, 600) } })} className="w-20 px-2 py-1 rounded-lg border border-[#D9D9DB] bg-white tabular-nums" />
              minutes before all-aboard
            </label>
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-[260px_1fr] gap-4 pt-1">
        <div className={['waitlist', 'bookable'].includes(status) ? '' : 'opacity-40'}>
          <span className={label}>Homepage card</span>
          <HomeCard offering={o} lang={lang} />
        </div>
        <div className={status === 'bookable' ? '' : 'opacity-40'}>
          <span className={label}>Booking page</span>
          <div className="p-4 rounded-2xl bg-[#F6F6F6] border border-[#ECECEC]"><OfferingIntro offering={o} lang={lang} /></div>
        </div>
      </div>
    </div>
  );
}
