// Offerings in the Operator Portal: the list, and the side panel that edits one offering in five short tabs
// with a small preview of the homepage and the booking page.
import React, { useEffect, useRef, useState } from 'react';
import { scootersFrom, timesFor } from '../shared/schedule.js';
import { OFFERING_STATUSES, PRICING_MODELS, statusOf, slugOf, slugify, pricingModelOf } from '../shared/catalog.js';
import { rentalHeadline } from '../shared/pricing.js';
import OfferingIntro from './OfferingIntro.jsx';
import OperatorLink from './OperatorLink.jsx';
import { toJpegDataUrl } from './WaiverModals.jsx';
import { fetchCards } from './api.js';
import { RentalRatesEditor, TimesEditor, ServiceSettings, HomeCard, label } from './OfferingSettings.jsx';

const STATUS_NAMES = { draft: 'Draft', waitlist: 'Waitlist', bookable: 'Bookable', archived: 'Archived' };
const PRICING_NAMES = { per_person: 'Person', per_unit: 'Unit', per_group: 'Group' };
// The filters on descubrecatano.com
const HOME_CATEGORIES = [['', 'None'], ['exp', 'Experiences'], ['tours', 'Tours'], ['events', 'Events'], ['eat', 'Food & Drink'], ['see', 'See'], ['nature', 'Nature'], ['family', 'Family'], ['free', 'Free']];
const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MAX_GALLERY = 8;

const TABS = [['basics', 'Basics'], ['price', 'Price'], ['schedule', 'Schedule'], ['homepage', 'Homepage'], ['rules', 'Rules']];
// Which tab each setting is edited in: a tab with an unpublished edit gets a red dot
const TAB_KEYS = {
  basics: ['status', 'titleEn', 'titleEs', 'highlightEn', 'highlightEs', 'descEn', 'descEs', 'meetingPoint', 'mapUrl', 'durationEn', 'durationEs', 'vendorName', 'operatorCode', 'mode', 'locationId', 'pickups'],
  price: ['pricePerGuest', 'maxCapacityPerSlot', 'firstHourOn', 'firstHourRate', 'hourlyOn', 'hourlyRate', 'firstDayOn', 'firstDayRate', 'additionalDayOn', 'additionalDayRate', 'dayCapOn', 'packages', 'pricingModel', 'maxFleetCount', 'taxable', 'jumpSeatOn', 'jumpSeatPrice', 'fees'],
  schedule: ['times', 'days', 'blackoutDates', 'shipRule', 'rideNow'],
  homepage: ['category', 'sortOrder', 'featured', 'slug', 'heroImage', 'gallery'],
  rules: ['minAge', 'maxWeightLb', 'restrictionsEn', 'restrictionsEs', 'waiverTemplate']
};
const STATUS_TONES = { bookable: 'bg-[#F3F8E6] text-[#5F7F16]', waitlist: 'bg-[#FFF6D6] text-[#3D3D40]', draft: 'bg-[#ECECEC] text-[#636368]', archived: 'bg-[#ECECEC] text-[#636368]' };
const HOME_STATUSES = ['waitlist', 'bookable'];

/** True when the offering has a card on descubrecatano.com */
const homeOn = (o) => Boolean(o.category) && !o.homeHidden;
const onHomepage = (o) => homeOn(o) && HOME_STATUSES.includes(statusOf(o));
const categoryName = (o) => HOME_CATEGORIES.find(([k]) => k === o.category)?.[1] || o.category;

// A setting as it counts for guests, so "not set" and its default compare as equal
const settled = (o, k) =>
  k === 'status' ? statusOf(o) : k === 'taxable' ? o.taxable !== false : k === 'shipRule' ? (o.shipRule?.on ? o.shipRule.bufferMinutes : 0) : k === 'times' ? timesFor(o).join() : o[k];
const blank = (v) => v == null || v === '' || v === 0 || v === false || (Array.isArray(v) && !v.length);

/** The settings of a draft offering that differ from the published one (none for a new offering). */
function changedKeys(draft, live) {
  const keys = new Set();
  if (!live) return keys;
  for (const k of Object.values(TAB_KEYS).flat()) {
    const a = settled(live, k);
    const b = settled(draft, k);
    if (!(blank(a) && blank(b)) && JSON.stringify(a) !== JSON.stringify(b)) keys.add(k);
  }
  return keys;
}

/** "Wed–Sun" for a run of days, "Mon, Thu" otherwise; '' when it runs every day. */
function daysLine(days = []) {
  if (!days.length || days.length === 7) return '';
  const names = (list) => list.map((d) => WEEKDAYS[d]);
  const start = days.find((d) => !days.includes((d + 6) % 7));
  const run = days.map((_, i) => (start + i) % 7);
  return days.length > 2 && run.every((d) => days.includes(d)) ? `${WEEKDAYS[run[0]]}–${WEEKDAYS[run.at(-1)]}` : names([...days].sort()).join(', ');
}

