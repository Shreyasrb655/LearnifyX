// The login this browser holds. All tabs share it (localStorage), so it can change under a page at any moment: another student signs in in a
// second tab. Whoever looks at the login and then sends something reads it once and sends with exactly that one.

export const currentToken = () => { try { return localStorage.getItem('token'); } catch { return null; } };

/** The user id in a login, or null. */
export function userOf(token) {
  try { return JSON.parse(atob(token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))).id ?? null; } catch { return null; }
}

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

/** Request settings that send exactly this login (none: without a login). api.js leaves them as they are. */
export const withToken = (token) => ({ headers: { Authorization: token ? `Bearer ${token}` : false } });

/** The login a request went out with, or null. */
export const sentWith = (config) => /^Bearer (.+)$/.exec(config?.headers?.Authorization || '')?.[1] ?? null;
