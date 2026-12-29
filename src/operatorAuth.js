import { useEffect, useState } from 'react';
import { onDemand } from './onDemand.js';

// Browser-safe Supabase client, used ONLY to hold the operator's sign-in session.
// All booking data still comes through /api/operator, which checks the allow-list and role.
const url = import.meta.env.VITE_SUPABASE_URL;
const publishableKey = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY;

/** False when sign-in is not set up; the sign-in page says so. */
export const operatorSignInSetUp = Boolean(url && publishableKey);

// Customers never download the sign-in client. It is fetched for someone who arrives from an operator link,
// is already signed in on this device, or opens the Operator Portal.
const arrivedAsOperator = (() => {
  try {
    const params = new URLSearchParams(window.location.search);
    return params.has('signin') || params.get('operator') === '1' || window.location.hash.includes('access_token=') || Object.keys(window.localStorage).some((k) => /^sb-.+-auth-token$/.test(k));
  } catch {
    return true; // storage is blocked: load it, as before
  }
})();

const fetchClient = onDemand(() => import('./operatorClient.js'));
let client; // a promise of the client, or of null when sign-in is not set up
const loadClient = () =>
  (client ||= operatorSignInSetUp
    ? fetchClient()
        .then((m) => m.makeClient(url, publishableKey))
        .catch((err) => {
          console.error('Operator sign-in could not load:', err);
          client = undefined; // try again next time
          return null;
        })
    : Promise.resolve(null));

/** Current operator session (null when signed out). `wanted`: the Operator Portal is open. */
export function useOperatorSession(wanted = false) {
  const [session, setSession] = useState(null);
  const [ready, setReady] = useState(!operatorSignInSetUp);
  const [available, setAvailable] = useState(operatorSignInSetUp);
  const [linkError, setLinkError] = useState('');
  const load = wanted || arrivedAsOperator;

  useEffect(() => {
    if (!operatorSignInSetUp || !load) return undefined;
    const params = new URLSearchParams(window.location.search);
    const tokenHash = params.get('signin');
    if (tokenHash) {
      params.delete('signin'); // one-time: remove it from the address bar right away
      const rest = params.toString();
      window.history.replaceState(null, '', `${window.location.pathname}${rest ? `?${rest}` : ''}${window.location.hash}`);
    }
    let stopped = false;
    let unsubscribe = () => {};
    const start = async () => {
      const supabaseBrowser = await loadClient();
      if (!supabaseBrowser) {
        setAvailable(false);
        return setReady(true);
      }
      if (!stopped) {
        const { data: sub } = supabaseBrowser.auth.onAuthStateChange((_event, next) => setSession(next));
        unsubscribe = () => sub.subscription.unsubscribe();
      }
      if (tokenHash) {
        let { error } = await supabaseBrowser.auth.verifyOtp({ token_hash: tokenHash, type: 'email' });
        if (error) ({ error } = await supabaseBrowser.auth.verifyOtp({ token_hash: tokenHash, type: 'magiclink' }));
        if (error) setLinkError('That sign-in link has expired or was already used. Enter your email to get a new one.');
      }
      const { data } = await supabaseBrowser.auth.getSession();
      setSession(data.session);
      setReady(true);
    };
    start();
    return () => {
      stopped = true;
      unsubscribe();
    };
  }, [load]);

  return { session, ready, available, linkError };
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

export const signOutOperator = async () => (await loadClient())?.auth.signOut();
