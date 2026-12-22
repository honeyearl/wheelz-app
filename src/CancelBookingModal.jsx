// Cancel a paid booking. Admins pick the refund; operators send a request to the admins.
import React, { useState } from 'react';
import { refundFor } from '../shared/pricing.js';
import { inputCls, plainBtn, Field } from './ui.jsx';

const usd = (n) => `$${n.toFixed(2)}`;

export default function CancelBookingModal({ booking: b, isAdmin, busy, error, onClose, onConfirm }) {
  const [refund, setRefund] = useState('full');
  const [reason, setReason] = useState(b.cancelRequestNote || '');
  const amounts = { total: b.totalAmount, refunded: b.amountRefunded || 0, fees: b.nonRefundableFees || 0 };
  const options = [
    ['full', 'Full refund'],
    ...(amounts.fees > 0 ? [['minus_fees', 'Refund, but keep the non-refundable fees']] : []),
    ['none', 'No refund']
  ];
  const amount = refundFor(amounts, refund);
  const cash = b.paymentMethod === 'cash';
  const submit = (e) => {
    e.preventDefault();
    onConfirm({ refund, expectedRefund: amount, reason: reason.trim() });
  };
  let action = 'Send request';
  if (isAdmin) action = amount > 0 ? `Cancel and refund ${usd(amount)}` : 'Cancel without refund';

  return (
    <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4" role="dialog" aria-modal="true" aria-labelledby="cancel-title">
      <form onSubmit={submit} className="bg-white rounded-2xl p-6 w-full max-w-md space-y-4 max-h-[90vh] overflow-y-auto">
        <div>
          <h3 id="cancel-title" className="text-lg font-semibold">{isAdmin ? 'Cancel booking' : 'Request a cancellation'}</h3>
          <p className="text-xs text-[#636368] mt-1">{b.id} • {b.guestName} • paid {usd(b.totalAmount)}{amounts.refunded > 0 ? ` (${usd(amounts.refunded)} already refunded)` : ''}</p>
        </div>
        {isAdmin && (
          <fieldset className="space-y-2">
            {options.map(([key, text]) => (
              <label key={key} className={`flex items-center gap-2.5 p-3 rounded-xl border text-sm cursor-pointer ${refund === key ? 'border-[#FEC008] bg-[#FFFBEA]' : 'border-[#ECECEC]'}`}>
                <input type="radio" name="refund" checked={refund === key} onChange={() => setRefund(key)} className="accent-[#3D3D40]" />
                <span className="flex-1">{text}</span>
                <span className="font-semibold tabular-nums">{usd(refundFor(amounts, key))}</span>
              </label>
            ))}
          </fieldset>
        )}
        <Field label={isAdmin ? 'Reason (optional, staff only)' : 'Why should this be canceled? *'}>
          <textarea rows={2} required={!isAdmin} maxLength={500} className={inputCls} value={reason} onChange={(e) => setReason(e.target.value)} />
        </Field>
        {isAdmin && (
          <p className="text-xs text-[#636368]">
            {amount > 0 && (cash ? `They paid cash, so hand back ${usd(amount)} yourself. ` : `${usd(amount)} goes back to their card. `)}
            The guest is emailed and the seats open up. This cannot be undone.
          </p>
        )}
        {error && <p className="text-xs font-semibold text-[#D9251C]">{error}</p>}
        <div className="flex justify-end gap-2">
          <button type="button" onClick={onClose} disabled={busy} className={plainBtn}>Keep booking</button>
          <button type="submit" disabled={busy} className="px-4 py-2 rounded-full bg-[#D9251C] text-white text-xs font-semibold cursor-pointer disabled:opacity-50">
            {busy ? 'Working…' : action}
          </button>
        </div>
      </form>
    </div>
  );
}
