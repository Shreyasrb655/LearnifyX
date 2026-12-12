// Who may call what, checked on every route the app really has (the list comes from the Express routers).
import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import jwt from './jwt.mjs';
import { api, fails } from '../lib/client.mjs';
import { admin, closeDb, db, student } from '../lib/users.mjs';
import { routes } from '../inventory.mjs';

const PUBLIC = new Set(['GET /api/health', 'GET /api/health/live', 'GET /api/auth/subjects', 'POST /api/auth/register', 'POST /api/auth/login',
  'POST /api/auth/forgot-password', 'POST /api/auth/verify-reset-token', 'POST /api/auth/reset-password', 'GET /api/subjects/by-selection']);
// Signed in, any role.
const ANY_ROLE = /^\/api\/(auth\/|subjects|topics|resources(\/:id)?$|quizzes(\/:id)?$|assessments|rewards|steve|koji|notifications)/;
const ADMIN = /^\/api\/(admin\/|personalise\/admin|ml\/(?!(?:kt|reco)\/me(?:\/|$)))/;
// Learning routes closed until the evaluation is done.
const GATED = /^\/api\/(subjects(?!\/by-selection)|topics|resources|quizzes|performance|progress|recommendations|sessions|personalise\/topics|ml\/(kt|reco)\/me|students\/me|assessments\/(topic|mastery)|class-tests)/;

const all = (await routes()).map((r) => { const [m, p] = r.split(' '); return { m, p, url: p.replace('/api', '').replace(/:(\w+)/g, '999999999'), key: r }; });
let s; let fresh; let a;
before(async () => { s = await student(); fresh = await student({ cleared: false }); a = await admin(); });
after(closeDb);

test('every route is either public on purpose or answers 401 without a token', async () => {
  for (const r of all.filter((x) => !PUBLIC.has(x.key))) await fails(r.m, r.url, { body: r.m === 'GET' ? undefined : {} }, 401);
  for (const k of PUBLIC) assert.ok(all.some((r) => r.key === k), `${k} is listed as public but does not exist`);
});

test('a broken, expired, foreign or unsigned token is refused on every route', async () => {
  const bad = [jwt.sign({ id: s.id, role: 'STUDENT' }, 'another-secret-another-secret-another'), jwt.sign({ id: s.id, role: 'ADMIN' }, jwt.SECRET, -10), jwt.none({ id: a.id, role: 'ADMIN' }), 'abc.def.ghi'];
  for (const [i, r] of all.filter((x) => !PUBLIC.has(x.key)).entries()) await fails(r.m, r.url, { token: bad[i % bad.length], body: r.m === 'GET' ? undefined : {} }, 401);
});

test('a student gets 403 on every admin route', async () => {
  const list = all.filter((r) => ADMIN.test(r.p));
  assert.ok(list.length >= 60, `only ${list.length} admin routes found`);
  for (const r of list) await fails(r.m, r.url, { token: s.token, body: r.m === 'GET' ? undefined : {} }, 403);
});

test('an admin gets 403 on every student-only route', async () => {
  const list = all.filter((r) => !PUBLIC.has(r.key) && !ADMIN.test(r.p) && !ANY_ROLE.test(r.p));
  assert.ok(list.length >= 20, `only ${list.length} student routes found`);
  for (const r of list) await fails(r.m, r.url, { token: a.token, body: r.m === 'GET' ? undefined : {} }, 403);
});

test('before the evaluation every learning route answers 403 EVALUATION_REQUIRED, and nothing else does', async () => {
  const gated = all.filter((r) => GATED.test(r.p));
  assert.ok(gated.length >= 35, `only ${gated.length} gated routes found`);
  for (const r of gated) {
    const e = await fails(r.m, r.url, { token: fresh.token, body: r.m === 'GET' ? undefined : {} }, 403);
    assert.equal(e.code, 'EVALUATION_REQUIRED', r.key);
    assert.equal(e.reason, 'required', r.key);
  }
  for (const p of ['/auth/me', '/auth/sessions', '/students/profile', '/rewards', '/notifications', '/assessments/evaluation/status']) {
    assert.equal((await api('GET', p, { token: fresh.token })).status, 200, p);
  }
});

test('an admin is never gated and a cleared student is let through', async () => {
  for (const t of [a.token, s.token]) assert.equal((await api('GET', '/subjects/mine', { token: t })).status, 200);
});

test('a token signed with the right secret but claiming another role keeps the real role', async () => {
  const [[u]] = await db().execute('SELECT token_version FROM users WHERE id = ?', [s.id]);
  const forged = jwt.sign({ ...jwt.read(s.token), role: 'ADMIN', tv: u.token_version }, jwt.SECRET);
  await fails('GET', '/admin/students', { token: forged }, 403);
});

test('an unknown route answers 404 as JSON', async () => {
  await fails('GET', '/nothing-here', {}, 404, /not found/i);
  await fails('POST', '/admin/nothing', { token: a.token, body: {} }, 404);
});
