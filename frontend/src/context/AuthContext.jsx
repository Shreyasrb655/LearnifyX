import React, { createContext, useState, useEffect } from 'react';
import { authService } from '../services/authService';
import { personaliseService } from '../services/personaliseService';

export const AuthContext = createContext();

export const AuthProvider = ({ children }) => {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);
  const [token, setToken] = useState(localStorage.getItem('token'));

  useEffect(() => {
    let alive = true;
    let again = null;
    const fetchUser = async () => {
      if (token) {
        try {
          const res = await authService.getMe();
          if (!alive) return;
          setUser(res.data);
        } catch (error) {
          if (!alive) return;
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
  }, [token]);

  // Lesson steps that did not reach the server go out when the app opens or the student signs in, and when the connection is back.
  const student = user?.role === 'STUDENT' ? user.id : null;
  useEffect(() => {
    if (!student) return undefined;
    const send = () => { personaliseService.sendWaitingSteps(student); };
    send();
    window.addEventListener('online', send);
    return () => window.removeEventListener('online', send);
  }, [student]);

  const login = async (email, password) => {
    const res = await authService.login({ email, password });
    const { token: userToken, user: userObj } = res.data;
    localStorage.setItem('token', userToken);
    setToken(userToken);
    setUser(userObj);
    return userObj;
  };

  const register = async (userData) => {
    const { token: userToken, user: userObj } = await authService.register(userData);
    localStorage.setItem('token', userToken);
    setToken(userToken);
    setUser(userObj);
    return userObj;
  };

  // Phase 13: tell the server so this device's session is revoked (best effort), then clear locally.
  const logout = async () => {
    try { if (localStorage.getItem('token')) await authService.logout(); } catch { /* already signed out */ }
    localStorage.removeItem('token');
    setToken(null);
    setUser(null);
    window.location.href = '/login';
  };

  /** Swaps in a re-issued token for this device (after "Log out all other devices"). */
  const replaceToken = (next) => {
    if (!next) return;
    localStorage.setItem('token', next);
    setToken(next);
  };

  const isAuthenticated = !!token;

  return (
    <AuthContext.Provider value={{ user, loading, token, isAuthenticated, login, register, logout, replaceToken }}>
      {children}
    </AuthContext.Provider>
  );
};
