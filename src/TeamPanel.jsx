// TEAM: who can sign in. Admins manage everyone; an operator manages their own staff.
import React, { useState } from 'react';
import { inputCls, primaryBtn, plainBtn, card, Chip } from './ui.jsx';

const ROLES = { admin: 'Admin', operator: 'Operator', staff: 'Staff' };

function Group({ title, paused, roles, members, extra = [], locked = [], busy, onSave, onRemove, children }) {
  const [email, setEmail] = useState('');
  const [role, setRole] = useState(roles[roles.length - 1]);
  const add = async (e) => {
    e.preventDefault();
    if (await onSave({ email, role, alerts: true })) setEmail('');
  };
  return (
    <section className={`${card} space-y-3`}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="flex items-center gap-2 text-sm font-semibold">{title}{paused && <Chip tone="bad">Paused</Chip>}</h3>
        {children}
      </div>
      <ul className="divide-y divide-[#ECECEC] text-xs">
        {members.map((m) => (
          <li key={m.email} className="py-2 flex flex-wrap items-center justify-between gap-2">
            <span className="break-all">{m.email}</span>
            <span className="flex flex-wrap items-center gap-3">
              <label className="flex items-center gap-1.5 cursor-pointer">
                <input type="checkbox" className="accent-[#3D3D40]" disabled={busy || locked.includes(m.email)} checked={m.alerts || locked.includes(m.email)} onChange={(e) => onSave({ ...m, alerts: e.target.checked })} />
                Alerts
              </label>
              {m.owner || roles.length === 1 ? (
                <Chip>{m.owner ? 'Owner' : ROLES[m.role]}</Chip>
              ) : (
                <select aria-label={`Role for ${m.email}`} disabled={busy} className="px-2 py-1 rounded-lg border border-[#D9D9DB] bg-white" value={m.role} onChange={(e) => onSave({ ...m, role: e.target.value })}>
                  {roles.map((r) => <option key={r} value={r}>{ROLES[r]}</option>)}
                </select>
              )}
              {!m.owner && <button type="button" disabled={busy} onClick={() => onRemove(m.email)} className="font-semibold text-[#D9251C] cursor-pointer disabled:opacity-50">Remove</button>}
            </span>
          </li>
        ))}
        {extra.map((e) => (
          <li key={e} className="py-2 flex flex-wrap items-center justify-between gap-2">
            <span className="break-all">{e}</span>
            <Chip tone="due">Vercel</Chip>
          </li>
        ))}
      </ul>
      <form onSubmit={add} className="flex flex-wrap gap-2">
        <input required type="email" aria-label={`Add to ${title}`} placeholder="name@example.com" className={`${inputCls} flex-1 min-w-[12rem]`} value={email} onChange={(e) => setEmail(e.target.value)} />
        {roles.length > 1 && (
          <select aria-label="Role" className={`${inputCls} !w-auto`} value={role} onChange={(e) => setRole(e.target.value)}>
            {roles.map((r) => <option key={r} value={r}>{ROLES[r]}</option>)}
          </select>
        )}
        <button type="submit" disabled={busy} className={primaryBtn}>Add</button>
      </form>
    </section>
  );
}

/** An operator's share of their own sales. Empty = none. */
function Terms({ o, busy, onSave }) {
  const [share, setShare] = useState(o.share ?? '');
  const [fees, setFees] = useState(Boolean(o.feesSplit));
  const changed = String(share) !== String(o.share ?? '') || fees !== Boolean(o.feesSplit);
  return (
    <form onSubmit={(e) => { e.preventDefault(); onSave({ ...o, share, feesSplit: fees }); }} className="flex flex-wrap items-center gap-3 text-xs">
      <label className="flex items-center gap-1.5">
        Share
        <input type="number" min="0" max="100" step="0.5" aria-label={`${o.name} share %`} className="w-16 px-2 py-1 rounded-lg border border-[#D9D9DB]" value={share} onChange={(e) => setShare(e.target.value)} />
        %
      </label>
      <label className="flex items-center gap-1.5 cursor-pointer">
        <input type="checkbox" className="accent-[#3D3D40]" checked={fees} onChange={(e) => setFees(e.target.checked)} />
        Split fees
      </label>
      {changed && <button type="submit" disabled={busy} className={primaryBtn}>Save</button>}
    </form>
  );
}

