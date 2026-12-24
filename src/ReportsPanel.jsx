// ============================================================================
// REPORTS: pick a period → see totals → download Excel or PDF
// ============================================================================
import React, { useEffect, useMemo, useState } from 'react';
import { summarize, money, splitLines, downloadExcel, printReport } from './reports.js';

const prToday = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Puerto_Rico' }).format(new Date());

function presetRange(preset) {
  const today = prToday();
  const [y, m] = today.split('-').map(Number);
  const pad = (n) => String(n).padStart(2, '0');
  const lastDay = (yy, mm) => new Date(Date.UTC(yy, mm, 0)).getUTCDate();
  if (preset === 'last-month') {
    const ly = m === 1 ? y - 1 : y;
    const lm = m === 1 ? 12 : m - 1;
    return { from: `${ly}-${pad(lm)}-01`, to: `${ly}-${pad(lm)}-${pad(lastDay(ly, lm))}` };
  }
  if (preset === 'ytd') return { from: `${y}-01-01`, to: today };
  if (preset === 'next-30') {
    const end = new Date(Date.parse(today) + 30 * 86400000).toISOString().slice(0, 10);
    return { from: today, to: end };
  }
  return { from: `${y}-${pad(m)}-01`, to: `${y}-${pad(m)}-${pad(lastDay(y, m))}` }; // this month
}

const PRESETS = [
  ['this-month', 'This month'],
  ['last-month', 'Last month'],
  ['ytd', 'Year to date'],
  ['next-30', 'Next 30 days']
];

