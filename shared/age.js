// Age from a date of birth, used by the rider forms (the agreement asks riders to be 21).
export const ADULT_AGE = 21;

const todayInPR = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Puerto_Rico' }).format(new Date());

/** Whole years between a YYYY-MM-DD birth date and today in Puerto Rico; null when the date is not real. */
export function ageOn(dob, today = todayInPR()) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(dob || ''));
  if (!m) return null;
  const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
  if (d.getUTCMonth() !== +m[2] - 1 || d.getUTCDate() !== +m[3] || dob > today || +m[1] < 1900) return null;
  const [y, mo, da] = today.split('-').map(Number);
  return y - +m[1] - (mo < +m[2] || (mo === +m[2] && da < +m[3]) ? 1 : 0);
}
