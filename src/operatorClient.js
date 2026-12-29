// The operator's sign-in client. Fetched only for operators (src/operatorAuth.js), never with the booking page.
import { createClient } from '@supabase/supabase-js';

export function makeClient(url, publishableKey) {
  try {
    return createClient(url.trim(), publishableKey.trim(), {
      auth: { flowType: 'implicit', detectSessionInUrl: true, persistSession: true, autoRefreshToken: true }
    });
  } catch (err) {
    // A malformed VITE_SUPABASE_URL must not take down the whole storefront
    console.error('Operator sign-in disabled: check VITE_SUPABASE_URL in .env.local', err);
    return null;
  }
}
