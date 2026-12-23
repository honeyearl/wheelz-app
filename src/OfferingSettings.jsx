// Per-offering settings in Pricing & Offerings: rental rates with on/off switches, and who runs the experience.
import React from 'react';
import { RATE_SWITCHES, OFFERING_MODES } from '../shared/catalog.js';
import { rentalSummary } from '../shared/pricing.js';

const label = 'block text-[11px] font-medium uppercase tracking-wide text-[#636368] mb-1';
const RATES = [
  ['firstHourOn', 'firstHourRate', 'First hour'],
  ['hourlyOn', 'hourlyRate', 'Hourly'],
  ['firstDayOn', 'firstDayRate', '24 hours'],
  ['additionalDayOn', 'additionalDayRate', 'Extra day']
];

export function RentalRatesEditor({ offering: o, onChange }) {
  const isOn = (k) => (typeof o[k] === 'boolean' ? o[k] : RATE_SWITCHES[k]);
  return (
    <div className="space-y-2.5">
      <div className="grid grid-cols-2 gap-2">
        {RATES.map(([flag, rate, name]) => (
          <div key={flag} className={`p-2.5 rounded-xl border ${isOn(flag) ? 'border-[#FEC008] bg-[#FFFBEA]' : 'border-[#ECECEC] bg-[#FAFAFA]'}`}>
            <label className="flex items-center gap-2 text-xs font-medium cursor-pointer">
              <input type="checkbox" checked={isOn(flag)} onChange={(e) => onChange({ [flag]: e.target.checked })} className="accent-[#3D3D40]" />
              {name}
            </label>
            <div className="flex items-center gap-1 mt-1.5 text-xs">
              $
              <input
                type="number"
                min="0"
                step="0.5"
                aria-label={`${name} price`}
                disabled={!isOn(flag)}
                value={o[rate] ?? 0}
                onChange={(e) => onChange({ [rate]: Math.max(0, Number(e.target.value)) })}
                className="w-full px-2 py-1.5 rounded-lg border border-[#D9D9DB] bg-white text-xs tabular-nums disabled:opacity-50"
              />
            </div>
          </div>
        ))}
      </div>
      <label className={`flex items-start gap-2 text-xs ${isOn('firstDayOn') ? 'cursor-pointer' : 'opacity-50'}`}>
        <input type="checkbox" disabled={!isOn('firstDayOn')} checked={isOn('dayCapOn') && isOn('firstDayOn')} onChange={(e) => onChange({ dayCapOn: e.target.checked })} className="accent-[#3D3D40] mt-0.5" />
        Same-day rentals never cost more than the 24-hour price
      </label>
      {!rentalSummary(o) && <div className="text-[11px] font-semibold text-[#D9251C]">No price set</div>}
    </div>
  );
}

export function ServiceSettings({ offering: o, operators, onChange }) {
  const select = 'w-full px-2.5 py-2 rounded-xl border border-[#D9D9DB] bg-white text-xs';
  const pickOperator = (operatorCode) => {
    // A partner-run experience defaults to "we only take the booking"
    const mode = o.mode === 'track_only' ? 'track_only' : operatorCode ? 'book_only' : 'own';
    onChange({ operatorCode, mode });
  };
  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
      <div>
        <label className={label} htmlFor={`op-${o.id}`}>Operated by</label>
        <select id={`op-${o.id}`} className={select} value={o.operatorCode || ''} onChange={(e) => pickOperator(e.target.value)}>
          <option value="">Wheelz</option>
          {operators.map((x) => <option key={x.code} value={x.code}>{x.name}</option>)}
        </select>
      </div>
      <div>
        <label className={label} htmlFor={`mode-${o.id}`}>Booking</label>
        <select id={`mode-${o.id}`} className={select} value={o.mode || 'own'} onChange={(e) => onChange({ mode: e.target.value })}>
          {Object.entries(OFFERING_MODES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select>
      </div>
      <label className="sm:col-span-2 flex items-center gap-2 text-xs font-medium cursor-pointer">
        <input type="checkbox" checked={o.taxable !== false} onChange={(e) => onChange({ taxable: e.target.checked })} className="accent-[#3D3D40]" />
        Charge taxes
      </label>
    </div>
  );
}
