// Which other sites may read the public endpoints from a browser:
// the homepage (with and without www) and a developer's own machine.
const SITES = ['https://descubrecatano.com', 'https://www.descubrecatano.com'];
const LOCAL = /^https?:\/\/(localhost|127\.0\.0\.1)(:\d{1,5})?$/;

/** The caller's site when it is allowed, else ''. */
export const allowedOrigin = (request) => {
  const origin = request.headers.get('origin') || '';
  return SITES.includes(origin) || LOCAL.test(origin) ? origin : '';
};

/** Headers for a response another site may read. `Vary: Origin` is always sent, so a copy cached for one site is never served to another. */
export function corsHeaders(request, methods = 'GET, OPTIONS') {
  const origin = allowedOrigin(request);
  return {
    Vary: 'Origin',
    ...(origin ? { 'Access-Control-Allow-Origin': origin, 'Access-Control-Allow-Methods': methods, 'Access-Control-Allow-Headers': 'Content-Type', 'Access-Control-Max-Age': '86400' } : {})
  };
}

/** Answer to the browser's question "may I send this?" before a request from another site. */
export const preflight = (request, methods) => new Response(null, { status: 204, headers: corsHeaders(request, methods) });
