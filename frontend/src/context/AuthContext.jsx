import React, { createContext, useState, useEffect } from 'react';
import { authService } from '../services/authService';

export const AuthContext = createContext();

export const AuthProvider = ({ children }) => {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);
  const [token, setToken] = useState(localStorage.getItem('token'));

  useEffect(() => {
    const fetchUser = async () => {
      if (token) {
        try {
          const res = await authService.getMe();
          setUser(res.data);
        } catch (error) {
          console.error('Failed to fetch user:', error);
          setUser(null);
          setToken(null);
          localStorage.removeItem('token');
        }
      }
      setLoading(false);
    };

    fetchUser();
  }, [token]);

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
