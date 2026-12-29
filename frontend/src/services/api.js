import axios from 'axios';
import { API_BASE } from './apiBase';
import { ACCOUNT_CHANGED, currentToken, sentWith, someoneElse, tabAccount, withToken } from './session.js';
import { EVALUATION_PATH, isGatedStudentPath } from '../components/evaluation/evaluationGatePaths';

const api = axios.create({
  baseURL: API_BASE,
  timeout: 25000,
});

// logic-fixes 3.5: Render's free server sleeps and takes ~30-60 s to wake. A read that fails because
// the server is not answering (network error, timeout, 502/503/504) is retried with backoff, and the
// page shows "Waking the server..." meanwhile, instead of "Could not load ...". Writes are never retried.
const RETRY_DELAYS = [1500, 3000, 5000, 8000, 10000, 12000];
let waking = 0;
export const isWaking = () => waking > 0; // for a banner that mounts while a retry is already running
const setWaking = (delta) => {
  waking = Math.max(0, waking + delta);
  window.dispatchEvent(new CustomEvent('learnifyx:waking', { detail: waking > 0 }));
};
// A 502/503/504 that carries our own { success: false } body came from a running API (for example
// the ML service is down), so it is shown straight away and not treated as the server sleeping.
const notAnswering = (error) => !error.response
  || ([502, 503, 504].includes(error.response.status) && typeof error.response.data?.success !== 'boolean');
const SIGN_IN = /\/auth\/login$/;
const FOR_ANYBODY = /\/(auth\/(login|register|forgot-password|verify-reset-token|reset-password)|subjects\/by-selection)$/; // the pages before signing in
/** Not sent, and to the pages the same as a refusal of the server: they show the message, keep what they have and do not repeat it. */
const notThisAccount = (config) => new axios.AxiosError(ACCOUNT_CHANGED, 'ACCOUNT_CHANGED', config, null,
  { status: 403, statusText: '', headers: {}, config, data: { success: false, code: 'ACCOUNT_CHANGED', message: ACCOUNT_CHANGED } });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

api.interceptors.request.use(
  (config) => {
    // The header stays on the config: it tells later which login this request was asked with. One that the caller gave
    // (session.js, withToken) is never replaced, and neither is that of a read that is sent again.
    if (config.headers.get('Authorization') == null) {
      const login = currentToken(); // looked at once: this one is checked, and this one goes out
      if (someoneElse(tabAccount(), login) && !FOR_ANYBODY.test(config.url ?? '')) throw notThisAccount(config);
      config.headers.set(withToken(login).headers);
    }
    return config;
  },
  (error) => Promise.reject(error)
);

api.interceptors.response.use(
  (response) => response,
  async (error) => {
    const cfg = error.config;
    // final-pass B10: signing in is retried too (a sleeping Render server made the first sign-in of the
    // day fail at once with "Failed to sign in"). Safe to repeat: a second sign-in just replaces the first.
    const retryable = (cfg?.method ?? 'get').toLowerCase() === 'get' || SIGN_IN.test(cfg?.url ?? '');
    if (cfg && retryable && notAnswering(error) && !axios.isCancel(error)) {
      const first = cfg.__retry === undefined; // the outermost call owns the "waking" banner
      cfg.__retry = cfg.__retry ?? 0;
      if (cfg.__retry < RETRY_DELAYS.length) {
        if (first) setWaking(1);
        const delay = RETRY_DELAYS[cfg.__retry];
        cfg.__retry += 1;
        await sleep(delay);
        try {
          // Another login meanwhile (signed out, another student, a new session): the answer is for nobody any more. A sign-in brings
          // its own question (AuthContext): sent again, it is still the one that began when the button was pressed.
          if (!(cfg.wanted ?? (() => sentWith(cfg) === currentToken()))()) throw error;
          return await api.request(cfg);
        } finally {
          if (first) setWaking(-1);
        }
      }
    }
    // final-pass B8: a 401 from signing in ("Invalid email or password") is an answer for the form,
    // not an expired session: reloading /login here wiped the message before anyone could read it.
    const signingIn = /\/auth\/(login|register|forgot-password|verify-reset-token|reset-password)$/.test(cfg?.url ?? '');
    // A refusal counts for the login it was asked with: an old request never signs out, or moves, whoever is signed in now.
    const stillSignedIn = sentWith(cfg) === currentToken();
    if (error.response && error.response.status === 401 && !signingIn && stillSignedIn) {
      localStorage.removeItem('token');
      // On the sign-in and sign-up pages there is nothing to leave: it would empty the form, or cut off a sign-in that is on its way.
      if (!/^\/(login|register)$/.test(window.location.pathname)) window.location.href = '/login';
    }
    // eval-gate: the route guard normally redirects first; this catches a learning page that got
    // past it (e.g. a stale status). Profile and Settings may see this 403 and just carry on.
    if (error.response?.status === 403 && error.response.data?.code === 'EVALUATION_REQUIRED' && stillSignedIn
      && isGatedStudentPath(window.location.pathname)) {
      window.location.assign(EVALUATION_PATH);
    }
    return Promise.reject(error);
  }
);

export default api;