export default function ReportsPanel({ runReport, generatedBy, isAdmin, owed = [], operatorNames = {}, busy, onSettle }) {
  const [preset, setPreset] = useState('this-month');
  const [range, setRange] = useState(() => presetRange('this-month'));
  const [rows, setRows] = useState(null);
  const [split, setSplit] = useState([]);
  const [loading, setLoading] = useState(false);
  const [exporting, setExporting] = useState('');

  const load = async (r = range) => {
    setLoading(true);
    const data = await runReport(r.from, r.to);
    setRows(data ? data.rows : null);
    setSplit((data?.split || []).filter((p) => p.bookings));
    setLoading(false);
  };

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const pick = (p) => {
    setPreset(p);
    const r = presetRange(p);
    setRange(r);
    load(r);
  };

  const s = useMemo(() => (rows ? summarize(rows) : null), [rows]);
  const args = { rows: rows || [], split, from: range.from, to: range.to, generatedBy, isAdmin };
  const debts = [...new Set(owed.map((t) => t.from))].map((from) => [from, owed.filter((t) => t.from === from)]);
  const [sure, setSure] = useState('');
  const line = 'flex justify-between gap-3 py-1.5 border-b border-[#ECECEC] last:border-0 text-xs';

  const kpis = s && [
    ['Money collected', money(s.collected), 'card + cash, after refunds'],
    ['Bookings', s.bookings, `${s.guests} guests`],
    ['Cash still due', money(s.cashDue), `${s.cashDueCount} ${s.cashDueCount === 1 ? 'booking' : 'bookings'}`],
    ['Refunded', money(s.refunded), ''],
    ['Experience sales', money(s.sales), 'paid bookings'],
    ['PR State IVU', money(s.stateIvu), '10.5%'],
    ['Municipal IVU', money(s.municipalIvu), '1%'],
    isAdmin ? ['Partner commission', money(s.commission), 'earned'] : ['Fees & deposits', money(s.fees), '']
  ];

  return (
    <div className="space-y-4">
      <div className="bg-white p-5 rounded-2xl border border-[#ECECEC] space-y-3">
        <div className="flex flex-wrap gap-1.5">
          {PRESETS.map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => pick(key)}
              className={`px-3.5 py-1.5 rounded-full text-xs border cursor-pointer ${preset === key ? 'bg-[#FEC008] text-[#3D3D40] border-[#FEC008] font-semibold' : 'bg-white border-[#ECECEC] text-[#636368] font-medium hover:text-[#3D3D40]'}`}
            >
              {label}
            </button>
          ))}
        </div>
        <div className="flex flex-wrap items-end gap-2">
          {['from', 'to'].map((k) => (
            <label key={k} className="text-[11px] font-semibold text-[#636368] space-y-1">
              <span className="block">{k === 'from' ? 'Tour dates from' : 'to'}</span>
              <input
                type="date"
                value={range[k]}
                onChange={(e) => {
                  setPreset('custom');
                  setRange((prev) => ({ ...prev, [k]: e.target.value }));
                }}
                className="px-3 py-2 rounded-xl border border-[#D9D9DB] text-sm"
              />
            </label>
          ))}
          <button type="button" onClick={() => load()} disabled={loading} className="px-4 py-2.5 rounded-full bg-[#FEC008] text-[#3D3D40] text-xs font-semibold cursor-pointer disabled:opacity-50">
            {loading ? 'Loading…' : 'Run report'}
          </button>
          <div className="flex-1" />
          <button
            type="button"
            disabled={!rows || exporting}
            onClick={async () => {
              setExporting('xlsx');
              try {
                await downloadExcel(args);
              } finally {
                setExporting('');
              }
            }}
            className="px-4 py-2.5 rounded-full border border-[#D9D9DB] bg-white text-[#3D3D40] text-xs font-medium cursor-pointer hover:border-[#3D3D40] disabled:opacity-50"
          >
            {exporting === 'xlsx' ? 'Preparing…' : 'Download Excel'}
          </button>
          <button
            type="button"
            disabled={!rows}
            onClick={() => printReport(args)}
            className="px-4 py-2.5 rounded-full border border-[#D9D9DB] bg-white text-[#3D3D40] text-xs font-medium cursor-pointer hover:border-[#3D3D40] disabled:opacity-50"
          >
            Download PDF
          </button>
        </div>
      </div>

      {s && (
        <>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
            {kpis.map(([label, value, sub]) => (
              <div key={label} className="bg-white p-3.5 rounded-2xl border border-[#ECECEC]">
                <div className="text-[11px] font-medium uppercase tracking-wider text-[#636368]">{label}</div>
                <div className="text-xl font-semibold text-[#3D3D40] tabular-nums mt-0.5">{value}</div>
                {sub && <div className="text-[10px] text-[#636368]">{sub}</div>}
              </div>
            ))}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            {[
              ['By experience', s.byExperience],
              ['By payment method', s.byMethod],
              ['By channel', s.byChannel]
            ].map(([title, groups]) => (
              <div key={title} className="bg-white p-4 rounded-2xl border border-[#ECECEC]">
                <div className="text-[11px] font-semibold text-[#636368] uppercase tracking-wider mb-2">{title}</div>
                {groups.length === 0 && <div className="text-xs text-[#636368]">No bookings in this period.</div>}
                {groups.map((g) => (
                  <div key={g.key} className="flex items-start justify-between gap-2 py-1.5 border-b border-[#ECECEC] last:border-0 text-xs">
                    <div>
                      <div className="font-semibold text-[#3D3D40]">{g.key}</div>
                      <div className="text-[10px] text-[#636368]">
                        {g.bookings} {g.bookings === 1 ? 'booking' : 'bookings'} • {g.guests} guests
                      </div>
                    </div>
                    <div className="font-semibold tabular-nums">{money(g.collected)}</div>
                  </div>
                ))}
              </div>
            ))}
          </div>

          {(split.length > 0 || debts.length > 0) && (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              {split.map((p) => (
                <div key={p.code} className="bg-white p-4 rounded-2xl border border-[#ECECEC]">
                  <div className="text-[11px] font-semibold text-[#636368] uppercase tracking-wider mb-2">{p.name} split</div>
                  {splitLines(p).map(([k, v, bold]) => (
                    <div key={k} className={`${line} ${bold ? 'font-semibold' : ''}`}><span>{k}</span><span className="tabular-nums">{money(v)}</span></div>
                  ))}
                  {p.unknown > 0 && <div className="text-[10px] text-[#636368] mt-1.5">{p.unknown} card {p.unknown === 1 ? 'fee' : 'fees'} pending</div>}
                </div>
              ))}
              {debts.map(([from, list]) => {
                const total = Math.round(list.reduce((sum, t) => sum + t.amount, 0) * 100) / 100;
                return (
                  <div key={from} className="bg-white p-4 rounded-2xl border border-[#ECECEC]">
                    <div className="text-[11px] font-semibold text-[#636368] uppercase tracking-wider mb-2">{operatorNames[from] || from} owes</div>
                    {list.map((t) => (
                      <div key={t.id} className={line}>
                        <span>{t.guest}<span className="block text-[10px] text-[#636368]">{[t.date, t.id, t.ref && `#${t.ref}`].filter(Boolean).join(' • ')}</span></span>
                        <span className="tabular-nums">{money(t.amount)}</span>
                      </div>
                    ))}
                    <div className="flex items-center justify-between gap-3 pt-2.5">
                      <span className="text-sm font-semibold tabular-nums">{money(total)}</span>
                      <button type="button" disabled={busy} onClick={() => (sure === from ? onSettle(from, total).then(() => setSure('')) : setSure(from))} className="px-3.5 py-1.5 rounded-full bg-[#FEC008] text-[#3D3D40] text-xs font-semibold cursor-pointer disabled:opacity-50">{sure === from ? `Confirm ${money(total)} received` : 'Mark settled'}</button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </>
      )}
    </div>
  );
}