/** An optional line under the operator's name on its page, in English and Spanish. */
function Tagline({ o, busy, onSave }) {
  const [en, setEn] = useState(o.tagline || '');
  const [es, setEs] = useState(o.taglineEs || '');
  const changed = en !== (o.tagline || '') || es !== (o.taglineEs || '');
  return (
    <form onSubmit={(e) => { e.preventDefault(); onSave({ code: o.code, name: o.name, active: o.active, tagline: en, taglineEs: es }); }} className="basis-full flex flex-wrap items-center gap-2 text-xs">
      <input maxLength={120} aria-label={`${o.name} tagline`} placeholder="Tagline" className={`${inputCls} flex-1 min-w-[12rem]`} value={en} onChange={(e) => setEn(e.target.value)} />
      <input maxLength={120} lang="es" aria-label={`${o.name} tagline in Spanish`} placeholder="Tagline (ES)" className={`${inputCls} flex-1 min-w-[12rem]`} value={es} onChange={(e) => setEs(e.target.value)} />
      {changed && <button type="submit" disabled={busy} className={primaryBtn}>Save</button>}
    </form>
  );
}

/** The operator's logo: shown next to Descubre's in their back office. PNG keeps a see-through background. */
function Logo({ o, busy, onUpload, onSave }) {
  const [problem, setProblem] = useState('');
  const pick = async (file) => {
    setProblem('');
    if (!file) return;
    const image = await new Promise((done) => {
      const reader = new FileReader();
      reader.onload = () => done(String(reader.result || ''));
      reader.onerror = () => done('');
      reader.readAsDataURL(file);
    });
    const url = image && (await onUpload(image));
    if (url) onSave({ code: o.code, name: o.name, active: o.active, logo: url });
    else if (!image) setProblem('That file could not be read.');
  };
  return (
    <span className="flex items-center gap-2">
      {o.logo && <span className="inline-flex px-2 py-1 rounded-lg bg-[#FEC008]"><img src={o.logo} alt={`${o.name} logo`} className="h-6 w-auto max-w-[6rem] object-contain" /></span>}
      <label className={`${plainBtn} ${busy ? 'opacity-50' : ''}`}>
        Logo
        <input type="file" accept="image/png,image/webp,image/jpeg" aria-label={`${o.name} logo`} disabled={busy} className="sr-only" onChange={(e) => { pick(e.target.files[0]); e.target.value = ''; }} />
      </label>
      {o.logo && <button type="button" disabled={busy} aria-label={`Remove ${o.name} logo`} onClick={() => onSave({ code: o.code, name: o.name, active: o.active, logo: '' })} className={plainBtn}>Remove</button>}
      {problem && <span role="alert" className="text-xs text-[#D9251C]">{problem}</span>}
    </span>
  );
}

export default function TeamPanel({ team, operators, scope, busy, onSave, onRemove, onSaveOperator, onUploadLogo }) {
  const [name, setName] = useState('');
  const members = team?.members || [];
  if (scope) return <Group title={scope} roles={['staff']} members={members.filter((m) => m.role === 'staff')} busy={busy} onSave={onSave} onRemove={onRemove} />;

  return (
    <div className="space-y-4">
      <Group title="Descubre" roles={['admin', 'operator', 'staff']} members={members.filter((m) => !m.operatorCode)} extra={team?.vercel?.staff} locked={team?.vercel?.alerts} busy={busy} onSave={onSave} onRemove={onRemove} />
      {operators.map((o) => (
        <Group key={o.code} title={o.name} paused={!o.active} roles={['operator', 'staff']} members={members.filter((m) => m.operatorCode === o.code)} busy={busy} onSave={(m) => onSave({ ...m, operatorCode: o.code })} onRemove={onRemove}>
          <span className="flex flex-wrap items-center gap-3">
            <Terms key={`${o.share}-${o.feesSplit}`} o={o} busy={busy} onSave={onSaveOperator} />
            {onUploadLogo && <Logo o={o} busy={busy} onUpload={onUploadLogo} onSave={onSaveOperator} />}
            <button type="button" disabled={busy} onClick={() => onSaveOperator({ code: o.code, name: o.name, active: !o.active })} className={plainBtn}>{o.active ? 'Pause' : 'Restore'}</button>
          </span>
          <Tagline key={`${o.tagline}|${o.taglineEs}`} o={o} busy={busy} onSave={onSaveOperator} />
        </Group>
      ))}
      <form onSubmit={async (e) => { e.preventDefault(); if (await onSaveOperator({ isNew: true, name, active: true })) setName(''); }} className={`${card} flex flex-wrap gap-2`}>
        <input required aria-label="New operator" placeholder="New operator name" className={`${inputCls} flex-1 min-w-[12rem]`} value={name} onChange={(e) => setName(e.target.value)} />
        <button type="submit" disabled={busy} className={primaryBtn}>Add operator</button>
      </form>
    </div>
  );
}
