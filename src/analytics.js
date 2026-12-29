// Vercel Web Analytics: page views, plus when a booking starts and when it is completed.
import { inject, track } from '@vercel/analytics';

const KEY = 'wheelz_src';

// Where the visitor came from: links on descubrecatano.com end in ?src=home. Kept for this tab.
const src = (() => {
  try {
    const fromLink = (new URLSearchParams(window.location.search).get('src') || '').toLowerCase().replace(/[^a-z0-9-]/g, '').slice(0, 30);
    if (fromLink) window.sessionStorage.setItem(KEY, fromLink);
    return fromLink || window.sessionStorage.getItem(KEY) || 'direct';
  } catch {
    return 'direct';
  }
})();

export function startAnalytics() {
  inject({
    // Links from emails carry private tokens (?signin=, ?t=): only the page and ?src= are ever reported
    beforeSend: (event) => {
      try {
        const url = new URL(event.url);
        const from = url.searchParams.get('src');
        url.search = from ? `?src=${encodeURIComponent(from)}` : '';
        url.hash = '';
        return { ...event, url: url.toString() };
      } catch {
        return null;
      }
    }
  });
}

/** name: 'booking_start' | 'booking_completed'; offering: its address (slug). */
export function trackBooking(name, offering) {
  try {
    track(name, { offering, src });
  } catch {
    // Analytics never gets in the way of a booking
  }
}
