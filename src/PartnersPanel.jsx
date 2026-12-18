// ============================================================================
// PARTNERS (admin only): affiliate codes, commission owed, payout history
// ============================================================================
import React, { useState } from 'react';

const money = (n) => `$${Number(n || 0).toFixed(2)}`;
const suggestCode = (name) =>
  String(name || '')
    .split(/\s+/)[0]
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .slice(0, 12);

const EMPTY = { isNew: true, name: '', code: '', email: '', commissionPercent: 10, payoutMethod: '', active: true };
const inputCls = 'w-full px-3 py-2 rounded-xl border border-[#D9D9DB] focus:border-[#FEC008] focus:outline-none text-sm bg-white';

function PartnerForm({ initial, busy, onSave, onCancel }) {
  const [p, setP] = useState(initial);
  const [codeTouched, setCodeTouched] = useState(!initial.isNew);
  const set = (k) => (e) => setP((prev) => ({ ...prev, [k]: e.target.value }));

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        onSave(p);
      }}
      className="bg-white p-5 rounded-2xl border border-[#FEC008]/25 space-y-3"
    >
      <h3 className="font-display text-lg font-semibold text-[#3D3D40]">{p.isNew ? 'Add a partner' : `Edit ${initial.name}`}</h3>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <label className="text-xs font-semibold space-y-1">
          <span>Partner name *</span>
          <input
            required
            className={inputCls}
            value={p.name}
            placeholder="Maria Torres / Hotel El Convento"
            onChange={(e) => {
              const name = e.target.value;
              setP((prev) => ({ ...prev, name, code: codeTouched ? prev.code : suggestCode(name) + (name ? '10' : '') }));
            }}
          />
        </label>
        <label className="text-xs font-semibold space-y-1">
          <span>Code *{!p.isNew && ' (cannot be changed)'}</span>
          <input
            required
            disabled={!p.isNew}
            className={`${inputCls} font-mono uppercase disabled:bg-[#F6F6F6]`}
            value={p.code}
            placeholder="MARIA10"
            onChange={(e) => {
              setCodeTouched(true);
              setP((prev) => ({ ...prev, code: e.target.value.toUpperCase().replace(/[^A-Z0-9-]/g, '') }));
            }}
          />
        </label>
        <label className="text-xs font-semibold space-y-1">
          <span>Email (for payment statements)</span>
          <input type="email" className={inputCls} value={p.email || ''} placeholder="maria@example.com" onChange={set('email')} />
        </label>
        <label className="text-xs font-semibold space-y-1">
          <span>Commission (% of experience price)</span>
          <input type="number" min="0" max="50" step="0.5" className={inputCls} value={p.commissionPercent} onChange={set('commissionPercent')} />
        </label>
        <label className="text-xs font-semibold space-y-1 sm:col-span-2">
          <span>How you pay them</span>
          <input className={inputCls} value={p.payoutMethod || ''} placeholder="ATH Móvil 787-555-0101, Zelle, or ACH" onChange={set('payoutMethod')} />
        </label>
      </div>
      {!p.isNew && (
        <p className="text-[11px] text-[#636368]">A new commission % applies to new bookings only. Existing bookings keep the rate they were made at.</p>
      )}
      <div className="flex flex-wrap justify-end gap-2">
        <button type="button" onClick={onCancel} className="px-4 py-2 rounded-full border border-[#ECECEC] text-xs font-semibold cursor-pointer">
          Cancel
        </button>
        <button type="submit" disabled={busy} className="px-4 py-2 rounded-full bg-[#FEC008] text-[#3D3D40] text-xs font-semibold cursor-pointer disabled:opacity-50">
          {busy ? 'Saving…' : p.isNew ? 'Create partner' : 'Save changes'}
        </button>
      </div>
    </form>
  );
}

