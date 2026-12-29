// Which emails go out. Guest emails are on or off for everyone; each team member picks the staff alerts they get.
// Saved as one row (id 'emails') in the catalog table: { guest: { event: true|false }, people: { email: [alerts] }, places: { email: [location ids] } }.
export const GUEST_EVENTS = ['confirmation', 'waiver', 'cashReceipt', 'cancellation', 'cartReminder'];
export const STAFF_ALERTS = ['booking', 'waiver', 'cancellation', 'request'];

/** Fills in defaults (everything on) and drops anything unknown. */
export const cleanEmailSettings = (raw) => ({
  guest: Object.fromEntries(GUEST_EVENTS.map((e) => [e, raw?.guest?.[e] !== false])),
  people: Object.fromEntries(
    Object.entries(raw?.people || {})
      .filter(([email, list]) => email && Array.isArray(list))
      .map(([email, list]) => [email.trim().toLowerCase(), STAFF_ALERTS.filter((a) => list.includes(a))])
  ),
  places: Object.fromEntries(
    Object.entries(raw?.places || {})
      .filter(([email, list]) => email && Array.isArray(list))
      .map(([email, list]) => [email.trim().toLowerCase(), [...new Set(list.filter((p) => typeof p === 'string' && /^[a-z0-9-]{1,40}$/.test(p)))]])
  )
});

/** Is this person told about bookings at these locations? No saved choice = every location; a booking with no location goes to everyone. */
export const hears = (settings, person, places = []) => {
  const list = settings?.places?.[String(person.email).toLowerCase()];
  return !list || !places.length || places.some((p) => list.includes(p));
};

export const guestOn = (settings, event) => settings?.guest?.[event] !== false;
const ROLE_ALERTS = ['booking', 'waiver', 'cancellation'];

/** The alerts a person can be sent at all. Requests go to the people who decide on them: owners, Wheelz admins, an operator's operators. */
export const alertsOpenTo = (p) => (p.owner || (p.role === 'admin' && !p.operatorCode) || (p.role === 'operator' && p.operatorCode) ? STAFF_ALERTS : ROLE_ALERTS);

/**
 * Does this person get this alert? `person` = { email, on, owner, role, operatorCode } (server/operators.js alertPeople).
 * `on` is their Alerts switch in the Team list; owners are sent requests either way. A saved choice then narrows it; with none saved they get everything.
 * `places` = the booking's location ids, when the alert is about a booking.
 */
export const gets = (settings, person, alert, places) => {
  if (!alertsOpenTo(person).includes(alert) || !hears(settings, person, places)) return false;
  if (!person.on && !(person.owner && alert === 'request')) return false;
  const list = settings?.people?.[String(person.email).toLowerCase()];
  return !list || list.includes(alert);
};
/** True when the list would only work with the person's Alerts switch on. */
export const needsSwitch = (person, list) => list.some((a) => !(person.owner && a === 'request'));
