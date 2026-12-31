// ============================================================================
// REPORTS: pick a period → see totals → download Excel or PDF
// ============================================================================
import React, { useEffect, useMemo, useState } from 'react';
import OperatorLink from './OperatorLink.jsx';
import { summarize, money, splitLines, statementLines, depositLines, activityLines, downloadExcel, printReport } from './reports.js';

const prToday = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Puerto_Rico' }).format(new Date());
const pad = (n) => String(n).padStart(2, '0');
const shift = (day, days) => new Date(Date.parse(`${day}T00:00:00Z`) + days * 86400000).toISOString().slice(0, 10);
const ALL_TIME = '2020-01-01';

function presetRange(preset) {
  const today = prToday();
  const [y, m] = today.split('-').map(Number);
  if (preset === 'today') return { from: today, to: today };
  if (preset === 'yesterday') return { from: shift(today, -1), to: shift(today, -1) };
  if (preset === 'this-week') return { from: shift(today, -((new Date(`${today}T00:00:00Z`).getUTCDay() + 6) % 7)), to: today }; // Monday to today
  if (preset === 'last-month') {
    const ly = m === 1 ? y - 1 : y;
    const lm = m === 1 ? 12 : m - 1;
    return { from: `${ly}-${pad(lm)}-01`, to: `${ly}-${pad(lm)}-${pad(new Date(Date.UTC(ly, lm, 0)).getUTCDate())}` };
  }
  if (preset === 'ytd') return { from: `${y}-01-01`, to: today };
  if (preset === 'all') return { from: ALL_TIME, to: today };
  return { from: `${y}-${pad(m)}-01`, to: today }; // this month
}

const PRESETS = [
  ['today', 'Today'],
  ['yesterday', 'Yesterday'],
  ['this-week', 'This week'],
  ['this-month', 'This month'],
  ['last-month', 'Last month'],
  ['ytd', 'Year to date'],
  ['all', 'All time']
];

