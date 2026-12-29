import { io } from 'socket.io-client';
import { API_BASE } from './apiBase';
import { currentToken, tabAccount, tokenOf, userOf } from './session.js';

/**
 * Phase 13 C: one Socket.IO connection per page, authenticated with the same JWT as the API.
 * In dev Vite proxies /socket.io to the backend; with a separately hosted API (VITE_API_BASE_URL)
 * the socket goes to that API's origin.
 */
const socketOrigin = () => {
  if (/^https?:\/\//.test(API_BASE)) return new URL(API_BASE).origin;
  return undefined; // same origin
};

export function openSocket() {
  const opener = tabAccount() ?? userOf(currentToken()); // the account of this tab, also when the connection breaks and comes back: never whoever is signed in by then
  return io(socketOrigin(), {
    path: '/socket.io',
    auth: (cb) => cb({ token: opener == null ? currentToken() : tokenOf(opener) }),
    // class-fix Part 1: websocket first with no fallback could hang on "Connecting..." behind a proxy
    // that refuses the upgrade. Try websocket, and fall back to long-polling (then upgrade) if it fails.
    transports: ['websocket', 'polling'],
    tryAllTransports: true,
    reconnectionDelay: 1000,
    reconnectionDelayMax: 5000,
  });
}

/** emit with an ack, as a promise (resolves { ok, ... } or { ok: false } on timeout). */
export function request(socket, event, payload, timeoutMs = 8000) {
  return new Promise((resolve) => {
    socket.timeout(timeoutMs).emit(event, payload, (err, res) => resolve(err ? { ok: false, message: 'timeout' } : res));
  });
}
