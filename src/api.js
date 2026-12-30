// Small fetch helpers for the Wheelz API routes.
async function call(url, options = {}) {
  let res;
  try {
    res = await fetch(url, options);
  } catch {
    throw new Error('Could not reach the server. Check your connection and try again.');
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data.ok) {
    const err = new Error(data.error || 'Something went wrong. Please try again.');
    err.code = res.status;
    throw err;
  }
  return data;
}

const json = (body, token) => ({
  method: 'POST',
  headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
  body: JSON.stringify(body)
});

export const fetchCatalog = () => call('/api/catalog?live=1'); // the booking page's view; plain /api/catalog is the homepage's
export const fetchCards = () => call('/api/catalog'); // the homepage's view: public cards only

export const fetchWaiverBooking = (id, token) =>
  call(`/api/waivers?booking=${encodeURIComponent(id)}&t=${encodeURIComponent(token)}`);

export const submitWaiver = (payload) => call('/api/waivers', json(payload));

export async function fetchPortal(accessToken) {
  try {
    return await call('/api/operator', { headers: { Authorization: `Bearer ${accessToken}` } });
  } catch (err) {
    if (err.code === 403) err.message = 'This email is not authorized for the Operator Portal.';
    throw err;
  }
}

export const portalAction = (accessToken, action, payload = {}) => call('/api/operator', json({ action, ...payload }, accessToken));

export const checkCode = (code) => call(`/api/codes?code=${encodeURIComponent(code)}`);

export const fetchCart = (id, token) => call(`/api/carts?id=${encodeURIComponent(id)}&t=${encodeURIComponent(token)}`);

// "Tell me when this opens": the waitlist for an offering that is not on sale yet
export const joinWaitlist = (offering, email, locale) => call('/api/interest', json({ offering, email, locale, src: 'book' }));
