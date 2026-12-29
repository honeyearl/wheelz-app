// Loads the API code with Supabase, Stripe and Resend replaced by the in-memory stand-ins in fake.mjs.
// Import this first in a test, then load the code under test with load('api/…').
import { mock } from 'node:test';
import * as fake from './fake.mjs';

const app = new URL('../../', import.meta.url);
mock.module(new URL('server/clients.js', app).href, { namedExports: { supabase: fake.supabase, stripe: fake.stripe, resend: fake.resend } });
Object.assign(process.env, {
  EMAIL_FROM: 'Wheelz <test@wheelz.test>',
  ADMIN_EMAILS: 'admin@wheelz.test',
  OPERATOR_ALERT_EMAIL: 'dock@wheelz.test',
  SUPABASE_SERVICE_ROLE_KEY: 'test-key',
  STRIPE_WEBHOOK_SECRET: 'whsec_test',
  CASH_PAYMENTS: 'on'
});

export const load = (path) => import(new URL(path, app).href);
export { fake };
/** A date n days from today, in Puerto Rico (YYYY-MM-DD). */
export const day = (n) => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Puerto_Rico' }).format(new Date(Date.now() + n * 86400000));
/** A request as a browser on `origin` would send it. */
export const request = (url, { method = 'GET', origin, body, headers = {} } = {}) =>
  new Request(`https://book.test${url}`, { method, headers: { 'user-agent': 'test', ...(origin ? { origin } : {}), ...headers }, ...(body === undefined ? {} : { body: typeof body === 'string' ? body : JSON.stringify(body) }) });