function PartnerCard({ partner: p, origin, busy, onEdit, onToggle, onPayout }) {
  const [copied, setCopied] = useState(false);
  const [paying, setPaying] = useState(false);
  const [reference, setReference] = useState('');
  const link = `${origin}/?ref=${p.code}`;

  const copy = () => {
    navigator.clipboard?.writeText(link).catch(() => {});
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div className={`bg-white p-5 rounded-2xl border space-y-4 ${p.active ? 'border-[#ECECEC]' : 'border-dashed border-[#D9D9DB] opacity-75'}`}>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <div className="font-semibold text-[#3D3D40]">
            {p.name} {!p.active && <span className="text-[10px] uppercase font-semibold text-[#D9251C] ml-1">Paused</span>}
          </div>
          <div className="text-[11px] text-[#636368]">
            <span className="font-mono font-semibold text-[#3D3D40]">{p.code}</span> • {p.commissionPercent}% commission
            {p.email ? ` • ${p.email}` : ''}
            {p.payoutMethod ? ` • ${p.payoutMethod}` : ''}
          </div>
        </div>
        <div className="flex gap-1.5">
          <button type="button" onClick={onEdit} className="px-3 py-1 rounded-full border border-[#ECECEC] text-[11px] font-semibold cursor-pointer">
            Edit
          </button>
          <button type="button" onClick={onToggle} disabled={busy} className="px-3 py-1 rounded-full border border-[#ECECEC] text-[11px] font-semibold cursor-pointer">
            {p.active ? 'Pause' : 'Reactivate'}
          </button>
        </div>
      </div>

      <div className="flex items-center gap-2 bg-[#F6F6F6] border border-[#ECECEC] rounded-xl px-3 py-2">
        <code className="text-xs truncate flex-1">{link}</code>
        <button type="button" onClick={copy} className="text-[11px] font-semibold text-[#3D3D40] cursor-pointer shrink-0">
          {copied ? 'Copied' : 'Copy link'}
        </button>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-center">
        {[
          ['Owed now', money(p.owed), `${p.owedCount} completed`],
          ['Upcoming', money(p.upcoming), `${p.upcomingCount} not yet ridden`],
          ['Paid to date', money(p.paidOut), ''],
          ['Sales referred', money(p.sales), `${p.paidBookings} bookings`]
        ].map(([label, value, sub]) => (
          <div key={label} className={`rounded-2xl p-2.5 border ${label === 'Owed now' && p.owed > 0 ? 'bg-[#FDEDEB] border-[#F5C2BE]' : 'bg-[#F6F6F6] border-[#ECECEC]'}`}>
            <div className="text-[11px] font-medium uppercase tracking-wider text-[#636368]">{label}</div>
            <div className="text-base font-semibold text-[#3D3D40]">{value}</div>
            {sub && <div className="text-[10px] text-[#636368]">{sub}</div>}
          </div>
        ))}
      </div>

      {p.owed > 0 &&
        (!paying ? (
          <button type="button" onClick={() => setPaying(true)} className="w-full py-2.5 rounded-full bg-[#FEC008] text-[#3D3D40] text-xs font-semibold cursor-pointer">
            Record payment of {money(p.owed)}
          </button>
        ) : (
          <div className="space-y-2 p-3 rounded-2xl bg-[#FDEDEB] border border-[#F5C2BE]">
            <p className="text-xs">
              First send <strong>{money(p.owed)}</strong> to {p.name}
              {p.payoutMethod ? ` (${p.payoutMethod})` : ''}. Then record it here.
              {p.email ? ' They will get an email statement.' : ''}
            </p>
            <input className={inputCls} value={reference} placeholder="Payment reference (optional), e.g. ATH Móvil #12345" onChange={(e) => setReference(e.target.value)} />
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setPaying(false)} className="px-4 py-2 rounded-full border border-[#ECECEC] bg-white text-xs font-semibold cursor-pointer">
                Cancel
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={async () => {
                  if (await onPayout(p.code, p.owed, reference)) setPaying(false);
                }}
                className="px-4 py-2 rounded-full bg-[#FEC008] text-[#3D3D40] text-xs font-semibold cursor-pointer disabled:opacity-50"
              >
                {busy ? 'Saving…' : 'Mark as paid'}
              </button>
            </div>
          </div>
        ))}
    </div>
  );
}

export default function PartnersPanel({ partners, payouts, origin, busyKey, onSave, onPayout }) {
  const [editing, setEditing] = useState(null);
  const names = Object.fromEntries(partners.map((p) => [p.code, p.name]));
  const totalOwed = partners.reduce((s, p) => s + p.owed, 0);

  const save = async (p) => {
    if (await onSave(p)) setEditing(null);
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-[11px] text-[#636368] max-w-xl">
          Partners earn a % of the experience price (no taxes or deposits) on paid bookings made with their link or code. A commission becomes payable once the tour is over. Refunds remove it automatically.
          {totalOwed > 0 && <strong className="text-[#D9251C]"> Total owed now: {money(totalOwed)}.</strong>}
        </p>
        {!editing && (
          <button type="button" onClick={() => setEditing(EMPTY)} className="px-4 py-2 rounded-full bg-[#FEC008] text-[#3D3D40] text-xs font-semibold cursor-pointer">
            + Add partner
          </button>
        )}
      </div>

      {editing && <PartnerForm key={editing.code || 'new'} initial={editing} busy={busyKey === 'partner-save'} onSave={save} onCancel={() => setEditing(null)} />}

      {partners.length === 0 && !editing && (
        <div className="bg-white p-6 rounded-2xl border border-dashed border-[#D9D9DB] text-center text-sm text-[#636368]">
          No partners yet. Add one to get a referral link and code.
        </div>
      )}

      {partners.map((p) => (
        <PartnerCard
          key={p.code}
          partner={p}
          origin={origin}
          busy={busyKey === `partner-${p.code}`}
          onEdit={() => setEditing({ ...p, isNew: false })}
          onToggle={() => onSave({ ...p, isNew: false, active: !p.active }, `partner-${p.code}`)}
          onPayout={onPayout}
        />
      ))}

      {payouts.length > 0 && (
        <div className="bg-white p-5 rounded-2xl border border-[#ECECEC]">
          <h3 className="font-semibold text-sm text-[#3D3D40] mb-2">Payout history</h3>
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="text-left text-[#636368] border-b border-[#ECECEC]">
                  <th className="py-1.5 pr-3">Date</th>
                  <th className="py-1.5 pr-3">Partner</th>
                  <th className="py-1.5 pr-3">Bookings</th>
                  <th className="py-1.5 pr-3">Reference</th>
                  <th className="py-1.5 pr-3">Recorded by</th>
                  <th className="py-1.5 text-right">Amount</th>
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
                    <td className="py-1.5 text-right font-semibold">{money(x.amount)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}