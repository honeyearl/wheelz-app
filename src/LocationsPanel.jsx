// Pickup locations: address, who runs them, and how many scooters are shared there
import React, { useState } from 'react';
import { inputCls, primaryBtn, plainBtn, card, Field } from './ui.jsx';
import OperatorLink from './OperatorLink.jsx';
import { pagesOf } from './operatorPages.js';

const EMPTY = { id: '', name: '', address: '', operatorCode: '', scooters: '', jumpSeats: '' };

function LocationForm({ initial, operators, busy, onSave, onCancel }) {
  const [l, setL] = useState({ ...initial, scooters: initial.scooters ?? '', jumpSeats: initial.jumpSeats ?? '' });
  const bind = (k) => ({ value: l[k], onChange: (e) => setL((prev) => ({ ...prev, [k]: e.target.value })) });
  return (
    <form onSubmit={(e) => { e.preventDefault(); onSave(l); }} className={`${card} grid grid-cols-1 sm:grid-cols-3 gap-3 items-end`}>
      <Field label="Location *"><input required className={inputCls} {...bind('name')} /></Field>
      <Field label="Address *" className="sm:col-span-2"><input required className={inputCls} {...bind('address')} /></Field>
      <Field label="Operated by">
        <select className={inputCls} {...bind('operatorCode')}><option value="">Descubre</option>{operators.map((o) => <option key={o.code} value={o.code}>{o.name}</option>)}</select>
      </Field>
      <Field label="Scooters to rent"><input type="number" min="0" max="500" step="1" className={inputCls} {...bind('scooters')} /></Field>
      <Field label="With jump seat"><input type="number" min="0" max="500" step="1" className={inputCls} {...bind('jumpSeats')} /></Field>
      <div className="flex justify-end gap-2">
        <button type="button" onClick={onCancel} className={plainBtn}>Cancel</button>
        <button type="submit" disabled={busy} className={primaryBtn}>{busy ? 'Saving…' : 'Save location'}</button>
      </div>
    </form>
  );
}

export default function LocationsPanel({ locations, operators, available, busy, onSave }) {
  const [editing, setEditing] = useState(null);
  const names = Object.fromEntries(operators.map((o) => [o.code, o.name]));
  const pages = pagesOf(operators);
  return (
    <section className="space-y-3" aria-label="Locations">
      <div className="flex items-center justify-between">
        <h3 className="text-sm font-semibold">Locations</h3>
        {!editing && <button type="button" onClick={() => setEditing(EMPTY)} className={plainBtn}>+ Add location</button>}
      </div>
      {editing && <LocationForm key={editing.id} initial={editing} operators={operators} busy={busy} onCancel={() => setEditing(null)} onSave={async (l) => (await onSave(l)) && setEditing(null)} />}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        {locations.map((l) => (
          <div key={l.id} className={`${card} text-xs space-y-2 flex flex-col justify-between`}>
            <div className="space-y-1">
              <div className="text-sm font-semibold">{l.name}</div>
              <div className="text-[#636368]">{l.address}</div>
              <div className="text-[#636368]"><OperatorLink page={pages[names[l.operatorCode] ? l.operatorCode : '']}>{names[l.operatorCode] || 'Descubre'}</OperatorLink></div>
            </div>
            <div className="flex items-end justify-between gap-2">
              <div>
                <div className="text-2xl font-semibold tabular-nums">{available(l.id) ?? 'Not set'}</div>
                <div className="text-[#636368]">{[available(l.id) == null ? '' : 'bookable', l.jumpSeats > 0 ? `${l.jumpSeats} with jump seat` : '', l.inMaintenance > 0 ? `${l.inMaintenance} in maintenance` : ''].filter(Boolean).join(', ')}</div>
              </div>
              <button type="button" aria-label={`Edit ${l.name}`} onClick={() => setEditing(l)} className={plainBtn}>Edit</button>
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}
