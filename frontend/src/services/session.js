// The login this browser holds. All tabs share it (localStorage), so it can change under a page at any moment: another student signs in in a
// second tab. Whoever looks at the login and then sends something reads it once and sends with exactly that one.

export const currentToken = () => { try { return localStorage.getItem('token'); } catch { return null; } };

const claims = (token) => { try { return JSON.parse(atob(token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))) ?? {}; } catch { return {}; } };

/** The user id in a login, or null. */
export const userOf = (token) => claims(token).id ?? null;

/** Which sign-in a login belongs to. "Log out all other devices" gives the same sign-in a new token; signing in again is another one. */
const signInOf = (token) => { const { id, sid } = claims(token); return sid ? `${id}.${sid}` : token || null; };
export const sameSignIn = (a, b) => Boolean(a) && Boolean(b) && signInOf(a) === signInOf(b);

/** Is this the login of somebody else than the student a page was opened by? No login at all is nobody else's. */
export function someoneElse(student, token = currentToken()) {
  const now = userOf(token);
  return student != null && now != null && String(now) !== String(student);
}

/** The login of this student, if it is the one the browser holds now; else null. */
export function tokenOf(student) {
  const token = currentToken(); const now = userOf(token);
  return now != null && String(now) === String(student) ? token : null;
}

// ---- One account per tab ----
// A tab belongs to the account it shows, a student or a teacher. With somebody else signed in in this browser it asks and sends nothing for
// them: no test, no answer, no page of theirs in a tab of the first one (api.js, socket.js). The same student signed in again is the same account.
export const ACCOUNT_CHANGED = 'Your signed-in account has changed. Refresh this page to continue.';
let account = null; // the user id this tab shows
export const showsAccount = (id) => { account = id ?? null; };
export const tabAccount = () => account;

/** Request settings that send exactly this login (none: without a login). api.js leaves them as they are. */
export const withToken = (token) => ({ headers: { Authorization: token ? `Bearer ${token}` : false } });

/** The login a request went out with, or null. */
export const sentWith = (config) => /^Bearer (.+)$/.exec(config?.headers?.Authorization || '')?.[1] ?? null;

// ---- One order for the sign-ins and sign-outs of all tabs ----
// Each takes a number when the button is pressed, not when the server answers. An answer only counts if nothing with a higher number has
// counted before it: a late one never replaces the login of whoever came after it, and never undoes a Sign Out.
// Reading and writing localStorage is not one step between two tabs. So the tab whose change is the newest listens: if an older one was
// written over it in the same moment, it writes its own again. That needs no lock and no waiting, and is the same in every browser.
const COUNTS = 'learnifyx.signin'; // the change that counts: { n, id }, no login and no person in it
const NUMBER = 'learnifyx.signin.n'; // the highest number given out
let mine = null; // the change this tab made, while it is the one that counts: { op, token }

const read = (text) => { try { return JSON.parse(text); } catch { return null; } };
const counted = () => { try { return read(localStorage.getItem(COUNTS)); } catch { return null; } };
const after = (a, b) => a.n > b.n || (a.n === b.n && a.id > b.id);
/** The one place that changes who counts, and it only goes up: a change with a lower number than the one that counts is not written. */
function write(op, token) {
  const now = counted(); if (now && after(now, op)) return false;
  if (token) localStorage.setItem('token', token); else localStorage.removeItem('token');
  localStorage.setItem(COUNTS, JSON.stringify({ n: op.n, id: op.id })); // last: whoever hears of it finds the login that goes with it
  mine = { op, token };
  return true;
}
globalThis.addEventListener?.('storage', (e) => {
  const other = e.key === COUNTS && mine ? read(e.newValue) : null; // what the other tab wrote, not what is there by now
  if (!other || other.id === mine.op.id) return;
  if (after(mine.op, other)) write(mine.op, mine.token); else mine = null;
});

/** The button was pressed: the number of this sign-in or sign-out. The clock only helps; two tabs never share a number and an id. */
export function begin() {
  const now = counted(); const n = Math.max(Date.now(), (Number(localStorage.getItem(NUMBER)) || 0) + 1, (now?.n ?? 0) + 1);
  localStorage.setItem(NUMBER, String(n));
  return { n, id: Math.random().toString(36).slice(2, 12), seen: now?.id ?? null, from: signInOf(currentToken()) };
}
/** May this one still change the login? Also not if a page of the version before, which has no numbers, signed somebody in meanwhile. */
export function stillCounts(op) {
  const now = counted(); if (now && after(now, op)) return false;
  const login = signInOf(currentToken());
  return !login || login === op.from || (now?.id ?? null) !== op.seen;
}
/** The server signed somebody in. True: this browser is signed in with it now. False: something newer counts, and nothing was changed. */
export function takeLogin(op, token) {
  return Boolean(token) && stillCounts(op) && write(op, token);
}
/** Sign Out was pressed: it counts from now on, although the login stays until the server has ended the session. A sign-in begun before it comes too late. */
export function leaveLogin(op, token) {
  const now = currentToken();
  if (!now || sameSignIn(now, token)) write(op, now);
}
/**
 * Sign Out of the login `token`. Somebody else who signed in meanwhile stays signed in. If a newer Sign Out counts, it goes on counting, so that no
 * sign-in begun between the two gets in (P6-07); the login goes all the same: the tab of the newer one may be closed.
 */
export function endLogin(op, token) {
  const now = currentToken();
  if ((!now || sameSignIn(now, token)) && !write(op, null)) localStorage.removeItem('token');
}
/** A new token for the sign-in `from` ("Log out all other devices"): only if the browser still holds that very sign-in, and no newer token of it. */
export function renewLogin(from, token) {
  const now = currentToken(); const version = (t) => claims(t).tv ?? 0;
  if (!token || String(userOf(token)) !== String(userOf(from)) || !(now === from || (sameSignIn(now, token) && version(token) > version(now)))) return false;
  localStorage.setItem('token', token); if (mine) mine.token = token;
  return true;
}
