// QR CODES (admin only): one per printed sign, with scans, bookings and sales
import React, { useState } from 'react';
import QRCode from 'qrcode';
import { inputCls, primaryBtn, plainBtn, card, Field, Empty, Chip } from './ui.jsx';

const EMPTY = { isNew: true, code: '', name: '', path: '/', active: true };
const money = (n) => `$${Number(n || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const slug = (v) => v.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40);

async function download(url, code, type) {
  const opts = { margin: 4, errorCorrectionLevel: 'M' };
  const href = type === 'svg'
    ? URL.createObjectURL(new Blob([await QRCode.toString(url, { ...opts, type: 'svg' })], { type: 'image/svg+xml' }))
    : await QRCode.toDataURL(url, { ...opts, width: 1600 });
  Object.assign(document.createElement('a'), { href, download: `wheelz-qr-${code}.${type}` }).click();
  if (type === 'svg') setTimeout(() => URL.revokeObjectURL(href), 1000);
}

function QrForm({ initial, pages, origin, busy, onSave, onCancel }) {
  const [q, setQ] = useState(initial);
  const set = (patch) => setQ((prev) => ({ ...prev, ...patch }));
  return (
    <form onSubmit={(e) => { e.preventDefault(); onSave(q); }} className={`${card} space-y-3`}>
      <h3 className="text-lg font-semibold">{q.isNew ? 'New QR code' : `Edit ${initial.name}`}</h3>
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <Field label="Name *">
          <input required className={inputCls} placeholder="Ferry terminal sign" value={q.name} onChange={(e) => set({ name: e.target.value, ...(q.isNew && (!q.code || q.code === slug(q.name)) ? { code: slug(e.target.value) } : {}) })} />
        </Field>
        <Field label="Short code *">
          <input required disabled={!q.isNew} className={`${inputCls} font-mono`} placeholder="ferry" value={q.code} onChange={(e) => set({ code: e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, '') })} />
        </Field>
        <Field label="Opens *">
          <select className={inputCls} value={q.path} onChange={(e) => set({ path: e.target.value })}>
            {pages.map(([path, label]) => <option key={path} value={path}>{label}</option>)}
          </select>
        </Field>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-xs font-mono text-[#636368] break-all">{origin}/q/{q.code}</span>
        <div className="flex gap-2">
          <button type="button" onClick={onCancel} className={plainBtn}>Cancel</button>
          <button type="submit" disabled={busy} className={primaryBtn}>{busy ? 'Saving…' : 'Save QR code'}</button>
        </div>
      </div>
    </form>
  );
}

export default function QrPanel({ codes, locations, origin, busy, onSave }) {
  const [editing, setEditing] = useState(null);
  const pages = [['/', 'All experiences'], ...locations.map((l) => [`/${l.id}`, `${l.name} (/${l.id})`])];
  const pageName = (path) => pages.find(([p]) => p === path)?.[1] || path;
  return (
    <div className="space-y-4">
      {!editing && <div className="flex justify-end"><button type="button" onClick={() => setEditing(EMPTY)} className={primaryBtn}>+ New QR code</button></div>}
      {editing && <QrForm key={editing.code || 'new'} initial={editing} pages={pages} origin={origin} busy={busy} onCancel={() => setEditing(null)} onSave={async (q) => (await onSave(q)) && setEditing(null)} />}
      {!codes.length && !editing && <Empty>No QR codes yet.</Empty>}
      {codes.map((c) => (
        <div key={c.code} className={`${card} flex flex-wrap items-center justify-between gap-4`}>
          <div className="text-xs space-y-1 min-w-0">
            <div className="flex flex-wrap items-center gap-2 text-sm"><span className="font-semibold">{c.name}</span>{!c.active && <Chip>Off</Chip>}</div>
            <div className="font-mono break-all">{origin}/q/{c.code}</div>
            <div className="text-[#636368]">Opens {pageName(c.path)}</div>
          </div>
          <dl className="grid grid-cols-4 gap-4 text-xs">
            {[['Scans', c.scans], ['Bookings', c.bookings], ['Conversion', c.scans ? `${((c.bookings / c.scans) * 100).toFixed(1)}%` : '—'], ['Sales', money(c.sales)]].map(([label, value]) => (
              <div key={label}><dt className="text-[#636368]">{label}</dt><dd className="text-base font-semibold tabular-nums">{value}</dd></div>
            ))}
          </dl>
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={() => download(`${origin}/q/${c.code}`, c.code, 'png')} className={plainBtn}>PNG</button>
            <button type="button" onClick={() => download(`${origin}/q/${c.code}`, c.code, 'svg')} className={plainBtn}>SVG</button>
            <button type="button" onClick={() => setEditing({ ...c, isNew: false })} className={plainBtn}>Edit</button>
            <button type="button" disabled={busy} onClick={() => onSave({ ...c, isNew: false, active: !c.active })} className={plainBtn}>{c.active ? 'Turn off' : 'Turn on'}</button>
          </div>
        </div>
      ))}
    </div>
  );
}
