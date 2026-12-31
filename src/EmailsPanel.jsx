// EMAILS: which emails go out, to whom. Guest emails switch on or off; every person who can be sent staff alerts has a row, every box can be changed.
import React from 'react';
import { card, Chip } from './ui.jsx';
import OperatorLink from './OperatorLink.jsx';
import { pagesOf } from './operatorPages.js';
import { STAFF_ALERTS, guestOn, gets, alertsOpenTo, hears } from '../shared/emails.js';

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

export default function EmailsPanel({ emails, team, operators = [], locations = [], busy, onSave, onSaveAlerts, onSavePlaces }) {
  if (!emails) return null;
  const people = team?.people || [];
  // Same groups as the Team list: Descubre (platform) people hear about every booking, an operator's people about their own
  const pages = pagesOf(operators);
  const groups = [
    { name: 'Descubre', page: pages[''], rows: people.filter((p) => p.wheelz) },
    ...operators.map((o) => ({ name: o.name, page: pages[o.code], paused: !o.active, rows: people.filter((p) => !p.wheelz && p.operatorCode === o.code) }))
  ].filter((g) => g.rows.length);
  const setGuest = (event, on) => onSave({ ...emails, guest: { ...emails.guest, [event]: on } });
  const setAlert = (p, alert, on) => onSaveAlerts(p.email, STAFF_ALERTS.filter((a) => (a === alert ? on : gets(emails, p, a))));
  const setPlace = (p, id, on) => onSavePlaces(p.email, locations.map((l) => l.id).filter((x) => (x === id ? on : hears(emails, p, [x]))));
  const first = (i) => (i === 0 ? ' pl-3 border-l border-[#ECECEC]' : '');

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
            <tr className="border-b border-[#ECECEC]"><th className={th}>Staff alerts</th>{STAFF_ALERTS.map((a) => <th key={a} className={th}>{ALERT_LABEL[a]}</th>)}{locations.map((l, i) => <th key={l.id} className={`${th}${first(i)}`}>{l.name}</th>)}</tr>
          </thead>
          <tbody className="divide-y divide-[#ECECEC]">
            {groups.map((g) => (
              <React.Fragment key={g.name}>
                <tr><td colSpan={STAFF_ALERTS.length + locations.length + 1} className="pt-3 pb-1.5 font-semibold"><span className="flex items-center gap-2"><OperatorLink page={g.page}>{g.name}</OperatorLink>{g.paused && <Chip tone="bad">Paused</Chip>}</span></td></tr>
                {g.rows.map((p) => (
                  <tr key={p.email}>
                    <td className={`${td} break-all min-w-[11rem]`}>{p.email}</td>
                    {STAFF_ALERTS.map((a) => (
                      <td key={a} className={td}>
                        {alertsOpenTo(p).includes(a) && (
                          <input type="checkbox" aria-label={`${p.email}: ${ALERT_LABEL[a]}`} className={box} disabled={busy} checked={gets(emails, p, a)} onChange={(e) => setAlert(p, a, e.target.checked)} />
                        )}
                      </td>
                    ))}
                    {locations.map((l, i) => (
                      <td key={l.id} className={`${td}${first(i)}`}>
                        <input type="checkbox" aria-label={`${p.email}: ${l.name}`} className={box} disabled={busy} checked={hears(emails, p, [l.id])} onChange={(e) => setPlace(p, l.id, e.target.checked)} />
                      </td>
                    ))}
                  </tr>
                ))}
              </React.Fragment>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
