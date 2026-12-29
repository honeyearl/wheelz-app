// EMAILS: which emails go out, to whom. Guest emails switch on or off; each team member picks their staff alerts.
import React from 'react';
import { card } from './ui.jsx';
import { STAFF_ALERTS, guestOn, wants } from '../shared/emails.js';

const ALERT_LABEL = { booking: 'New booking', waiver: 'Waivers complete', cancellation: 'Canceled / refunded', request: 'Requests' };
// [event, guest switch, staff alert, other recipient]
const EVENTS = [
  ['Booking confirmed', 'confirmation', 'booking', ''],
  ['Waivers complete', 'waiver', 'waiver', ''],
  ['Cash receipt', 'cashReceipt', '', ''],
  ['Canceled, refund, deposit return', 'cancellation', 'cancellation', ''],
  ['Checkout reminder', 'cartReminder', '', ''],
  ['Cancellation request', '', 'request', ''],
  ['Cancellation declined', '', '', 'Requester'],
  ['Offering change request', '', 'request', ''],
  ['Offering change decision', '', '', 'Requester'],
  ['Commission payment', '', '', 'Partner'],
  ['Sign-in link', '', '', 'Person signing in']
];
const th = 'text-left font-semibold text-[#636368] py-2 pr-3 whitespace-nowrap';
const td = 'py-2 pr-3 align-middle';
const box = 'accent-[#3D3D40] w-4 h-4 cursor-pointer disabled:cursor-default';

export default function EmailsPanel({ emails, team, busy, onSave }) {
  if (!emails) return null;
  const locked = team?.vercel?.alerts || [];
  const members = team?.members || [];
  const people = [...new Set([...locked, ...members.filter((m) => m.alerts).map((m) => m.email)])];
  const setGuest = (event, on) => onSave({ ...emails, guest: { ...emails.guest, [event]: on } });
  const setAlert = (email, alert, on) => {
    const now = STAFF_ALERTS.filter((a) => (a === alert ? on : wants(emails, email, a)));
    onSave({ ...emails, people: { ...emails.people, [email]: now } });
  };

  return (
    <section className={`${card} space-y-4`} aria-label="Emails">
      <h3 className="text-sm font-semibold">Emails</h3>
      <div className="overflow-x-auto">
        <table className="w-full text-xs">
          <thead>
            <tr className="border-b border-[#ECECEC]"><th className={th}>Event</th><th className={th}>Guest</th><th className={th}>Staff alert</th><th className={th}>Other</th></tr>
          </thead>
          <tbody className="divide-y divide-[#ECECEC]">
            {EVENTS.map(([label, guest, alert, other]) => (
              <tr key={label}>
                <td className={td}>{label}</td>
                <td className={td}>{guest && <input type="checkbox" aria-label={`${label}: guest`} className={box} disabled={busy} checked={guestOn(emails, guest)} onChange={(e) => setGuest(guest, e.target.checked)} />}</td>
                <td className={`${td} text-[#636368]`}>{ALERT_LABEL[alert] || ''}</td>
                <td className={`${td} text-[#636368]`}>{other}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full text-xs">
          <thead>
            <tr className="border-b border-[#ECECEC]"><th className={th}>Staff alerts</th>{STAFF_ALERTS.map((a) => <th key={a} className={th}>{ALERT_LABEL[a]}</th>)}</tr>
          </thead>
          <tbody className="divide-y divide-[#ECECEC]">
            {people.map((email) => (
              <tr key={email}>
                <td className={`${td} break-all min-w-[11rem]`}>{email}</td>
                {STAFF_ALERTS.map((a) => (
                  <td key={a} className={td}>
                    <input type="checkbox" aria-label={`${email}: ${ALERT_LABEL[a]}`} className={box} disabled={busy || locked.includes(email)} checked={locked.includes(email) || wants(emails, email, a)} onChange={(e) => setAlert(email, a, e.target.checked)} />
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
