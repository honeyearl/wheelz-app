// SCOOTERS: where each one is, who has it, and its maintenance record
import React, { useState } from 'react';
import { prDate } from './Manifests.jsx';
import { inputCls, primaryBtn, plainBtn, card, Field, Empty, Chip } from './ui.jsx';
import OperatorLink from './OperatorLink.jsx';
import { pagesOf } from './operatorPages.js';

const STATUS = { available: ['ok', 'Ready'], maintenance: ['due', 'In maintenance'], retired: ['muted', 'Retired'] };
const KINDS = ['Inspection', 'Tires', 'Brakes', 'Battery', 'Lights', 'Repair', 'Cleaning', 'Damage', 'Other']; // same list as server/fleet.js
const EMPTY = { isNew: true, id: '', model: 'Segway C80', color: 'Yellow', rearSeat: false, location: 'Cataño', operatorCode: '', status: 'available', plate: '', nextServiceOn: '', notes: '' };
const spent = (s) => s.log.reduce((n, l) => n + l.cost, 0);

function ScooterForm({ initial, operators, locations, busy, onSave, onCancel }) {
  const [s, setS] = useState(initial);
  const bind = (k) => ({ value: s[k] ?? '', onChange: (e) => setS((prev) => ({ ...prev, [k]: e.target.value })) });
  return (
    <form onSubmit={(e) => { e.preventDefault(); onSave(s); }} className={`${card} space-y-3`}>
      <h3 className="text-lg font-semibold">{s.isNew ? 'Add a scooter' : `Edit ${initial.id}`}</h3>
      <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
        <Field label="Scooter number *"><input required disabled={!s.isNew} className={`${inputCls} uppercase`} placeholder="C80-01" {...bind('id')} /></Field>
        <Field label="Model"><input className={inputCls} {...bind('model')} /></Field>
        <Field label="Color"><input className={inputCls} list="scooter-colors" {...bind('color')} /></Field>
        <Field label="Location"><input className={inputCls} list="scooter-places" {...bind('location')} /></Field>
        {operators.length > 0 && (
          <Field label="Who has it">
            <select className={inputCls} {...bind('operatorCode')}>
              <option value="">Descubre</option>
              {operators.map((o) => <option key={o.code} value={o.code}>{o.name}</option>)}
            </select>
          </Field>
        )}
        <Field label="Status">
          <select className={inputCls} {...bind('status')}>{Object.entries(STATUS).map(([k, [, text]]) => <option key={k} value={k}>{text}</option>)}</select>
        </Field>
        <Field label="Plate or serial number"><input className={inputCls} {...bind('plate')} /></Field>
        <Field label="Next service date"><input type="date" className={inputCls} {...bind('nextServiceOn')} /></Field>
        <label className="flex items-center gap-2 text-xs font-semibold cursor-pointer sm:pt-5">
          <input type="checkbox" className="accent-[#3D3D40]" checked={s.rearSeat} onChange={(e) => setS((prev) => ({ ...prev, rearSeat: e.target.checked }))} />
          Has rear seat
        </label>
        <Field label="Notes" className="col-span-2 sm:col-span-3"><input className={inputCls} {...bind('notes')} /></Field>
      </div>
      <datalist id="scooter-colors"><option value="Yellow" /><option value="Blue" /></datalist>
      <datalist id="scooter-places">{locations.map((l) => <option key={l.id} value={l.name} />)}</datalist>
      <div className="flex justify-end gap-2">
        <button type="button" onClick={onCancel} className={plainBtn}>Cancel</button>
        <button type="submit" disabled={busy} className={primaryBtn}>{busy ? 'Saving…' : 'Save scooter'}</button>
      </div>
    </form>
  );
}

