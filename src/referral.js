// Remembers a partner's ?ref=CODE link for 30 days so the booking is credited to them.
const KEY = 'wheelz_ref';
const DAYS = 30;

export function captureReferral() {
  try {
    const params = new URLSearchParams(window.location.search);
    const code = (params.get('ref') || '').trim().toUpperCase().replace(/[^A-Z0-9-]/g, '');
    if (code.length >= 3) {
      window.localStorage.setItem(KEY, JSON.stringify({ code, expires: Date.now() + DAYS * 86400000 }));
      params.delete('ref');
      const qs = params.toString();
      window.history.replaceState({}, '', window.location.pathname + (qs ? `?${qs}` : ''));
    }
  } catch {
    // Ignore storage errors (private browsing)
  }
}

export function savedReferral() {
  try {
    const saved = JSON.parse(window.localStorage.getItem(KEY) || 'null');
    if (saved && saved.expires > Date.now()) return saved.code;
  } catch {
    // Ignore storage errors
  }
  return '';
}
