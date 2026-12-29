import api from './api';
import { deviceHints } from './deviceHints';
import { withToken } from './session.js';

// logic-fixes 3.2: this browser's device id (also kept by the server in an httpOnly cookie).
const DEVICE_KEY = 'lx_device_id';
const withDevice = async (data) => ({ ...data, device_id: localStorage.getItem(DEVICE_KEY) || undefined, device: await deviceHints() });
const keepDevice = (body) => {
  if (body?.device_id) localStorage.setItem(DEVICE_KEY, body.device_id);
  return body;
};

export const authService = {
  login: async (data) => {
    const res = await api.post('/auth/login', await withDevice(data), { withCredentials: true });
    keepDevice(res.data.data);
    return res.data;
  },
  register: async (data) => {
    const res = await api.post('/auth/register', await withDevice(data), { withCredentials: true });
    return keepDevice(res.data.data);
  },
  getMe: (token) => api.get('/auth/me', withToken(token)).then((res) => res.data),
  // Phase 13 A2: signed-in devices
  sessions: () => api.get('/auth/sessions').then((res) => res.data.data),
  logout: (token) => api.post('/auth/logout', undefined, withToken(token)).then((res) => res.data.data),
  revokeSession: (sid) => api.delete(`/auth/sessions/${sid}`).then((res) => res.data.data),
  logoutOthers: () => api.post('/auth/sessions/logout-others').then((res) => res.data.data),
};