function rowLine(o, typeLabels) {
  const times = o.type === 'fixed_slot_activity' ? timesFor(o) : [];
  return [
    typeLabels[o.type] || o.type,
    times.length > 2 ? `${times.length} start times` : times.join(', '),
    daysLine(o.days),
    onHomepage(o) ? `Homepage: ${categoryName(o)}` : 'Not on homepage'
  ].filter(Boolean).join(' · ');
}

const priceOf = (o) => (o.type === 'duration_rental' ? rentalHeadline(o) : Number(o.pricePerGuest) > 0 ? `$${Number.isInteger(Number(o.pricePerGuest)) ? o.pricePerGuest : Number(o.pricePerGuest).toFixed(2)}` : '—');

// ---------------------------------------------------------------------------
// Preview: where the card sits on the homepage, or the booking page
// ---------------------------------------------------------------------------
const CARD_WIDTH = 260; // HomeCard is drawn at the homepage's size, then shrunk to fit its slot

function Preview({ offering: o, offerings, counted = true, lang }) {
  const [view, setView] = useState('home');
  const [zoom, setZoom] = useState(0.4);
  const slot = useRef(null);
  useEffect(() => {
    if (!slot.current) return undefined;
    const fit = () => setZoom(Math.min(1, slot.current.clientWidth / CARD_WIDTH));
    fit();
    const watch = new ResizeObserver(fit);
    watch.observe(slot.current);
    return () => watch.disconnect();
  }, [view]);

  // The homepage lists every offering with a category that is bookable or on the waitlist, lowest sort order first
  const cards = offerings.filter(onHomepage).sort((a, b) => (a.sortOrder || 0) - (b.sortOrder || 0));
  const at = cards.findIndex((x) => x.id === o.id);
  const listed = at >= 0;
  const row = Math.floor(Math.max(at, 0) / 2);
  const lastRow = Math.floor((Math.max(cards.length, 1) - 1) / 2);
  const first = (row > 0 && row === lastRow ? row - 1 : row) * 2;
  const slots = listed ? cards.slice(first, first + 4) : [o];

  return (
    <div className="space-y-2">
      <div className="flex gap-3 text-xs font-semibold" role="group" aria-label="Preview">
        {[['home', 'Homepage'], ['book', 'Booking page']].map(([k, name]) => (
          <button key={k} type="button" aria-pressed={view === k} onClick={() => setView(k)} className={`pb-0.5 border-b-2 cursor-pointer ${view === k ? 'border-[#FEC008] text-[#3D3D40]' : 'border-transparent text-[#636368]'}`}>
            {name}
          </button>
        ))}
      </div>
      {view === 'home' ? (
        <>
          <div className="rounded-xl border border-[#D9D9DB] bg-white overflow-hidden">
            <div className="flex items-center gap-1 px-2.5 py-1.5 bg-[#F6F6F6] border-b border-[#ECECEC] text-[10px] text-[#636368]">
              <span className="w-1.5 h-1.5 rounded-full bg-[#D9D9DB]" /><span className="w-1.5 h-1.5 rounded-full bg-[#D9D9DB]" /><span className="w-1.5 h-1.5 rounded-full bg-[#D9D9DB]" />
              <span className="ml-1.5">descubrecatano.com</span>
            </div>
            <div className="p-2.5">
              <div className="text-[8px] font-bold uppercase tracking-[0.14em] text-[#0E7C7B]">{lang === 'es' ? 'Qué hacer' : 'Things to do'}</div>
              <div className="text-xs font-bold text-[#1D3B3A] mb-2">{lang === 'es' ? 'Nuestras experiencias' : 'Our experiences'}</div>
              <div className={`grid grid-cols-2 gap-2 ${listed ? '' : 'opacity-40'}`}>
                {slots.map((x) =>
                  x.id === o.id ? (
                    <div key={x.id} ref={slot} data-preview-card className="rounded-lg outline outline-2 outline-offset-1 outline-[#3D3D40]">
                      <div style={{ zoom, width: CARD_WIDTH }}><HomeCard offering={o} lang={lang} /></div>
                    </div>
                  ) : (
                    <div key={x.id} aria-hidden="true" className="flex flex-col rounded-lg border border-[#ECECEC] overflow-hidden min-h-24">
                      <div className="flex-1 min-h-10 bg-[#F1F1F1]" />
                      <div className="p-1.5 space-y-1"><div className="h-1 rounded bg-[#ECECEC]" /><div className="h-1 w-2/3 rounded bg-[#ECECEC]" /></div>
                    </div>
                  )
                )}
              </div>
            </div>
          </div>
          <div className="text-[11px] text-[#636368]" data-preview-place>
            {listed ? `${counted ? `Card ${at + 1} of ${cards.length}` : 'On homepage'} · ${categoryName(o)}` : 'Not on homepage'}
          </div>
        </>
      ) : (
        <div className={`p-3 rounded-xl bg-[#F6F6F6] border border-[#ECECEC] ${statusOf(o) === 'bookable' ? '' : 'opacity-40'}`}>
          <div style={{ zoom: 0.6 }}><OfferingIntro offering={o} lang={lang} /></div>
        </div>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// The editor
// ---------------------------------------------------------------------------
function Editor({ offering: o, live, offerings, counted, tab, isAdmin, operators, locations, canDelete, lang, onLang, onChange, onDelete, onUpload, Fees }) {
  const [busy, setBusy] = useState(''); // 'hero' | 'gallery' while photos upload
  const [problem, setProblem] = useState('');
  const [closedDay, setClosedDay] = useState('');
  const changed = changedKeys(o, live);
  const hot = (...keys) => keys.some((k) => changed.has(k));
  const input = (...keys) => `w-full px-3 py-2 rounded-xl border text-xs text-[#3D3D40] ${hot(...keys) ? 'border-[#D9251C] bg-[#FDEDEB]' : 'border-[#D9D9DB] bg-white'}`;
  const name = (...keys) => `${label} ${hot(...keys) ? '!text-[#D9251C]' : ''}`;
  const field = (id) => `${id}-${o.id}`;
  const whole = (v, max) => Math.max(0, Math.min(max, Math.round(Number(v) || 0)));
  const status = statusOf(o);
  const gallery = o.gallery || [];
  const days = o.days || [];
  const closed = o.blackoutDates || [];
  const ownUnits = o.type === 'duration_rental' && !scootersFrom(o); // a rental with no scooter location has a count of its own
  const Lang = lang === 'es' ? 'Es' : 'En';

  /** A text shown to guests in English and Spanish: one box, with the language picked beside its name */
  const words = (base, title, { rows = 0, max } = {}) => {
    const k = `${base}${Lang}`;
    const Box = rows ? 'textarea' : 'input';
    return (
      <div>
        <div className="flex items-end justify-between gap-2">
          <label className={name(k)} htmlFor={field(k)}>{title}</label>
          <span className="flex gap-2 mb-1 text-[11px] font-semibold" role="group" aria-label={`${title} language`}>
            {['en', 'es'].map((l) => (
              <button key={l} type="button" aria-pressed={lang === l} onClick={() => onLang(l)} className={`uppercase border-b-2 cursor-pointer ${lang === l ? 'border-[#FEC008] text-[#3D3D40]' : hot(`${base}${l === 'es' ? 'Es' : 'En'}`) ? 'border-transparent text-[#D9251C]' : 'border-transparent text-[#636368]'}`}>
                {l}
              </button>
            ))}
          </span>
        </div>
        <Box id={field(k)} rows={rows || undefined} maxLength={max} className={input(k)} value={o[k] || ''} onChange={(e) => onChange({ [k]: e.target.value })} />
      </div>
    );
  };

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
  const picker = (where, text, many) => (
    <label className={`inline-flex px-3 py-1 rounded-full border border-[#D9D9DB] bg-white text-xs font-semibold ${busy ? 'opacity-50' : 'cursor-pointer'}`}>
      {busy === where ? 'Uploading…' : text}
      <input type="file" accept="image/jpeg,image/png,image/webp" multiple={many} disabled={Boolean(busy)} className="sr-only" onChange={(e) => { addPhotos(e.target.files, where); e.target.value = ''; }} />
    </label>
  );
  const service = (part) => isAdmin && <ServiceSettings part={part} offering={o} operators={operators} locations={locations} onChange={onChange} />;

  if (tab === 'basics') {
    return (
      <>
        <div>
          <span className={name('status')}>Status</span>
          <div className="grid rounded-xl border border-[#D9D9DB] overflow-hidden divide-x divide-[#D9D9DB]" style={{ gridTemplateColumns: `repeat(${OFFERING_STATUSES.length}, minmax(0, 1fr))` }} role="group" aria-label="Status">
            {OFFERING_STATUSES.map((k) => (
              <button key={k} type="button" aria-pressed={status === k} onClick={() => onChange({ status: k })} className={`py-2 text-xs font-semibold cursor-pointer ${status === k ? 'bg-[#3D3D40] text-white' : 'bg-white text-[#636368]'}`}>
                {STATUS_NAMES[k]}
              </button>
            ))}
          </div>
        </div>
        {words('title', 'Title')}
        {words('highlight', 'Short description', { rows: 2 })}
        {words('desc', 'Long description', { rows: 4, max: 2000 })}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {!(o.pickups?.length > 1) && (
            <div className="sm:col-span-2">
              <label className={name('meetingPoint')} htmlFor={field('place')}>{o.type === 'duration_rental' ? 'Pickup address' : 'Meeting point'}</label>
              <input id={field('place')} className={input('meetingPoint')} value={o.meetingPoint || ''} onChange={(e) => onChange({ meetingPoint: e.target.value })} />
            </div>
          )}
          <div className="sm:col-span-2">
            <label className={name('mapUrl')} htmlFor={field('map')}>Map link</label>
            <input id={field('map')} type="url" placeholder="https://" className={input('mapUrl')} value={o.mapUrl || ''} onChange={(e) => onChange({ mapUrl: e.target.value.trim() })} />
          </div>
          {words('duration', 'Duration')}
          <div>
            <label className={name('vendorName')} htmlFor={field('vendor')}>Partner name</label>
            <input id={field('vendor')} maxLength={80} className={input('vendorName')} value={o.vendorName || ''} onChange={(e) => onChange({ vendorName: e.target.value })} />
          </div>
        </div>
        {service('basics')}
        {canDelete && (
          <div className="pt-1">
            <button type="button" onClick={() => onDelete(o.id)} aria-label={`Delete ${o.titleEn}`} className="px-3 py-1 rounded-full bg-white hover:bg-[#FDEDEB] text-[#D9251C] border border-[#F5C2BE] text-[11px] font-medium cursor-pointer">
              Delete
            </button>
          </div>
        )}
      </>
    );
  }

  if (tab === 'price') {
    return (
      <>
        {o.type !== 'duration_rental' ? (
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className={name('pricePerGuest')} htmlFor={field('price')}>Price / Guest ($)</label>
              <input id={field('price')} type="number" step="0.5" min="0" className={`${input('pricePerGuest')} font-medium tabular-nums`} value={o.pricePerGuest} onChange={(e) => onChange({ pricePerGuest: Math.max(0, Number(e.target.value)) })} />
            </div>
            <div>
              <label className={name('maxCapacityPerSlot')} htmlFor={field('cap')}>{o.type === 'open_day_pass' ? 'Daily Cap' : 'Spots / Slot'}</label>
              <input id={field('cap')} type="number" min="1" className={`${input('maxCapacityPerSlot')} font-medium tabular-nums`} value={o.maxCapacityPerSlot} onChange={(e) => onChange({ maxCapacityPerSlot: Math.max(1, Number(e.target.value)) })} />
            </div>
          </div>
        ) : (
          <RentalRatesEditor offering={o} onChange={onChange} />
        )}
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className={name('pricingModel')} htmlFor={field('per')}>Price is per</label>
            <select id={field('per')} className={input('pricingModel')} value={pricingModelOf(o)} onChange={(e) => onChange({ pricingModel: e.target.value })}>
              {PRICING_MODELS.map((k) => <option key={k} value={k}>{PRICING_NAMES[k]}</option>)}
            </select>
          </div>
          {ownUnits && (
            <div>
              <label className={name('maxFleetCount')} htmlFor={field('units')}>Units</label>
              <input id={field('units')} type="number" min="1" max="9999" className={`${input('maxFleetCount')} tabular-nums`} value={o.maxFleetCount || 0} onChange={(e) => onChange({ maxFleetCount: Math.max(1, whole(e.target.value, 9999)) })} />
            </div>
          )}
        </div>
        {service('price')}
        <Fees fees={o.fees || []} onChangeFees={(fees) => onChange({ fees })} />
      </>
    );
  }

  if (tab === 'schedule') {
    return (
      <>
        {o.type === 'fixed_slot_activity' && <TimesEditor times={timesFor(o)} onChange={(times) => onChange({ times })} />}
        <fieldset className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs">
          <legend className={name('days')}>Days it runs</legend>
          {WEEKDAYS.map((day, d) => (
            <label key={day} className="flex items-center gap-1.5 cursor-pointer">
              <input type="checkbox" className="accent-[#3D3D40]" checked={!days.length || days.includes(d)} onChange={(e) => {
                const next = (days.length ? days : [0, 1, 2, 3, 4, 5, 6]).filter((x) => x !== d).concat(e.target.checked ? [d] : []).sort();
                onChange({ days: next.length === 7 ? [] : next });
              }} />
              {day}
            </label>
          ))}
        </fieldset>
        <div>
          <span className={name('blackoutDates')}>Closed dates</span>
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
        <div className="flex flex-wrap items-center gap-2 text-xs font-medium">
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
        {service('schedule')}
      </>
    );
  }

  if (tab === 'homepage') {
    return (
      <>
        <div>
          <label className={name('category')} htmlFor={field('cat')}>Category</label>
          <select id={field('cat')} className={input('category')} value={o.category || ''} onChange={(e) => onChange({ category: e.target.value })}>
            {HOME_CATEGORIES.map(([k, text]) => <option key={k} value={k}>{text}</option>)}
            {o.category && !HOME_CATEGORIES.some(([k]) => k === o.category) && <option value={o.category}>{o.category}</option>}
          </select>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className={name('sortOrder')} htmlFor={field('sort')}>Sort order</label>
            <input id={field('sort')} type="number" min="0" max="9999" className={`${input('sortOrder')} tabular-nums`} value={o.sortOrder || 0} onChange={(e) => onChange({ sortOrder: whole(e.target.value, 9999) })} />
          </div>
          <div>
            <span className={name('featured')}>Featured</span>
            <div className="grid grid-cols-2 rounded-xl border border-[#D9D9DB] overflow-hidden divide-x divide-[#D9D9DB]" role="group" aria-label="Featured">
              {[['Off', false], ['On', true]].map(([text, value]) => (
                <button key={text} type="button" aria-pressed={Boolean(o.featured) === value} onClick={() => onChange({ featured: value })} className={`py-2 text-xs font-semibold cursor-pointer ${Boolean(o.featured) === value ? 'bg-[#3D3D40] text-white' : 'bg-white text-[#636368]'}`}>
                  {text}
                </button>
              ))}
            </div>
          </div>
        </div>
        <div>
          <label className={name('slug')} htmlFor={field('slug')}>Address</label>
          <div className="flex items-center gap-1 text-xs text-[#636368]">
            /
            <input id={field('slug')} className={input('slug')} placeholder={slugOf({ ...o, slug: '' })} value={o.slug || ''} onChange={(e) => onChange({ slug: e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, '-').slice(0, 60) })} onBlur={(e) => onChange({ slug: slugify(e.target.value) })} />
          </div>
        </div>
        <div className="space-y-2">
          <span className={name('heroImage', 'gallery')}>Photos</span>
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
        <div className="xl:hidden pt-1 max-w-sm"><Preview offering={o} offerings={offerings} counted={counted} lang={lang} /></div>
      </>
    );
  }

  return (
    <>
      <div className="grid grid-cols-2 gap-3">
        <div>
          <label className={name('minAge')} htmlFor={field('age')}>Minimum age</label>
          <input id={field('age')} type="number" min="0" max="99" className={`${input('minAge')} tabular-nums`} value={o.minAge || 0} onChange={(e) => onChange({ minAge: whole(e.target.value, 99) })} />
        </div>
        <div>
          <label className={name('maxWeightLb')} htmlFor={field('lb')}>Maximum weight (lb)</label>
          <input id={field('lb')} type="number" min="0" max="1000" className={`${input('maxWeightLb')} tabular-nums`} value={o.maxWeightLb || 0} onChange={(e) => onChange({ maxWeightLb: whole(e.target.value, 1000) })} />
        </div>
      </div>
      {words('restrictions', 'Restrictions', { max: 300 })}
      <div>
        <label className={name('waiverTemplate')} htmlFor={field('waiver')}>Waiver template</label>
        <input id={field('waiver')} maxLength={40} className={input('waiverTemplate')} value={o.waiverTemplate || ''} onChange={(e) => onChange({ waiverTemplate: e.target.value })} />
      </div>
    </>
  );
}

// ---------------------------------------------------------------------------
// Unpublished changes: the count, what changed, and Discard / Publish (or Send for approval for staff)
// ---------------------------------------------------------------------------
function DraftBar({ draft, canRun }) {
  const [listed, setListed] = useState(false);
  const n = draft.changes.length;
  return (
    <div className="border-t border-[#ECECEC] bg-white">
      {listed && (
        <div className="px-5 pt-3 max-h-40 overflow-y-auto space-y-2">
          <ul className="list-disc pl-5 text-xs text-[#3D3D40] space-y-0.5">
            {draft.changes.map((line) => <li key={line}>{line}</li>)}
          </ul>
        </div>
      )}
      {!canRun && (
        <div className="px-5 pt-3">
          <input type="text" value={draft.note} onChange={(e) => draft.onNote(e.target.value)} placeholder="Note (optional)" className="w-full px-3 py-2 rounded-xl border border-[#D9D9DB] bg-white text-xs" />
        </div>
      )}
      <div className="px-5 py-3 flex items-center justify-between gap-2">
        <button type="button" aria-expanded={listed} onClick={() => setListed(!listed)} className="text-xs font-semibold text-[#D9251C] text-left cursor-pointer">
          {n} unpublished {n === 1 ? 'change' : 'changes'}
        </button>
        <div className="flex gap-2 shrink-0">
          <button type="button" onClick={draft.onDiscard} className="px-4 py-2 rounded-full border border-[#D9D9DB] bg-white text-xs font-semibold text-[#636368] cursor-pointer">Discard</button>
          {canRun ? (
            <button type="button" onClick={draft.onPublish} disabled={draft.busy === 'publish'} className="px-4 py-2 rounded-full bg-[#D9251C] text-white text-xs font-semibold disabled:opacity-50 cursor-pointer">
              {draft.busy === 'publish' ? 'Publishing…' : 'Publish live'}
            </button>
          ) : (
            <button type="button" onClick={draft.onSubmit} disabled={draft.busy === 'suggest'} className="px-4 py-2 rounded-full bg-[#D9251C] text-white text-xs font-semibold disabled:opacity-50 cursor-pointer">
              {draft.busy === 'suggest' ? 'Sending…' : 'Send for approval'}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

function Switch({ on, label, onClick }) {
  return (
    <span className="w-11 sm:w-14 shrink-0 flex justify-center">
      <button type="button" role="switch" aria-checked={on} aria-label={label} onClick={onClick} className={`w-10 h-6 p-0.5 rounded-full cursor-pointer transition-colors ${on ? 'bg-[#5F7F16]' : 'bg-[#D9D9DB]'}`}>
        <span className={`block w-5 h-5 rounded-full bg-white transition-transform ${on ? 'translate-x-4' : ''}`} />
      </button>
    </span>
  );
}

// ---------------------------------------------------------------------------
// The list and the side panel
// ---------------------------------------------------------------------------
export default function OfferingsBoard({ offerings, live, open, onOpen, lang: appLang = 'en', isAdmin, canRun, operators, locations, typeLabels, onChange, onDelete, onUpload, Fees, newForm, banner, draft, scoped = false }) {
  const [filter, setFilter] = useState('all');
  const [sort, setSort] = useState(''); // admins: '' (the list's own order), 'operator' (grouped), 'name', 'status'
  const byOperator = sort === 'operator';
  const [tab, setTab] = useState('basics');
  const [lang, setLang] = useState(appLang); // the language being edited and previewed
  const idx = offerings.findIndex((o) => o.id === open);
  const item = offerings[idx];
  const adding = open === 'new';
  const shown = adding || Boolean(item);
  const liveOf = (o) => (live || []).find((x) => x.id === o.id);
  const edited = (o) => Boolean(live) && (!liveOf(o) || changedKeys(o, liveOf(o)).size > 0);
  const counts = Object.fromEntries(OFFERING_STATUSES.map((k) => [k, offerings.filter((o) => statusOf(o) === k).length]));
  const chips = [['all', 'All', offerings.length], ...['bookable', 'waitlist', 'draft', 'archived'].filter((k) => counts[k] > 0).map((k) => [k, STATUS_NAMES[k], counts[k]])];
  const byName = (a, b) => a.titleEn.localeCompare(b.titleEn);
  const rows = offerings.filter((o) => filter === 'all' || statusOf(o) === filter);
  if (sort === 'name') rows.sort(byName);
  const STATUS_ORDER = ['bookable', 'waitlist', 'draft', 'archived']; // as the filter chips
  if (sort === 'status') rows.sort((a, b) => STATUS_ORDER.indexOf(statusOf(a)) - STATUS_ORDER.indexOf(statusOf(b)) || byName(a, b));
  // Marketplace (admins): what the storefront at "/" lists, in its order, with two switches per card: on the homepage, on the marketplace.
  // The order is the homepage's too. A card needs a category to sit on the homepage, so switching one on without any files it under Experiences.
  const canMarket = isAdmin && !scoped;
  const market = canMarket && filter === 'market';
  const marketRows = offerings.filter((o) => o.mode !== 'track_only' && ['bookable', 'waitlist'].includes(statusOf(o))).sort((a, b) => (a.sortOrder || 0) - (b.sortOrder || 0) || a.titleEn.localeCompare(b.titleEn));
  const move = (i, by) => {
    const next = [...marketRows];
    next.splice(i + by, 0, next.splice(i, 1)[0]);
    next.forEach((o, n) => (o.sortOrder || 0) !== (n + 1) * 10 && onChange(offerings.indexOf(o), { sortOrder: (n + 1) * 10 }));
  };
  if (canMarket) chips.push(['market', 'Marketplace', marketRows.filter((o) => !o.marketHidden).length]);
  // By operator (admins): the same rows, grouped under each operator's name, names A to Z
  const operatorOf = (o) => (operators || []).find((x) => x.code === o.operatorCode)?.name || 'Descubre Cataño';
  // Each group's name opens that operator's page on the storefront; offerings with no operator open the marketplace
  const pageOf = (name) => `/${(operators || []).find((x) => x.name === name)?.page || ''}`;
  const groups = canMarket && byOperator
    ? [...new Set(rows.map(operatorOf))].sort((a, b) => a.localeCompare(b)).map((name) => [name, rows.filter((o) => operatorOf(o) === name)])
    : [['', rows]];
  const itemChanges = item ? changedKeys(item, liveOf(item)) : new Set();
  // A company sees only its own offerings here, so the homepage's other cards come from the public list
  const [elsewhere, setElsewhere] = useState(null);
  useEffect(() => {
    if (!scoped) return undefined;
    let on = true;
    fetchCards().then((d) => on && setElsewhere(d.offerings || [])).catch(() => {});
    return () => { on = false; };
  }, [scoped]);
  const own = new Set([...(live || []), ...offerings].map(slugOf));
  const homeList = scoped ? [...offerings, ...(elsewhere || []).filter((c) => !own.has(c.slug)).map((c) => ({ id: `public-${c.slug}`, category: c.category, sortOrder: c.sortOrder, status: c.status }))] : offerings;
  const counted = !scoped || Boolean(elsewhere);

  useEffect(() => {
    if (!shown) return undefined;
    const onKey = (e) => e.key === 'Escape' && onOpen(null);
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [shown, onOpen]);

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="font-display text-lg font-semibold text-[#3D3D40]">Offerings</h3>
        <div className="flex items-center gap-3">
          {banner && <span className="text-xs font-semibold text-[#5F7F16]">{banner}</span>}
          <button type="button" aria-expanded={adding} onClick={() => { setTab('basics'); onOpen(adding ? null : 'new'); }} className="px-4 py-2 rounded-full bg-[#FEC008] text-[#3D3D40] text-xs font-semibold cursor-pointer">
            + New
          </button>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-1.5">
        <div className="flex flex-wrap gap-1.5" role="group" aria-label="Status filter">
          {chips.map(([k, text, n]) => (
            <button key={k} type="button" aria-pressed={filter === k} onClick={() => setFilter(k)} className={`px-3 py-1 rounded-full border text-xs font-semibold cursor-pointer ${filter === k ? 'border-[#3D3D40] bg-white text-[#3D3D40]' : 'border-[#D9D9DB] bg-white text-[#636368]'}`}>
              {text} {n}
            </button>
          ))}
        </div>
        {canMarket && !market && (
          <select aria-label="Sort" value={sort} onChange={(e) => setSort(e.target.value)} className={`ml-auto pl-3 pr-1 py-1 rounded-full border text-xs font-semibold cursor-pointer ${sort ? 'border-[#3D3D40] text-[#3D3D40]' : 'border-[#D9D9DB] text-[#636368]'} bg-white`}>
            <option value="">Sort</option>
            <option value="operator">Operator</option>
            <option value="name">Name</option>
            <option value="status">Status</option>
          </select>
        )}
      </div>

      {market && (
        <div className="space-y-2">
          <div className="px-[13px] flex justify-end gap-2 sm:gap-3 text-[10px] font-semibold uppercase tracking-wider text-[#636368]" aria-hidden="true">
            <span className="w-11 sm:w-14 text-center">Home</span>
            <span className="w-11 sm:w-14 text-center">Market</span>
          </div>
          {marketRows.map((o, i) => (
            <div key={o.id} className="w-full p-3 flex items-center gap-2 sm:gap-3 bg-white rounded-2xl border border-[#ECECEC]">
              <span className="w-4 sm:w-5 shrink-0 text-center text-xs font-semibold tabular-nums text-[#636368]">{i + 1}</span>
              {o.heroImage ? <img src={o.heroImage} alt="" loading="lazy" className={`hidden sm:block w-11 h-11 shrink-0 rounded-xl object-cover bg-[#ECECEC] ${o.marketHidden && !homeOn(o) ? 'opacity-40' : ''}`} /> : <span className="hidden sm:block w-11 h-11 shrink-0 rounded-xl bg-[#ECECEC]" />}
              <button type="button" onClick={() => onOpen(o.id)} className={`min-w-0 flex-1 text-left cursor-pointer ${o.marketHidden && !homeOn(o) ? 'opacity-50' : ''}`}>
                <span className="font-display font-semibold text-sm text-[#3D3D40] leading-snug line-clamp-2">{o.titleEn}</span>
                <span className="block text-[11px] text-[#636368] truncate"><OperatorLink inside page={pageOf(operatorOf(o)).slice(1)}>{operatorOf(o)}</OperatorLink> · {STATUS_NAMES[statusOf(o)]}</span>
              </button>
              <span className="shrink-0 flex items-center gap-1">
                <button type="button" aria-label={`Move ${o.titleEn} up`} disabled={i === 0} onClick={() => move(i, -1)} className="w-8 h-8 rounded-full border border-[#D9D9DB] bg-white text-sm text-[#3D3D40] cursor-pointer hover:border-[#3D3D40] disabled:opacity-30 disabled:cursor-default">↑</button>
                <button type="button" aria-label={`Move ${o.titleEn} down`} disabled={i === marketRows.length - 1} onClick={() => move(i, 1)} className="w-8 h-8 rounded-full border border-[#D9D9DB] bg-white text-sm text-[#3D3D40] cursor-pointer hover:border-[#3D3D40] disabled:opacity-30 disabled:cursor-default">↓</button>
              </span>
<Switch on={homeOn(o)} label={`${o.titleEn} on the homepage`} onClick={() => onChange(offerings.indexOf(o), homeOn(o) ? { homeHidden: true } : { homeHidden: false, ...(o.category ? {} : { category: 'exp' }) })} />
              <Switch on={!o.marketHidden} label={`${o.titleEn} on the marketplace`} onClick={() => onChange(offerings.indexOf(o), { marketHidden: !o.marketHidden })} />
            </div>
          ))}
        </div>
      )}

      <div className={market ? 'hidden' : 'space-y-2'}>
        {groups.map(([group, list]) => [
          group && <h4 key={`by-${group}`} className="pt-2 px-1 text-[11px] font-semibold uppercase tracking-wider text-[#636368]"><a href={pageOf(group)} target="_blank" rel="noreferrer" className="underline decoration-[#D9D9DB] underline-offset-2 hover:decoration-[#636368]">{group}</a> <span className="font-normal tabular-nums">{list.length}</span></h4>,
          ...list.map((o) => (
          <button key={o.id} type="button" aria-expanded={open === o.id} onClick={() => onOpen(open === o.id ? null : o.id)} className={`w-full p-3 flex items-center gap-3 text-left bg-white rounded-2xl border cursor-pointer ${open === o.id ? 'border-[#3D3D40] ring-1 ring-[#3D3D40]' : 'border-[#ECECEC] hover:border-[#D9D9DB]'}`}>
            {o.heroImage ? <img src={o.heroImage} alt="" loading="lazy" className="w-11 h-11 shrink-0 rounded-xl object-cover bg-[#ECECEC]" /> : <span className="w-11 h-11 shrink-0 rounded-xl bg-[#ECECEC]" />}
            <span className="min-w-0 flex-1">
              <span className="flex items-center gap-1.5">
                <span className="font-display font-semibold text-sm text-[#3D3D40] leading-snug line-clamp-2">{o.titleEn}</span>
                {edited(o) && <span className="w-1.5 h-1.5 shrink-0 rounded-full bg-[#D9251C]" role="img" aria-label="Unpublished changes" />}
              </span>
              <span className="block text-[11px] text-[#636368] truncate">{canMarket && !byOperator && <span className="font-semibold"><OperatorLink inside page={pageOf(operatorOf(o)).slice(1)}>{operatorOf(o)}</OperatorLink> · </span>}{rowLine(o, typeLabels)}</span>
            </span>
            <span className="shrink-0 flex flex-col-reverse items-end gap-1 sm:flex-row sm:items-center sm:gap-3">
              <span className={`px-2.5 py-0.5 rounded-full text-[11px] font-semibold ${STATUS_TONES[statusOf(o)]}`}>{STATUS_NAMES[statusOf(o)]}</span>
              <span className="min-w-12 text-right text-xs font-semibold tabular-nums">{priceOf(o)}</span>
            </span>
          </button>
          ))
        ])}
      </div>

      {shown && (
        <aside role="dialog" aria-label={adding ? 'New offering' : item.titleEn} className="fixed z-20 top-16 bottom-0 right-0 w-full lg:w-[min(720px,56vw)] flex flex-col bg-white border-l border-[#ECECEC] shadow-[-16px_0_40px_-24px_rgba(61,61,64,0.35)] motion-safe:animate-[panel-in_0.18s_ease-out]">
          <div className="px-5 pt-5 flex items-start justify-between gap-3">
            <div className="min-w-0">
              <h3 className="font-display text-lg font-semibold text-[#3D3D40] leading-tight">{adding ? 'New offering' : item.titleEn}</h3>
              {item && <div className="text-xs text-[#636368] mt-1 truncate">{typeLabels[item.type] || item.type} · {window.location.host}/{slugOf(item)}</div>}
            </div>
            <button type="button" aria-label="Close" onClick={() => onOpen(null)} className="w-8 h-8 shrink-0 rounded-full border border-[#D9D9DB] text-sm text-[#636368] cursor-pointer hover:border-[#3D3D40]">✕</button>
          </div>

          {adding ? (
            <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain p-5">{newForm}</div>
          ) : (
            <>
              <div className="px-5 mt-4 flex gap-4 border-b border-[#ECECEC] overflow-x-auto" role="tablist">
                {TABS.map(([k, text]) => (
                  <button key={k} type="button" role="tab" aria-selected={tab === k} onClick={() => setTab(k)} className={`pb-2 -mb-px border-b-2 text-sm whitespace-nowrap cursor-pointer ${tab === k ? 'border-[#D9251C] text-[#3D3D40] font-semibold' : 'border-transparent text-[#636368] font-medium'}`}>
                    {text}
                    {TAB_KEYS[k].some((key) => itemChanges.has(key)) && <span className="inline-block w-1.5 h-1.5 ml-1 mb-0.5 rounded-full bg-[#D9251C]" role="img" aria-label="Unpublished changes" />}
                  </button>
                ))}
              </div>
              <div className="flex-1 min-h-0 flex">
                <div key={`${item.id}-${tab}`} role="tabpanel" className="flex-1 min-w-0 overflow-y-auto overscroll-contain p-5 space-y-4">
                  <Editor
                    offering={item}
                    live={liveOf(item)}
                    offerings={homeList}
                    counted={counted}
                    tab={tab}
                    isAdmin={isAdmin}
                    operators={operators}
                    locations={locations}
                    canDelete={offerings.length > 1}
                    lang={lang}
                    onLang={setLang}
                    onChange={(patch) => onChange(idx, patch)}
                    onDelete={onDelete}
                    onUpload={onUpload}
                    Fees={Fees}
                  />
                </div>
                <div className="hidden xl:block w-[300px] shrink-0 overflow-y-auto overscroll-contain p-4 border-l border-[#ECECEC] bg-[#FAFAFA]">
                  <Preview offering={item} offerings={homeList} counted={counted} lang={lang} />
                </div>
              </div>
            </>
          )}

          {draft.changes.length > 0 && <DraftBar draft={draft} canRun={canRun} />}
        </aside>
      )}
    </div>
  );
}
