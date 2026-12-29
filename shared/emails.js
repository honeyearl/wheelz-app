// Which emails go out. Guest emails are on or off for everyone; each team member picks the staff alerts they get.
// Saved as one row (id 'emails') in the catalog table: { guest: { event: true|false }, people: { email: [alerts] } }.
export const GUEST_EVENTS = ['confirmation', 'waiver', 'cashReceipt', 'cancellation', 'cartReminder'];
export const STAFF_ALERTS = ['booking', 'waiver', 'cancellation', 'request'];

/** Fills in defaults (everything on) and drops anything unknown. */
export const cleanEmailSettings = (raw) => ({
  guest: Object.fromEntries(GUEST_EVENTS.map((e) => [e, raw?.guest?.[e] !== false])),
  people: Object.fromEntries(
    Object.entries(raw?.people || {})
      .filter(([email, list]) => email && Array.isArray(list))
      .map(([email, list]) => [email.trim().toLowerCase(), STAFF_ALERTS.filter((a) => list.includes(a))])
  )
});

export const guestOn = (settings, event) => settings?.guest?.[event] !== false;
/** A person with no saved choice gets every alert. */
export const wants = (settings, email, alert) => {
  const list = settings?.people?.[String(email).toLowerCase()];
  return !list || list.includes(alert);
};
