// Where the browser reaches the API.
// - Dev (and LAN phones): relative '/api'; Vite proxies /api and /socket.io to the backend.
// - Production (Render): VITE_API_URL is the backend's origin, e.g. https://learnifyx-api.onrender.com,
//   baked in at build time. VITE_API_BASE_URL (a full .../api URL) is still honoured for older setups.
const apiUrl = (import.meta.env.VITE_API_URL || '').trim().replace(/\/+$/, '');

export const API_BASE = apiUrl
  ? (apiUrl.endsWith('/api') ? apiUrl : `${apiUrl}/api`)
  : (import.meta.env.VITE_API_BASE_URL || '/api');
