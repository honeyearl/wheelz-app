// Remembers the printed QR code (?qr=CODE) that brought a visitor, for 7 days, so the booking is counted for it.
const KEY = 'wheelz_qr';
const DAYS = 7;

export function captureSource() {
  try {
    const params = new URLSearchParams(window.location.search);
    const code = (params.get('qr') || '').trim().toLowerCase().replace(/[^a-z0-9-]/g, '').slice(0, 40);
    if (!code) return;
    window.localStorage.setItem(KEY, JSON.stringify({ code, expires: Date.now() + DAYS * 86400000 }));
    params.delete('qr');
    const qs = params.toString();
    window.history.replaceState({}, '', window.location.pathname + (qs ? `?${qs}` : ''));
  } catch {
    // Ignore storage errors (private browsing)
  }
}

export function savedSource() {
  try {
    const saved = JSON.parse(window.localStorage.getItem(KEY) || 'null');
    if (saved?.expires > Date.now()) return saved.code;
  } catch {
    // Ignore storage errors
  }
  return '';
}
