// Sign-up, sign-in, sessions, password reset, device lock, rate limits.
import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import jwt from './jwt.mjs';
import { api, fails, ok, shape } from '../lib/client.mjs';
import { PASSWORD, admin, closeDb, db, signIn, student, studentForm, unique } from '../lib/users.mjs';
import { TEST_ADMIN_CODE, dbTarget } from '../lib/env.mjs';
import { freePort, services, startApi, stop } from '../lib/services.mjs';
import { mailsTo } from '../lib/smtp.mjs';

let a;
const login = (email, password, extra = {}) => api('POST', '/auth/login', { body: { email, password, ...extra } });
const DEVICE = () => `test-device-${unique()}-0000000000`;
const me = async (token) => (await api('GET', '/auth/me', { token })).status;
before(async () => { a = await admin(); });
after(closeDb);

// ---------- sign-up ----------
test('sign-up: a student account, signed in, with no secrets in the answer', async () => {
  const form = studentForm({ first_name: ' Anu ', semester: 2, cycle: 'physics' });
  const r = await api('POST', '/auth/register', { body: form });
  assert.equal(r.status, 201);
  shape(r.json.data, { user: 'object', token: 'string', device_id: 'string' });
  assert.equal(r.json.data.user.role, 'STUDENT'); assert.equal(r.json.data.user.name, 'Anu Student'); assert.equal(r.json.data.user.cycle, 'physics');
  assert.doesNotMatch(r.text, /password/i);
  assert.equal(await me(r.json.data.token), 200);
});

test('sign-up: every field is checked', async () => {
  const bad = {
    'no first name': { first_name: '' }, 'no last name': { last_name: '  ' }, 'long name': { first_name: 'x'.repeat(101) }, 'bad email': { email: 'a@b' }, 'no email': { email: undefined },
    'age 0': { age: 0 }, 'age text': { age: 'x' }, 'no branch': { branch: undefined }, 'unknown branch': { branch: 'ABC' }, 'no usn': { usn: '' }, 'long usn': { usn: 'X'.repeat(21) },
    'semester 0': { semester: 0 }, 'semester 9': { semester: 9 }, 'semester 1 without cycle': { semester: 1 }, 'cycle in semester 4': { cycle: 'physics' },
    'short password': { password: 'Ab1@' }, 'no capital': { password: 'test@12345' }, 'no number': { password: 'Test@test' }, 'no symbol': { password: 'Test12345' }, 'password as object': { password: { a: 1 } },
    'passwords differ': { confirmPassword: 'Other@12345' }, 'made-up role': { role: 'TEACHER' },
  };
  for (const [what, over] of Object.entries(bad)) {
    const e = await fails('POST', '/auth/register', { body: studentForm(over) }, 400);
    assert.ok(e.errors?.length, `${what}: no field errors`);
  }
});

test('sign-up: an email or USN works once, capitals make no difference', async () => {
  const form = studentForm();
  assert.equal((await api('POST', '/auth/register', { body: form })).status, 201);
  await fails('POST', '/auth/register', { body: { ...studentForm(), email: form.email.toUpperCase() } }, 409, /already exists/);
  await fails('POST', '/auth/register', { body: { ...studentForm(), usn: form.usn } }, 409, /USN/);
  const twin = studentForm();
  const both = await Promise.all([1, 2].map(() => api('POST', '/auth/register', { body: twin })));
  assert.deepEqual(both.map((r) => r.status).sort(), [201, 409], 'a double click made two accounts or an error page');
});

test('a whole class signs up at the same moment and the server keeps answering', async () => {
  const rs = await Promise.all(Array.from({ length: 25 }, () => Promise.race([
    api('POST', '/auth/register', { body: studentForm() }).then((r) => r.status),
    new Promise((r) => setTimeout(() => r('no answer'), 30000).unref()),
  ])));
  assert.deepEqual([...new Set(rs)], [201]);
  assert.equal((await api('GET', '/health')).status, 200);
});

test('teacher sign-up needs the access code', async () => {
  const form = { role: 'ADMIN', first_name: 'T', last_name: 'T', email: `${unique('t')}@test.local`, password: PASSWORD };
  await fails('POST', '/auth/register', { body: form }, 403, /code is required/);
  await fails('POST', '/auth/register', { body: { ...form, admin_access_code: 'guess' } }, 403, /Invalid/);
  await fails('POST', '/auth/register', { body: { ...form, admin_access_code: { $ne: 1 } } }, 403);
  const r = await api('POST', '/auth/register', { body: { ...form, admin_access_code: TEST_ADMIN_CODE } });
  assert.equal(r.json.data.user.role, 'ADMIN');
});

