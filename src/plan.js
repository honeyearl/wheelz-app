// A visitor's plan: the experiences saved on descubrecatano.com, opened here at /plan.
// The homepage writes the same cookie, so the plan is the same on both sites.
const COOKIE = 'dc_plan';
const DAYS = 30;
const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

const clean = (list) => [...new Set(list.map((s) => String(s).trim().toLowerCase()).filter((s) => SLUG.test(s) && s.length <= 60))].slice(0, 20);

/** The plan's addresses (slugs): from the link (?plan=a,b) when it names any, saved for later; otherwise from the cookie. */
export function readPlan() {
  try {
    const fromLink = clean((new URLSearchParams(window.location.search).get('plan') || '').split(','));
    if (fromLink.length) {
      writePlan(fromLink);
      return fromLink;
    }
    const saved = document.cookie.split('; ').find((c) => c.startsWith(`${COOKIE}=`));
    return saved ? clean(decodeURIComponent(saved.slice(COOKIE.length + 1)).split(',')) : [];
  } catch {
    return [];
  }
}

/** Saves the plan for both sites (an empty plan removes it). */
export function writePlan(slugs) {
  try {
    const shared = /(^|\.)descubrecatano\.com$/.test(window.location.hostname) ? '; Domain=.descubrecatano.com' : '';
    const value = clean(slugs).join(',');
    document.cookie = `${COOKIE}=${encodeURIComponent(value)}; Path=/${shared}; Max-Age=${value ? DAYS * 86400 : 0}; SameSite=Lax; Secure`;
  } catch {
    // Cookies are blocked: the plan still works from the link
  }
}

/** A booked experience leaves the plan. Returns what is left (the same list when it was not in it). */
export function dropFromPlan(plan, slug) {
  if (!plan.includes(slug)) return plan;
  const left = plan.filter((s) => s !== slug);
  writePlan(left);
  return left;
}
