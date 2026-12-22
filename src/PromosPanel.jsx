// PROMO CODES (admin only): percent off, dollars off, or dollars off each rental hour
import React, { useState } from 'react';
import { describePromo } from '../shared/pricing.js';
import { prDate } from './Manifests.jsx';
import { inputCls, primaryBtn, plainBtn, card, Field, Empty, Chip } from './ui.jsx';

const EMPTY = { isNew: true, code: '', kind: 'percent', value: '', expiresOn: '', maxUses: '', offeringIds: [], active: true };
const KINDS = [
  ['percent', '% off', 'Percent'],
  ['amount', '$ off the booking', 'Dollars'],
  ['hourly', '$ off each rental hour', 'Dollars per hour']
];

function PromoForm({ initial, offerings, busy, onSave, onCancel }) {
  const [p, setP] = useState(initial);
  const set = (patch) => setP((prev) => ({ ...prev, ...patch }));
  const choices = p.kind === 'hourly' ? offerings.filter((o) => o.type === 'duration_rental') : offerings;
  const toggle = (id) => set({ offeringIds: p.offeringIds.includes(id) ? p.offeringIds.filter((x) => x !== id) : [...p.offeringIds, id] });

  return (
    <form onSubmit={(e) => { e.preventDefault(); onSave(p); }} className={`${card} space-y-4`}>
      <h3 className="text-lg font-semibold">{p.isNew ? 'New promo code' : `Edit ${initial.code}`}</h3>
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <Field label="Code *">
          <input required disabled={!p.isNew} className={`${inputCls} font-mono uppercase`} placeholder="SUMMER15" value={p.code} onChange={(e) => set({ code: e.target.value.toUpperCase().replace(/[^A-Z0-9-]/g, '') })} />
        </Field>
        <Field label="Discount type *">
          <select className={inputCls} value={p.kind} onChange={(e) => set({ kind: e.target.value, offeringIds: [] })}>
            {KINDS.map(([k, name]) => <option key={k} value={k}>{name}</option>)}
          </select>
        </Field>
        <Field label={`${KINDS.find(([k]) => k === p.kind)[2]} *`}>
          <input required type="number" min="0.01" step="0.01" max={p.kind === 'percent' ? 100 : undefined} className={inputCls} value={p.value} onChange={(e) => set({ value: e.target.value })} />
        </Field>
        <Field label="Last day it works (optional)">
          <input type="date" className={inputCls} value={p.expiresOn || ''} onChange={(e) => set({ expiresOn: e.target.value })} />
        </Field>
        <Field label="Maximum uses (optional)">
          <input type="number" min="1" step="1" placeholder="Unlimited" className={inputCls} value={p.maxUses ?? ''} onChange={(e) => set({ maxUses: e.target.value })} />
        </Field>
      </div>
      <fieldset className="text-xs">
        <legend className="font-semibold mb-1.5">Works on <span className="font-normal text-[#636368]">(leave all unchecked for {p.kind === 'hourly' ? 'every hourly rental' : 'every experience'})</span></legend>
        <div className="flex flex-wrap gap-x-4 gap-y-1.5">
          {choices.map((o) => (
            <label key={o.id} className="flex items-center gap-1.5 cursor-pointer">
              <input type="checkbox" className="accent-[#3D3D40]" checked={p.offeringIds.includes(o.id)} onChange={() => toggle(o.id)} />
              {o.titleEn}
            </label>
          ))}
        </div>
      </fieldset>
      <div className="flex justify-end gap-2">
        <button type="button" onClick={onCancel} className={plainBtn}>Cancel</button>
        <button type="submit" disabled={busy} className={primaryBtn}>{busy ? 'Saving…' : 'Save code'}</button>
      </div>
    </form>
  );
}

export default function PromosPanel({ promos, offerings, busy, onSave }) {
  const [editing, setEditing] = useState(null);
  const titles = Object.fromEntries(offerings.map((o) => [o.id, o.titleEn]));
  const today = prDate();
  const status = (p) => {
    if (!p.active) return ['muted', 'Off'];
    if (p.expiresOn && p.expiresOn < today) return ['bad', 'Expired'];
    if (p.maxUses && p.uses >= p.maxUses) return ['bad', 'Used up'];
    return ['ok', 'Active'];
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs text-[#636368] max-w-xl">Customers type the code at checkout. Discounts come off the experience price before taxes. Fees and deposits stay the same.</p>
        {!editing && <button type="button" onClick={() => setEditing(EMPTY)} className={primaryBtn}>+ New code</button>}
      </div>
      {editing && <PromoForm key={editing.code || 'new'} initial={editing} offerings={offerings} busy={busy} onCancel={() => setEditing(null)} onSave={async (p) => (await onSave(p)) && setEditing(null)} />}
      {!promos.length && !editing && <Empty>No promo codes yet.</Empty>}
      {promos.map((p) => {
        const [tone, text] = status(p);
        return (
          <div key={p.code} className={`${card} flex flex-wrap items-center justify-between gap-3`}>
            <div className="text-xs space-y-0.5">
              <div className="flex items-center gap-2 text-sm"><span className="font-mono font-semibold">{p.code}</span><Chip tone={tone}>{text}</Chip></div>
              <div>{describePromo(p)}{p.offeringIds.length ? ` on ${p.offeringIds.map((id) => titles[id] || id).join(', ')}` : ''}</div>
              <div className="text-[#636368]">Uses: {p.uses}{p.maxUses ? ` of ${p.maxUses}` : ''}{p.expiresOn ? ` • ends ${p.expiresOn}` : ''}</div>
            </div>
            <div className="flex gap-2">
              <button type="button" onClick={() => setEditing({ ...p, isNew: false })} className={plainBtn}>Edit</button>
              <button type="button" disabled={busy} onClick={() => onSave({ ...p, active: !p.active })} className={plainBtn}>{p.active ? 'Turn off' : 'Turn on'}</button>
            </div>
          </div>
        );
      })}
    </div>
  );
}
