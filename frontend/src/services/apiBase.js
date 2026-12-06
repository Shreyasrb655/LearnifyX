// Phase 13: the browser talks to the API by relative path. In dev, Vite proxies /api (and
// /socket.io) to the backend, so the same build works from localhost and from a phone on the LAN.
// VITE_API_BASE_URL still overrides it (for a separately hosted API).
export const API_BASE = import.meta.env.VITE_API_BASE_URL || '/api';
