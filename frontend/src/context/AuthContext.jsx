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

  const register = async (name, email, password) => {
    const res = await authService.register({ name, email, password });
    const { token: userToken, user: userObj } = res.data;
    localStorage.setItem('token', userToken);
    setToken(userToken);
    setUser(userObj);
    return userObj;
  };

  const logout = () => {
    localStorage.removeItem('token');
    setToken(null);
    setUser(null);
    window.location.href = '/login';
  };

  const isAuthenticated = !!token;

  return (
    <AuthContext.Provider value={{ user, loading, token, isAuthenticated, login, register, logout }}>
      {children}
    </AuthContext.Provider>
  );
};