export default function ReportsPanel({ runReport, generatedBy, isAdmin, operatorNames = {}, operatorPages = {} }) {
  const [preset, setPreset] = useState('this-month');
  const [range, setRange] = useState(() => presetRange('this-month'));
  const [report, setReport] = useState(null); // the server reply, with the period it was run for
  const [loading, setLoading] = useState(false);
  const [exporting, setExporting] = useState('');

  const load = async (r = range) => {
    setLoading(true);
    const data = await runReport(r.from, r.to);
    setReport(data ? { ...data, from: r.from, to: r.to } : null);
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

  const rows = report?.rows || null;
  const split = useMemo(() => (report?.split || []).filter((p) => p.bookings || p.late), [report]);
  const s = useMemo(() => (report ? summarize(report, isAdmin) : null), [report, isAdmin]);
  const args = { report: report || { rows: [] }, from: report?.from || range.from, to: report?.to || range.to, generatedBy, isAdmin };
  const moved = (rows || []).filter((r) => r.transferFrom && r.counted);
  const transfers = [...new Set(moved.map((r) => r.transferFrom))].map((from) => [from, moved.filter((r) => r.transferFrom === from)]);
  const line = 'flex justify-between gap-3 py-1.5 border-b border-[#ECECEC] last:border-0 text-xs';

  const card = 'bg-white p-4 rounded-2xl border border-[#ECECEC]';
  const heading = 'text-[11px] font-semibold text-[#636368] uppercase tracking-wider mb-2';
  const rowOf = { '': `${line} text-[#3D3D40]`, sub: 'flex justify-between gap-3 py-0.5 pl-4 text-[11px] text-[#636368]', total: 'flex justify-between gap-3 py-2 mb-1.5 border-t-2 border-[#3D3D40] text-sm font-semibold text-[#3D3D40]' };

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
              <span className="block">{k === 'from' ? 'Money dates from' : 'to'}</span>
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
          <div className="grid grid-cols-1 md:grid-cols-5 gap-3">
            <div className={`${card} md:col-span-3`}>
              <div className={heading}>Statement</div>
              {statementLines(s, isAdmin).map(([label, value, kind]) => (
                <div key={label} className={rowOf[kind]}><span>{label}</span><span className="tabular-nums">{money(value)}</span></div>
              ))}
              {s.pending > 0 && <div className="text-[10px] text-[#636368] mt-1.5">{s.pending} card {s.pending === 1 ? 'fee' : 'fees'} pending</div>}
            </div>
            <div className="md:col-span-2 space-y-3">
              <div className={card}>
                <div className={heading}>Security deposits</div>
                {depositLines(s).map(([label, value]) => (
                  <div key={label} className={line}><span>{label}</span><span className="tabular-nums">{money(value)}</span></div>
                ))}
              </div>
              <div className={card}>
                <div className={heading}>Activity</div>
                {activityLines(s).map(([label, value, isCount, detail]) => (
                  <div key={label} className={line}>
                    <span>{label}{detail && <span className="text-[10px] text-[#636368]"> • {detail}</span>}</span>
                    <span className="tabular-nums">{isCount ? value : money(value)}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {[
              ['By experience', s.byExperience, 'Net revenue'],
              ['By payment method', s.byMethod],
              ['By channel', s.byChannel, 'Net revenue'],
              [s.monthly ? 'By month' : 'By day', s.byPeriod, 'Net revenue']
            ].map(([title, groups, measure]) => (
              <div key={title} className={card}>
                <div className={`${heading} flex justify-between gap-2`}><span>{title}</span><span>{measure}</span></div>
                {groups.length === 0 && <div className="text-xs text-[#636368]">Nothing in this period.</div>}
                <div className="max-h-72 overflow-y-auto">
                  {groups.map((g) => (
                    <div key={g.key} className="flex items-start justify-between gap-2 py-1.5 border-b border-[#ECECEC] last:border-0 text-xs">
                      <div>
                        <div className="font-semibold text-[#3D3D40]">{g.key}</div>
                        <div className="text-[10px] text-[#636368]">
                          {g.bookings} {g.bookings === 1 ? 'booking' : 'bookings'} • {g.guests} guests
                        </div>
                      </div>
                      <div className="font-semibold tabular-nums">{money(g.revenue)}</div>
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>

          {(split.length > 0 || transfers.length > 0) && (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              {split.map((p) => (
                <div key={p.code} className="bg-white p-4 rounded-2xl border border-[#ECECEC]">
                  <div className="text-[11px] font-semibold text-[#636368] uppercase tracking-wider mb-2"><OperatorLink page={operatorPages[p.code]}>{p.name}</OperatorLink> split</div>
                  {splitLines(p).map(([k, v, bold]) => (
                    <div key={k} className={`${line} ${bold ? 'font-semibold' : ''}`}><span>{k}</span><span className="tabular-nums">{money(v)}</span></div>
                  ))}
                  {p.unknown > 0 && <div className="text-[10px] text-[#636368] mt-1.5">{p.unknown} card {p.unknown === 1 ? 'fee' : 'fees'} pending</div>}
                </div>
              ))}
              {transfers.map(([from, list]) => {
                const total = list.reduce((sum, r) => sum + r.paidElsewhere, 0);
                return (
                  <div key={from} className="bg-white p-4 rounded-2xl border border-[#ECECEC]">
                    <div className="text-[11px] font-semibold text-[#636368] uppercase tracking-wider mb-2">Transfers, paid to <OperatorLink page={operatorPages[from]}>{operatorNames[from] || from}</OperatorLink></div>
                    {list.map((r) => (
                      <div key={r.id} className={line}>
                        <span>{r.guest}<span className="block text-[10px] text-[#636368]">{[r.date, r.id, r.transfer.replace(`${from} `, '#')].join(' • ')}</span></span>
                        <span className="tabular-nums">{money(r.paidElsewhere)}</span>
                      </div>
                    ))}
                    <div className={`${line} font-semibold`}><span>Total</span><span className="tabular-nums">{money(total)}</span></div>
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