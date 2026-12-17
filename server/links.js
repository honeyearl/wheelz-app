// Public links used in emails and QR codes.
// PUBLIC_SITE_URL (e.g. https://wheelzpr.com) wins; otherwise the current request's origin is used.
export const siteOrigin = (request) =>
  (process.env.PUBLIC_SITE_URL || new URL(request.url).origin).replace(/\/$/, '');

export const waiverLink = (origin, booking) =>
  `${origin}/?waiver=${encodeURIComponent(booking.id)}&t=${encodeURIComponent(booking.waiver_token || '')}`;

// What the QR code on the confirmation email opens: the booking inside the Operator Portal.
export const checkinLink = (origin, bookingId) => `${origin}/?operator=1&checkin=${encodeURIComponent(bookingId)}`;

export const portalLink = (origin, tab = '') => `${origin}/?operator=1${tab ? `&tab=${tab}` : ''}`;
