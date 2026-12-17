import { useEffect, useState } from 'react';
import { createClient } from '@supabase/supabase-js';

// Browser-safe Supabase client, used ONLY to hold the operator's sign-in session.
// All booking data still comes through /api/operator, which checks the allow-list and role.
const url = import.meta.env.VITE_SUPABASE_URL;
const publishableKey = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY;

function makeClient() {
  if (!url || !publishableKey) return null;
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

export const supabaseBrowser = makeClient();

/** Current operator session (null when signed out). */
export function useOperatorSession() {
  const [session, setSession] = useState(null);
  const [ready, setReady] = useState(!supabaseBrowser);

  useEffect(() => {
    if (!supabaseBrowser) return undefined;
    supabaseBrowser.auth.getSession().then(({ data }) => {
      setSession(data.session);
      setReady(true);
    });
    const { data: sub } = supabaseBrowser.auth.onAuthStateChange((_event, next) => setSession(next));
    return () => sub.subscription.unsubscribe();
  }, []);

  return { session, ready };
}

export async function requestOperatorLink(email) {
  const res = await fetch('/api/operator', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email })
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data.ok) throw new Error(data.error || 'Could not send the sign-in link.');
  return data.message;
}

export const signOutOperator = () => supabaseBrowser?.auth.signOut();