// ---------- sign-in ----------
test('sign-in: the same answer for a wrong password and an unknown email', async () => {
  const s = await student();
  const x = await fails('POST', '/auth/login', { body: { email: s.email, password: 'Wrong@12345' } }, 401);
  const y = await fails('POST', '/auth/login', { body: { email: 'nobody@test.local', password: 'Wrong@12345' } }, 401);
  assert.equal(x.message, 'Invalid email or password'); assert.equal(y.message, x.message);
  for (const body of [{}, { email: s.email }, { email: s.email, password: '' }, { email: 'x', password: 'y' }, { email: s.email, password: { a: 1 } }, { email: s.email, password: ['a'] }, { email: s.email, password: 12345678 }]) await fails('POST', '/auth/login', { body }, 400);
});

test('sign-out ends only this session; an expired or changed token is refused with its own message', async () => {
  const x = await admin();
  const second = (await login(x.email, PASSWORD)).json.data.token;
  await ok('POST', '/auth/logout', { token: x.token });
  await fails('GET', '/auth/me', { token: x.token }, 401, /signed out/);
  assert.equal(await me(second), 200);
  await fails('GET', '/auth/me', { token: jwt.sign(jwt.read(second), jwt.SECRET, -5) }, 401, /expired/i);
  await fails('GET', '/auth/me', { token: `${second.slice(0, -3)}abc` }, 401, /Invalid token/);
  await fails('GET', '/auth/me', {}, 401, /No token/);
});

test('raising token_version signs every device out', async () => {
  const s = await student();
  await db().execute('UPDATE users SET token_version = token_version + 1 WHERE id = ?', [s.id]);
  await fails('GET', '/auth/me', { token: s.token }, 401, /signed out/);
});

test('sessions: listed, one ended by id, all others ended, never someone else’s', async () => {
  const x = await admin(); const y = await admin();
  const t2 = (await login(x.email, PASSWORD)).json.data.token; const t3 = (await login(x.email, PASSWORD)).json.data.token;
  const list = await ok('GET', '/auth/sessions', { token: x.token });
  assert.equal(list.length, 3); assert.equal(list.filter((q) => q.current).length, 1);
  shape(list[0], { id: 'string', device_label: 'string', current: 'boolean' });
  const theirs = (await ok('GET', '/auth/sessions', { token: t2 })).find((q) => q.current).id;
  await fails('DELETE', `/auth/sessions/${theirs}`, { token: y.token }, 404);
  await ok('DELETE', `/auth/sessions/${theirs}`, { token: x.token });
  assert.equal(await me(t2), 401);
  const fresh = await ok('POST', '/auth/sessions/logout-others', { token: x.token });
  assert.equal(await me(t3), 401); assert.equal(await me(x.token), 401, 'the old token is replaced'); assert.equal(await me(fresh.token), 200);
});

// ---------- password reset ----------
test('password reset: mail with a link, works once, ends every session', async () => {
  const s = await student();
  const same = await ok('POST', '/auth/forgot-password', { body: { email: 'nobody@test.local' } });
  assert.deepEqual(await ok('POST', '/auth/forgot-password', { body: { email: s.email } }), same, 'the answer tells whether the account exists');
  assert.equal(mailsTo('nobody@test.local').length, 0);
  const tokenIn = (m) => /reset-password\?token=([a-f0-9]{64})/.exec(m.raw)[1];
  const first = tokenIn(mailsTo(s.email).at(-1));
  await ok('POST', '/auth/forgot-password', { body: { email: s.email.toUpperCase() } });
  const token = tokenIn(mailsTo(s.email).at(-1));
  assert.notEqual(first, token);
  await fails('POST', '/auth/verify-reset-token', { body: { token: first } }, 400, /invalid or has expired/); // replaced by the second
  await ok('POST', '/auth/verify-reset-token', { body: { token } });
  const [[row]] = await db().execute('SELECT * FROM password_resets WHERE email = ?', [s.email]);
  assert.ok(!Object.values(row).includes(token), 'the plain token is stored');
  for (const newPassword of ['short', 'nocapital1@', '', { a: 1 }]) await fails('POST', '/auth/reset-password', { body: { token, newPassword } }, 400);
  await ok('POST', '/auth/reset-password', { body: { token, newPassword: 'Newer@12345' } });
  assert.equal(await me(s.token), 401, 'the old session survived a password reset');
  assert.equal((await signIn(s)).status, 401);
  assert.equal((await signIn(s, { password: 'Newer@12345' })).status, 200);
  await fails('POST', '/auth/reset-password', { body: { token, newPassword: 'Again@12345' } }, 400);
  for (const t of ['x', '0'.repeat(64), '', { a: 1 }]) await fails('POST', '/auth/verify-reset-token', { body: { token: t } }, 400);
});

