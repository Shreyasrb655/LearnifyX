import React, { createContext, useCallback, useState, useEffect, useRef } from 'react';
import { authService } from '../services/authService';
import { personaliseService } from '../services/personaliseService';
import { begin, currentToken, endLogin, leaveLogin, renewLogin, showsAccount, stillCounts, takeLogin, tokenOf, userOf } from '../services/session.js';

export const AuthContext = createContext();

/** A sign-in that was overtaken: somebody signed in or out in this browser after its button was pressed. Nothing was changed. */
const overtaken = () => Object.assign(new Error('Somebody signed in or out in another tab after this, so this sign-in was not used. Sign in again to use this account.'), { overtaken: true });

export const AuthProvider = ({ children }) => {
  const [user, show] = useState(null);
  /** Whom this tab shows. Its requests know at once, before any page of that account asks for something. */
  const setUser = useCallback((next) => { showsAccount(next?.id); show(next); }, []);
  const [loading, setLoading] = useState(true);
  const [token, setToken] = useState(localStorage.getItem('token'));

  const shown = useRef(null); // whom this tab shows now
  useEffect(() => { shown.current = user; }, [user]);

  useEffect(() => {
    let alive = true;
    let again = null;
    // The answer is about `token`. If the browser holds another login by now, it says nothing about that one: a tab that shows
    // nobody yet asks again with the new login, a signed-out browser signs this tab out, and a student's open tab stays as it is.
    const outdated = () => {
      const now = currentToken();
      if (now === token) return false;
      if (!now) setUser(null);
      if (!now || !shown.current) setToken(now);
      return true;
    };
    const fetchUser = async () => {
      if (token) {
        try {
          const res = await authService.getMe(token);
          if (!alive || outdated()) return;
          setUser(res.data);
        } catch (error) {
          if (!alive || outdated()) return;
          // logic-fixes 3.5: a server that is asleep or restarting is not a sign-out. Keep the
          // token and ask again; only a refusal from the server (401 etc.) signs the user out.
          const status = error.response?.status;
          if (!status || status >= 500) {
            again = setTimeout(fetchUser, 3000);
            return;
          }
          console.error('Failed to fetch user:', error);
          setUser(null);
          setToken(null);
          localStorage.removeItem('token');
        }
      }
      setLoading(false);
    };

    fetchUser();
    return () => { alive = false; clearTimeout(again); };
  }, [token, setUser]);

  // Lesson steps that did not reach the server go out when the app opens or the student signs in, and when the connection is back.
  const student = user?.role === 'STUDENT' ? user.id : null;
  useEffect(() => {
    if (!student) return undefined;
    const send = () => { personaliseService.sendWaitingSteps(student); };
    send();
    window.addEventListener('online', send);
    return () => window.removeEventListener('online', send);
  }, [student]);

  /** Uses the answer of the server, if this sign-in is still the newest one (session.js); otherwise ends the session it began and says so. */
  const enter = (op, data) => {
    if (!takeLogin(op, data.token)) { authService.logout(data.token).catch(() => {}); throw overtaken(); }
    authService.keepDevice(data);
    setToken(data.token);
    setUser(data.user);
    return data.user;
  };

  const login = async (email, password) => {
    const op = begin(); const wanted = () => stillCounts(op);
    try { return enter(op, await authService.login({ email, password }, wanted)); }
    catch (error) { throw error.isAxiosError && !error.response && !wanted() ? overtaken() : error; } // no answer, and nobody waits for it now
  };

  const register = async (userData) => { const op = begin(); return enter(op, await authService.register(userData)); };

  // Phase 13: tell the server so this device's session is revoked (best effort), then clear locally.
  const logout = async () => {
    // This tab's own student, not whoever signed in in another tab. Signed in again elsewhere, the same student is signed out there too.
    const op = begin(); const mine = tokenOf(userOf(token)) ?? token; leaveLogin(op, mine);
    try { if (mine) await authService.logout(mine); } catch { /* already signed out */ }
    endLogin(op, mine); // not the login of a student who came meanwhile
    setToken(null);
    setUser(null);
    window.location.href = '/login';
  };

  /** Swaps in a re-issued token for this device (after "Log out all other devices" of the login `from`). False: that login is not the one here now. */
  const replaceToken = (from, next) => {
    if (!renewLogin(from, next)) return false;
    setToken(next);
    return true;
  };

  const isAuthenticated = !!token;

  return (
    <AuthContext.Provider value={{ user, loading, token, isAuthenticated, login, register, logout, replaceToken }}>
      {children}
    </AuthContext.Provider>
  );
};