function MaintenanceRecord({ scooter: s, busy, onLog }) {
  const [f, setF] = useState({ doneOn: prDate(), kind: 'Inspection', note: '', cost: '', nextServiceOn: s.nextServiceOn || '', status: s.status });
  const bind = (k) => ({ value: f[k], onChange: (e) => setF((prev) => ({ ...prev, [k]: e.target.value })) });
  const submit = async (e) => {
    e.preventDefault();
    if (await onLog({ scooterId: s.id, ...f })) setF((prev) => ({ ...prev, note: '', cost: '' }));
  };
  return (
    <div className="border-t border-[#ECECEC] pt-4 space-y-3">
      <form onSubmit={submit} className="grid grid-cols-2 sm:grid-cols-4 gap-3 items-end">
        <Field label="Date done"><input required type="date" max={prDate()} className={inputCls} {...bind('doneOn')} /></Field>
        <Field label="Work"><select className={inputCls} {...bind('kind')}>{KINDS.map((k) => <option key={k}>{k}</option>)}</select></Field>
        <Field label="Cost ($)"><input type="number" min="0" step="0.01" className={inputCls} {...bind('cost')} /></Field>
        <Field label="Next service"><input type="date" className={inputCls} {...bind('nextServiceOn')} /></Field>
        <Field label="What was done" className="col-span-2"><input className={inputCls} {...bind('note')} /></Field>
        {s.status !== 'retired' ? (
          <Field label="Scooter is now"><select className={inputCls} {...bind('status')}><option value="available">Ready</option><option value="maintenance">In maintenance</option></select></Field>
        ) : <span />}
        <button type="submit" disabled={busy} className={primaryBtn}>{busy ? 'Saving…' : 'Add to record'}</button>
      </form>
      {s.log.length === 0 && <p className="text-xs text-[#636368]">No maintenance recorded yet.</p>}
      <ul className="text-xs divide-y divide-[#F0F0F0]">
        {s.log.map((l) => (
          <li key={l.id} className="py-2 flex justify-between gap-3">
            <span><strong>{l.doneOn}</strong> • {l.kind}{l.note ? `: ${l.note}` : ''} <span className="text-[#636368]">({l.by})</span></span>
            <span className="tabular-nums">{l.cost ? `$${l.cost.toFixed(2)}` : ''}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

async function downloadFleet(fleet, names) {
  const { buildXlsx, S } = await import('./xlsx.js');
  const last = Math.max(2, 1 + fleet.reduce((n, s) => n + s.log.length, 0));
  const head = (cells) => ({ cells, s: S.header, height: 30 });
  const scooterRow = (s, i) => ({
    cells: [
      s.id, s.model, s.color || '', s.rearSeat ? 'Yes' : 'No', s.location || '', names[s.operatorCode] || 'Descubre', STATUS[s.status][1], s.plate || '', s.nextServiceOn || '',
      { f: `COUNTIFS(Maintenance!$A$2:$A$${last},A${i + 2})`, v: s.log.length },
      { f: `SUMIFS(Maintenance!$E$2:$E$${last},Maintenance!$A$2:$A$${last},A${i + 2})`, v: spent(s), s: S.usd },
      s.notes || ''
    ]
  });
  const blob = buildXlsx([
    {
      name: 'Scooters',
      widths: [12, 14, 10, 10, 16, 14, 16, 18, 14, 12, 14, 34],
      freezeHeader: true,
      autoFilter: `A1:L${fleet.length + 1}`,
      rows: [
        head(['Number', 'Model', 'Color', 'Rear seat', 'Location', 'Who has it', 'Status', 'Plate / serial', 'Next service', 'Jobs done', 'Total spent', 'Notes']),
        ...fleet.map(scooterRow)
      ]
    },
    {
      name: 'Maintenance',
      widths: [12, 12, 14, 44, 12, 30],
      freezeHeader: true,
      autoFilter: `A1:F${last}`,
      rows: [
        head(['Scooter', 'Date done', 'Work', 'What was done', 'Cost', 'Recorded by']),
        ...fleet.flatMap((s) => s.log.map((l) => ({ cells: [s.id, l.doneOn, l.kind, l.note || '', { v: l.cost, s: S.usd }, l.by || ''] })))
      ]
    }
  ]);
  const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(blob), download: `Wheelz-scooters-${prDate()}.xlsx` });
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

export default function FleetPanel({ fleet, operators, locations, isAdmin, canEdit, busy, onSave, onLog }) {
  const [editing, setEditing] = useState(null);
  const [open, setOpen] = useState(null);
  const names = Object.fromEntries(operators.map((o) => [o.code, o.name]));
  const pages = pagesOf(operators);
  const today = prDate();
  const active = fleet.filter((s) => s.status !== 'retired');
  const placeOf = (s) => s.location || 'No location';
  const places = [...new Set(active.map(placeOf))].map((p) => [p, active.filter((s) => placeOf(s) === p)]);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-end gap-2">
        <div className="flex gap-2">
          {fleet.length > 0 && <button type="button" onClick={() => downloadFleet(fleet, names)} className={plainBtn}>Download Excel</button>}
          {canEdit && !editing && <button type="button" onClick={() => setEditing(EMPTY)} className={primaryBtn}>+ Add scooter</button>}
        </div>
      </div>

      {places.length > 0 && (
        <div className="grid gap-3 grid-cols-[repeat(auto-fit,minmax(170px,1fr))]">
          {places.map(([place, list]) => (
            <div key={place} className={card}>
              <div className="text-[11px] font-medium uppercase tracking-wider text-[#636368]">{place}</div>
              <div className="text-2xl font-semibold tabular-nums">{list.filter((s) => s.status === 'available').length} <span className="text-sm font-normal text-[#636368]">of {list.length} ready</span></div>
              <div className="text-xs text-[#636368]">{list.filter((s) => s.rearSeat).length} with rear seat</div>
            </div>
          ))}
        </div>
      )}

      {editing && (
        <ScooterForm
          key={editing.id || 'new'}
          initial={editing}
          operators={operators}
          locations={locations}
          busy={busy === 'saveScooter'}
          onCancel={() => setEditing(null)}
          onSave={async (s) => (await onSave({ ...s, id: s.id.toUpperCase() })) && setEditing(null)}
        />
      )}
      {!fleet.length && !editing && <Empty>No scooters yet.</Empty>}

      {fleet.map((s) => {
        const overdue = s.nextServiceOn && s.nextServiceOn <= today && s.status !== 'retired';
        const details = [
          s.location,
          isAdmin && <>with <OperatorLink page={pages[names[s.operatorCode] ? s.operatorCode : '']}>{names[s.operatorCode] || 'Descubre'}</OperatorLink></>,
          !overdue && s.nextServiceOn && `next service ${s.nextServiceOn}`,
          spent(s) > 0 && `$${spent(s).toFixed(2)} spent`,
          s.notes
        ];
        return (
          <div key={s.id} className={`${card} space-y-4`}>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="text-xs space-y-1">
                <div className="flex flex-wrap items-center gap-2 text-sm">
                  <span className="font-semibold">{s.id}</span>
                  <Chip tone={STATUS[s.status][0]}>{STATUS[s.status][1]}</Chip>
                  {overdue && <Chip tone="bad">Service due {s.nextServiceOn}</Chip>}
                </div>
                <div>{[s.color, s.model, s.rearSeat ? 'rear seat' : 'no rear seat'].filter(Boolean).join(' • ')}</div>
                <div className="text-[#636368]">{details.filter(Boolean).map((d, i) => <React.Fragment key={i}>{i > 0 && ' • '}{d}</React.Fragment>)}</div>
              </div>
              <div className="flex gap-2">
                <button type="button" aria-expanded={open === s.id} onClick={() => setOpen(open === s.id ? null : s.id)} className={plainBtn}>{open === s.id ? 'Close' : `Maintenance (${s.log.length})`}</button>
                {canEdit && <button type="button" onClick={() => { setEditing({ ...s, isNew: false }); window.scrollTo({ top: 0, behavior: 'smooth' }); }} className={plainBtn}>Edit</button>}
              </div>
            </div>
            {open === s.id && <MaintenanceRecord scooter={s} busy={busy === 'logMaintenance'} onLog={onLog} />}
          </div>
        );
      })}
    </div>
  );
}