test('password reset: a link older than 30 minutes is dead', async () => {
  const s = await student();
  await ok('POST', '/auth/forgot-password', { body: { email: s.email } });
  const token = /token=([a-f0-9]{64})/.exec(mailsTo(s.email).at(-1).raw)[1];
  const [[{ mins }]] = await db().execute('SELECT TIMESTAMPDIFF(SECOND, NOW(), expires_at) / 60 AS mins FROM password_resets WHERE email = ?', [s.email]);
  assert.ok(mins > 28 && mins <= 30.1, `link lives ${mins} min`);
  await db().execute('UPDATE password_resets SET expires_at = NOW() - INTERVAL 1 SECOND WHERE email = ?', [s.email]);
  await fails('POST', '/auth/reset-password', { body: { token, newPassword: 'Newer@12345' } }, 400, /invalid or has expired/);
});

// ---------- one device per student ----------
const cookieOf = (r) => r.headers.getSetCookie().find((c) => c.startsWith('lx_device='))?.split(';')[0];

test('device lock: the first device is kept, a second is refused and the teacher is told', async () => {
  const s = await student();
  assert.equal((await signIn(s)).status, 200);
  const r = await login(s.email, PASSWORD, { device_id: DEVICE(), device: 'Other phone' });
  assert.equal(r.status, 403); assert.match(r.json.message, /registered to another device\. Ask your teacher to reset it/);
  assert.ok(!r.json.data?.token);
  await fails('POST', '/auth/login', { body: { email: s.email, password: 'Wrong@12345', device_id: DEVICE() } }, 401, /Invalid email or password/); // the lock tells nothing without the password
  const bell = await ok('GET', '/notifications', { token: a.token });
  assert.ok(bell.items.some((n) => n.type === 'device_refused' && JSON.stringify(n).includes(s.name.split(' ')[0])), 'no bell for the teacher');
  const row = (await ok('GET', '/admin/students?limit=500', { token: a.token })).students.find((u) => u.id === s.id);
  assert.equal(row.refused_logins, 1);
  assert.ok((await ok('GET', '/admin/device-lock', { token: a.token })).recent.some((e) => e.user_id === s.id || e.student?.id === s.id || e.name === s.name));
});

test('device lock: cleared storage or a cleared cookie alone still gets in, both cleared do not', async () => {
  const form = studentForm();
  const reg = await api('POST', '/auth/register', { body: form });
  const cookie = cookieOf(reg); const id = reg.json.data.device_id;
  assert.ok(cookie, 'no device cookie at sign-up');
  assert.match(reg.headers.getSetCookie().join(), /HttpOnly/i);
  const go = (body, c) => api('POST', '/auth/login', { body: { email: form.email, password: PASSWORD, ...body }, cookie: c });
  assert.equal((await go({}, cookie)).status, 200, 'localStorage cleared');
  assert.equal((await go({ device_id: id })).status, 200, 'cookie cleared');
  assert.equal((await go({})).status, 403, 'both cleared');
});

test('device lock: signing in again signs the older session out (one at a time)', async () => {
  const s = await student();
  const t = (await signIn(s)).json.data.token;
  assert.equal(await me(s.token), 401); assert.equal(await me(t), 200);
});

test('device lock: the teacher’s reset frees the student and ends the old session', async () => {
  const s = await student();
  await ok('POST', `/admin/students/${s.id}/reset-device`, { token: a.token });
  assert.equal(await me(s.token), 401);
  const next = DEVICE();
  assert.equal((await login(s.email, PASSWORD, { device_id: next })).status, 200);
  assert.equal((await signIn(s)).status, 403, 'the old device is the second one now');
});

