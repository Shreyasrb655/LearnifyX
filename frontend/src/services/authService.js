import api from './api';

export const authService = {
  login: (data) => api.post('/auth/login', data).then((res) => res.data),
  register: (data) => api.post('/auth/register', data).then((res) => res.data.data),
  getMe: () => api.get('/auth/me').then((res) => res.data),
  // Phase 13 A2: signed-in devices
  sessions: () => api.get('/auth/sessions').then((res) => res.data.data),
  logout: () => api.post('/auth/logout').then((res) => res.data.data),
  revokeSession: (sid) => api.delete(`/auth/sessions/${sid}`).then((res) => res.data.data),
  logoutOthers: () => api.post('/auth/sessions/logout-others').then((res) => res.data.data),
};
