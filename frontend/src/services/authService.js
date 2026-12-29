import api from './api';
import { deviceHints } from './deviceHints';
import { withToken } from './session.js';

// logic-fixes 3.2: this browser's device id (also kept by the server in an httpOnly cookie).
const DEVICE_KEY = 'lx_device_id';
// A browser without one offers an id of its own, the same from every tab: two students who sign in for the first time at the same moment
// are then registered with one id, whichever answer comes last and whichever is used.
const OFFER_KEY = 'lx_device_offer';
function offer() {
  const id = localStorage.getItem(OFFER_KEY) || [...crypto.getRandomValues(new Uint8Array(32))].map((b) => b.toString(16).padStart(2, '0')).join('');
  localStorage.setItem(OFFER_KEY, id);
  return id;
}
async function withDevice(data) {
  const id = localStorage.getItem(DEVICE_KEY);
  return { ...data, ...(id ? { device_id: id } : { device_offer: offer() }), device: await deviceHints() };
}

export const authService = {
  /** wanted: asked before a sign-in that got no answer is sent again (api.js). Neither keeps anything: whether the answer counts is AuthContext's to say. */
  login: async (data, wanted) => (await api.post('/auth/login', await withDevice(data), { withCredentials: true, wanted })).data.data,
  register: async (data) => (await api.post('/auth/register', await withDevice(data), { withCredentials: true })).data.data,
  /** The device id of an answer that counts. */
  keepDevice: (body) => { if (body?.device_id) localStorage.setItem(DEVICE_KEY, body.device_id); },
  getMe: (token) => api.get('/auth/me', withToken(token)).then((res) => res.data),
  // Phase 13 A2: signed-in devices. Always with the login of the page that asks (useOwnLogin.js), never with whichever is there now.
  sessions: (token) => api.get('/auth/sessions', withToken(token)).then((res) => res.data.data),
  logout: (token) => api.post('/auth/logout', undefined, withToken(token)).then((res) => res.data.data),
  revokeSession: (sid, token) => api.delete(`/auth/sessions/${sid}`, withToken(token)).then((res) => res.data.data),
  logoutOthers: (token) => api.post('/auth/sessions/logout-others', undefined, withToken(token)).then((res) => res.data.data),
};