test('device lock: off lets any device in, on again locks again; teachers are never locked', async () => {
  const s = await student();
  try {
    await ok('PUT', '/admin/device-lock', { token: a.token, body: { enabled: false } });
    assert.equal((await login(s.email, PASSWORD, { device_id: DEVICE() })).status, 200);
    assert.equal((await login(s.email, PASSWORD, { device_id: DEVICE() })).status, 200);
  } finally { await ok('PUT', '/admin/device-lock', { token: a.token, body: { enabled: true } }); }
  assert.equal((await login(s.email, PASSWORD, { device_id: DEVICE() })).status, 403);
  for (let i = 0; i < 3; i++) assert.equal((await login(a.email, PASSWORD, { device_id: DEVICE() })).status, 200);
  assert.equal(await me(a.token), 200, 'a teacher’s other device was signed out');
});

test('the id a browser without one offers counts last: it registers a new student, never lets a registered one in, and a cookie goes before it', async () => {
  const free = async (u) => { await db().execute('UPDATE users SET device_hash = NULL, device_label = NULL, device_registered_at = NULL WHERE id = ?', [u.id]); };
  const go = (u, body, headers) => api('POST', '/auth/login', { body: { email: u.email, password: PASSWORD, ...body }, headers }); const [a, b, c] = [await student(), await student(), await student()]; const offer = DEVICE();
  assert.equal((await go(a, { device_offer: offer })).status, 403, 'registered to another device');
  await free(a); await free(b); for (const u of [a, b]) { const r = await go(u, { device_offer: offer }); assert.deepEqual([r.status, r.json.data.device_id], [200, offer], 'two students, one browser, one id'); }
  const cookie = `lx_device=${c.device_id}`; const kept = await go(c, { device_offer: offer }, { Cookie: cookie }); assert.deepEqual([kept.status, kept.json.data.device_id], [200, c.device_id]);
  await free(b); assert.equal((await go(b, { device_offer: offer }, { Cookie: cookie })).json.data.device_id, c.device_id, 'the cookie of this browser is older than its offer');
  await free(a); const odd = await go(a, { device_offer: 'x' }); assert.equal(odd.status, 200); assert.notEqual(odd.json.data.device_id, 'x');
});

test('device ids that are not ids are ignored, not stored', async () => {
  const s = await student();
  for (const device_id of ['x', '<script>alert(1)</script>xxxxxxxx', 'a'.repeat(500), { a: 1 }, 5]) {
    const r = await login(s.email, PASSWORD, { device_id });
    assert.equal(r.status, 403, JSON.stringify(device_id));
  }
});

// ---------- rate limits (their own server: off by default outside production) ----------
test('rate limits: 20 wrong passwords, then 429; right passwords are not counted; reset mails are limited', async () => {
  const sv = services();
  const { url, child } = await startApi({ db: dbTarget(), port: await freePort(), mlUrl: sv.ml, webUrl: sv.web, smtpPort: sv.smtpPort, env: { AUTH_RATE_LIMIT: 'on' }, name: 'api-ratelimit' });
  try {
    const x = await admin();
    const go = (password) => api('POST', '/auth/login', { body: { email: x.email, password }, base: url });
    for (let i = 0; i < 5; i++) assert.equal((await go(PASSWORD)).status, 200);
    for (let i = 0; i < 20; i++) assert.equal((await go('Wrong@12345')).status, 401, `try ${i + 1}`);
    const r = await go('Wrong@12345');
    assert.equal(r.status, 429); assert.equal(r.json.success, false); assert.match(r.json.message, /too many/i);
    let last; for (let i = 0; i < 12; i++) last = await api('POST', '/auth/forgot-password', { body: { email: 'nobody@test.local' }, base: url });
    assert.equal(last.status, 429);
    let reg; for (let i = 0; i < 25; i++) { reg = await api('POST', '/auth/register', { body: {}, base: url }); if (reg.status === 429) break; }
    assert.equal(reg.status, 429);
  } finally { await stop(child); }
});

test('a token from before sessions (no sid) works until token_version moves, then it is refused', async () => {
  const s = await student();
  await db().execute('UPDATE users SET token_version = 0 WHERE id = ?', [s.id]); // an account from then: never bumped
  const old = jwt.sign({ id: s.id, role: 'STUDENT' }, jwt.SECRET);
  assert.equal((await api('GET', '/auth/me', { token: old })).status, 200);
  await db().execute('UPDATE users SET token_version = token_version + 1 WHERE id = ?', [s.id]);
  await fails('GET', '/auth/me', { token: old }, 401);
});

test('health: the cheap liveness check answers without the database', async () => {
  const r = await api('GET', '/health/live');
  assert.equal(r.status, 200);
});
