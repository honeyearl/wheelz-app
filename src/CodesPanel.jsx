// CODES (admin): one code can take money off, credit a partner, and open a page from a printed QR
import React, { useState } from 'react';
import QRCode from 'qrcode';
import { describePromo } from '../shared/pricing.js';
import { prDate } from './Manifests.jsx';
import { inputCls, primaryBtn, plainBtn, card, Field, Empty, Chip } from './ui.jsx';

export const PAGES = [['/', 'Home'], ['/srpr', 'SRPR'], ['/all', 'All']];
const EMPTY = { isNew: true, code: '', name: '', path: '/', active: true, discount: null, commission: '', email: '', payoutMethod: '' };
const DISCOUNT = { kind: 'percent', value: '', expiresOn: '', maxUses: '', offeringIds: [], rules: [] };
const KINDS = [['', 'None'], ['percent', '% off'], ['amount', '$ off'], ['hourly', '$ off per hour']];
const money = (n) => `$${Number(n || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const clean = (v) => v.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase().replace(/[^A-Z0-9-]/g, '').slice(0, 40);

async function download(url, code, type) {
  const opts = { margin: 4, errorCorrectionLevel: 'M' };
  const href = type === 'svg'
    ? URL.createObjectURL(new Blob([await QRCode.toString(url, { ...opts, type: 'svg' })], { type: 'image/svg+xml' }))
    : await QRCode.toDataURL(url, { ...opts, width: 1600 });
  Object.assign(document.createElement('a'), { href, download: `wheelz-${code.toLowerCase()}.${type}` }).click();
  if (type === 'svg') setTimeout(() => URL.revokeObjectURL(href), 1000);
}

function CodeForm({ initial, offerings, busy, onSave, onCancel }) {
  const [c, setC] = useState(initial);
  const set = (patch) => setC((prev) => ({ ...prev, ...patch }));
  const d = c.discount;
  const setD = (patch) => set({ discount: { ...d, ...patch } });
  const choices = d?.kind === 'hourly' ? offerings.filter((o) => o.type === 'duration_rental') : offerings;
  const toggle = (id) => setD({ offeringIds: d.offeringIds.includes(id) ? d.offeringIds.filter((x) => x !== id) : [...d.offeringIds, id] });
  const rules = d?.rules || [];
  const setRule = (i, patch) => setD({ rules: rules.map((r, j) => (j === i ? { ...r, ...patch } : r)) });
  const isRental = (id) => offerings.find((o) => o.id === id)?.type === 'duration_rental';

  return (
    <form onSubmit={(e) => { e.preventDefault(); onSave(c); }} className={`${card} space-y-4`}>
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <Field label="Name *">
          <input required className={inputCls} placeholder="Ferry sign" value={c.name} onChange={(e) => set({ name: e.target.value, ...(c.isNew && (!c.code || c.code === clean(c.name)) ? { code: clean(e.target.value) } : {}) })} />
        </Field>
        <Field label="Code *">
          <input required minLength={3} disabled={!c.isNew} className={`${inputCls} font-mono`} placeholder="FERRY" value={c.code} onChange={(e) => set({ code: clean(e.target.value) })} />
        </Field>
        <Field label="Opens">
          <select className={inputCls} value={c.path} onChange={(e) => set({ path: e.target.value })}>
            {PAGES.map(([path, label]) => <option key={path} value={path}>{label} ({path})</option>)}
          </select>
        </Field>
        <Field label="Discount">
          <select className={inputCls} value={d?.kind || ''} onChange={(e) => set({ discount: e.target.value ? { ...DISCOUNT, ...d, kind: e.target.value, offeringIds: [] } : null })}>
            {KINDS.map(([k, name]) => <option key={k} value={k}>{name}</option>)}
          </select>
        </Field>
        {d && (
          <>
            <Field label={d.kind === 'percent' ? 'Percent *' : 'Dollars *'}>
              <input required type="number" min="0.01" step="0.01" max={d.kind === 'percent' ? 100 : undefined} className={inputCls} value={d.value} onChange={(e) => setD({ value: e.target.value })} />
            </Field>
            <Field label="Ends">
              <input type="date" className={inputCls} value={d.expiresOn || ''} onChange={(e) => setD({ expiresOn: e.target.value })} />
            </Field>
            <Field label="Max uses">
              <input type="number" min="1" step="1" placeholder="Unlimited" className={inputCls} value={d.maxUses ?? ''} onChange={(e) => setD({ maxUses: e.target.value })} />
            </Field>
          </>
        )}
        <Field label="Commission %">
          <input type="number" min="0" max="50" step="0.5" placeholder="0" className={inputCls} value={c.commission} onChange={(e) => set({ commission: e.target.value })} />
        </Field>
        {Number(c.commission) > 0 && (
          <>
            <Field label="Partner email">
              <input type="email" className={inputCls} value={c.email} onChange={(e) => set({ email: e.target.value })} />
            </Field>
            <Field label="Pay by">
              <input className={inputCls} placeholder="ATH Móvil 787-555-0101" value={c.payoutMethod} onChange={(e) => set({ payoutMethod: e.target.value })} />
            </Field>
          </>
        )}
      </div>
      {d && (
        <fieldset className="text-xs">
          <legend className="font-semibold mb-1.5">Limit to</legend>
          <div className="flex flex-wrap gap-x-4 gap-y-1.5">
            {choices.map((o) => (
              <label key={o.id} className="flex items-center gap-1.5 cursor-pointer">
                <input type="checkbox" className="accent-[#3D3D40]" checked={d.offeringIds.includes(o.id)} onChange={() => toggle(o.id)} />
                {o.titleEn}
              </label>
            ))}
          </div>
        </fieldset>
      )}
      {d && (
        <fieldset className="text-xs space-y-2">
          <legend className="font-semibold mb-1.5">By offering</legend>
          {rules.map((r, i) => (
            <div key={i} className="grid grid-cols-1 sm:grid-cols-[1fr_9rem_7rem_auto] gap-2 items-center">
              <select required aria-label={`Offering ${i + 1}`} className={inputCls} value={r.offeringId} onChange={(e) => setRule(i, { offeringId: e.target.value, ...(r.kind === 'hourly' && !isRental(e.target.value) ? { kind: 'amount' } : {}) })}>
                <option value="">Offering</option>
                {offerings.filter((o) => o.id === r.offeringId || !rules.some((x) => x.offeringId === o.id)).map((o) => <option key={o.id} value={o.id}>{o.titleEn}</option>)}
              </select>
              <select aria-label={`Discount ${i + 1}`} className={inputCls} value={r.kind} onChange={(e) => setRule(i, { kind: e.target.value })}>
                {KINDS.filter(([k]) => k && (k !== 'hourly' || isRental(r.offeringId))).map(([k, name]) => <option key={k} value={k}>{name}</option>)}
              </select>
              <input required aria-label={r.kind === 'percent' ? `Percent ${i + 1}` : `Dollars ${i + 1}`} type="number" min="0.01" step="0.01" max={r.kind === 'percent' ? 100 : undefined} className={inputCls} value={r.value} onChange={(e) => setRule(i, { value: e.target.value })} />
              <button type="button" onClick={() => setD({ rules: rules.filter((_, j) => j !== i) })} className={plainBtn}>Remove</button>
            </div>
          ))}
          {rules.length < offerings.length && <button type="button" onClick={() => setD({ rules: [...rules, { offeringId: '', kind: 'amount', value: '' }] })} className={plainBtn}>+ Add offering</button>}
        </fieldset>
      )}
      <div className="flex justify-end gap-2">
        <button type="button" onClick={onCancel} className={plainBtn}>Cancel</button>
        <button type="submit" disabled={busy} className={primaryBtn}>{busy ? 'Saving…' : 'Save'}</button>
      </div>
    </form>
  );
}

function CodeRow({ code: c, origin, titles, busy, onEdit, onToggle, onPayout }) {
  const [copied, setCopied] = useState(false);
  const [paying, setPaying] = useState(false);
  const [reference, setReference] = useState('');
  const link = `${origin}/q/${c.code.toLowerCase()}`;
  const d = c.discount;
  const today = prDate();
  const ended = d && ((d.expiresOn && d.expiresOn < today) || (d.maxUses && d.uses >= d.maxUses));
  const does = [
    d && `${describePromo(d)}${d.offeringIds.length ? ` on ${d.offeringIds.map((id) => titles[id] || id).join(', ')}` : ''}${(d.rules || []).map((r) => `; ${describePromo(r)} on ${titles[r.offeringId] || r.offeringId}`).join('')}${d.maxUses ? `, ${d.uses} of ${d.maxUses} used` : ''}${d.expiresOn ? `, ends ${d.expiresOn}` : ''}`,
    c.commission > 0 && `${c.commission}% commission`,
    `opens ${c.path}`
  ].filter(Boolean).join(' • ');
  const copy = () => {
    navigator.clipboard?.writeText(link).catch(() => {});
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };
  const stats = [['Scans', c.scans], ['Bookings', c.bookings], ['Sales', money(c.sales)], ...(c.commission > 0 || c.owed > 0 || c.paidOut > 0 ? [['Owed', money(c.owed)], ['Paid', money(c.paidOut)]] : [])];

  return (
    <div className={`${card} space-y-3`}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="text-xs space-y-1 min-w-0">
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <span className="font-semibold">{c.name}</span>
            {c.name !== c.code && <span className="font-mono">{c.code}</span>}
            {!c.active ? <Chip>Off</Chip> : ended ? <Chip tone="bad">Ended</Chip> : null}
          </div>
          <div>{does}</div>
          <div className="font-mono text-[#636368] break-all">{link}</div>
        </div>
        <dl className="flex flex-wrap gap-x-5 gap-y-2 text-xs">
          {stats.map(([label, value]) => (
            <div key={label}><dt className="text-[#636368]">{label}</dt><dd className="text-base font-semibold tabular-nums">{value}</dd></div>
          ))}
        </dl>
      </div>
      <div className="flex flex-wrap gap-2">
        <button type="button" onClick={copy} className={plainBtn}>{copied ? 'Copied' : 'Copy link'}</button>
        <button type="button" onClick={() => download(link, c.code, 'png')} className={plainBtn}>PNG</button>
        <button type="button" onClick={() => download(link, c.code, 'svg')} className={plainBtn}>SVG</button>
        <button type="button" onClick={onEdit} className={plainBtn}>Edit</button>
        <button type="button" disabled={busy} onClick={onToggle} className={plainBtn}>{c.active ? 'Turn off' : 'Turn on'}</button>
        {c.owed > 0 && !paying && <button type="button" onClick={() => setPaying(true)} className={primaryBtn}>Pay {money(c.owed)}</button>}
      </div>
      {paying && (
        <div className="flex flex-wrap items-center gap-2">
          <input className={`${inputCls} flex-1 min-w-[12rem]`} value={reference} placeholder={`Reference${c.payoutMethod ? ` (${c.payoutMethod})` : ''}`} onChange={(e) => setReference(e.target.value)} />
          <button type="button" onClick={() => setPaying(false)} className={plainBtn}>Cancel</button>
          <button type="button" disabled={busy} onClick={async () => (await onPayout(c, reference)) && setPaying(false)} className={primaryBtn}>{busy ? 'Saving…' : `Mark ${money(c.owed)} paid`}</button>
        </div>
      )}
    </div>
  );
}

export default function CodesPanel({ codes, payouts, offerings, origin, busy, onSave, onPayout }) {
  const [editing, setEditing] = useState(null);
  const titles = Object.fromEntries(offerings.map((o) => [o.id, o.titleEn]));
  const names = Object.fromEntries(codes.map((c) => [c.code, c.name]));
  const forForm = (c) => ({ ...c, isNew: false, commission: c.commission || '', discount: c.discount && { ...c.discount, expiresOn: c.discount.expiresOn || '', maxUses: c.discount.maxUses ?? '' } });

  return (
    <div className="space-y-4">
      {!editing && <div className="flex justify-end"><button type="button" onClick={() => setEditing(EMPTY)} className={primaryBtn}>+ New code</button></div>}
      {editing && <CodeForm key={editing.code || 'new'} initial={editing} offerings={offerings} busy={busy} onCancel={() => setEditing(null)} onSave={async (c) => (await onSave(c)) && setEditing(null)} />}
      {!codes.length && !editing && <Empty>No codes yet.</Empty>}
      {codes.map((c) => (
        <CodeRow key={c.code} code={c} origin={origin} titles={titles} busy={busy} onEdit={() => setEditing(forForm(c))} onToggle={() => onSave({ ...forForm(c), active: !c.active })} onPayout={onPayout} />
      ))}
      {payouts.length > 0 && (
        <details className={card}>
          <summary className="text-sm font-semibold cursor-pointer">Payouts ({payouts.length})</summary>
          <div className="overflow-x-auto mt-3">
            <table className="w-full text-xs">
              <thead>
                <tr className="text-left text-[#636368] border-b border-[#ECECEC]">
                  {['Date', 'Code', 'Bookings', 'Reference', 'By'].map((h) => <th key={h} className="py-1.5 pr-3 font-medium">{h}</th>)}
                  <th className="py-1.5 text-right font-medium">Amount</th>
                </tr>
              </thead>
              <tbody>
                {payouts.map((x) => (
                  <tr key={x.id} className="border-b border-[#ECECEC]">
                    <td className="py-1.5 pr-3 whitespace-nowrap">{new Date(x.createdAt).toLocaleDateString()}</td>
                    <td className="py-1.5 pr-3">{names[x.partnerCode] || x.partnerCode}</td>
                    <td className="py-1.5 pr-3">{x.bookingCount}</td>
                    <td className="py-1.5 pr-3">{x.reference || '—'}</td>
                    <td className="py-1.5 pr-3">{x.paidBy}</td>
                    <td className="py-1.5 text-right font-semibold tabular-nums">{money(x.amount)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </details>
      )}
    </div>
  );
}
