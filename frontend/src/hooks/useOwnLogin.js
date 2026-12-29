import { useCallback, useEffect, useRef, useState } from 'react';
import { currentToken, sameSignIn } from '../services/session.js';
import { useAuth } from './useAuth.js';

export const ACCOUNT_CHANGED = 'Your signed-in account has changed. Refresh this page to continue.';

/**
 * For a page about one account (Profile, Your devices): it belongs to the sign-in it was opened with. If this browser is signed in
 * differently by now, by another student or a teacher in another tab, the page sends nothing and shows nothing that arrives.
 * own(send): send(login) with exactly that login. Resolves to { data, login }, or to null when the account has changed.
 */
export function useOwnLogin() {
  const { token } = useAuth();
  const opened = useRef(token);
  const [changed, setChanged] = useState(false);
  const mine = useCallback(() => { const now = currentToken(); return sameSignIn(now, opened.current) ? now : null; }, []);

  useEffect(() => {
    const look = () => { if (!mine()) setChanged(true); };
    window.addEventListener('storage', look); // another tab signed in or out
    return () => window.removeEventListener('storage', look);
  }, [mine]);

  const own = useCallback(async (send) => {
    const login = mine();
    if (login) {
      try { const data = await send(login); if (mine()) return { data, login }; } catch (error) { if (mine()) throw error; }
    }
    setChanged(true);
    return null;
  }, [mine]);
  /** This sign-in has a new token now. */
  const renewed = useCallback((next) => { opened.current = next; }, []);
  return { own, changed, renewed };
}
