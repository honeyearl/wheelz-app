// OPERATORS (admin only): companies that run some of the experiences, and who can sign in for them
import React, { useState } from 'react';
import { inputCls, primaryBtn, plainBtn, card, Field, Chip } from './ui.jsx';

function OperatorForm({ initial, busy, onSave, onCancel }) {
  const [name, setName] = useState(initial.name);
  const [emails, setEmails] = useState(initial.emails.join('\n'));
  const submit = (e) => {
    e.preventDefault();
    onSave({ ...initial, name, emails: emails.split(/[\s,;]+/).filter(Boolean) });
  };
  return (
    <form onSubmit={submit} className={`${card} space-y-3`}>
      <Field label="Operator name *"><input required className={inputCls} value={name} onChange={(e) => setName(e.target.value)} /></Field>
      <Field label="Sign-in emails (one per line). They also get the booking alerts for their experiences.">
        <textarea rows={3} className={inputCls} placeholder="owner@example.com" value={emails} onChange={(e) => setEmails(e.target.value)} />
      </Field>
      <div className="flex justify-end gap-2">
        <button type="button" onClick={onCancel} className={plainBtn}>Cancel</button>
        <button type="submit" disabled={busy} className={primaryBtn}>{busy ? 'Saving…' : 'Save'}</button>
      </div>
    </form>
  );
}

export default function OperatorsPanel({ operators, offerings, busy, onSave }) {
  const [editing, setEditing] = useState(null);
  const close = () => setEditing(null);
  const save = async (o) => (await onSave(o)) && close();
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs text-[#636368] max-w-2xl">
          Each operator signs in to this same portal and sees only their own bookings, carts, scooters, offerings and reports. Choose who runs each experience under Pricing &amp; Offerings. Wheelz always sees everything.
        </p>
        {!editing && <button type="button" onClick={() => setEditing({ isNew: true, name: '', emails: [], active: true })} className={primaryBtn}>+ Add operator</button>}
      </div>
      {editing?.isNew && <OperatorForm initial={editing} busy={busy} onSave={save} onCancel={close} />}
      {operators.map((o) => {
        if (editing?.code === o.code) return <OperatorForm key={o.code} initial={o} busy={busy} onSave={save} onCancel={close} />;
        const runs = offerings.filter((x) => x.operatorCode === o.code).map((x) => x.titleEn);
        return (
          <div key={o.code} className={`${card} flex flex-wrap items-start justify-between gap-3`}>
            <div className="text-xs space-y-1">
              <div className="flex items-center gap-2 text-sm font-semibold">{o.name}{!o.active && <Chip tone="bad">Paused</Chip>}</div>
              <div>{o.emails.length ? o.emails.join(', ') : <span className="text-[#D9251C]">No sign-in email yet, so they cannot sign in.</span>}</div>
              <div className="text-[#636368]">Runs: {runs.length ? runs.join(', ') : 'nothing assigned yet'}</div>
            </div>
            <div className="flex gap-2">
              <button type="button" onClick={() => setEditing(o)} className={plainBtn}>Edit</button>
              <button type="button" disabled={busy} onClick={() => onSave({ ...o, active: !o.active })} className={plainBtn}>{o.active ? 'Pause access' : 'Restore access'}</button>
            </div>
          </div>
        );
      })}
    </div>
  );
}
