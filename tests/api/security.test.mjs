// Security basics that need the running API: injection, SQL task sandbox, CORS, headers, production mode, leaks.
import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { api, fails, ok } from '../lib/client.mjs';
import { admin, answersFor, closeDb, db, student } from '../lib/users.mjs';
import { dbTarget } from '../lib/env.mjs';
import { freePort, services, startApi, stop } from '../lib/services.mjs';
import { mailsTo } from '../lib/smtp.mjs';

let s; let a;
before(async () => { s = await student(); a = await admin(); });
after(closeDb);

test('SQL in search and filter parameters finds nothing and changes nothing', async () => {
  const probes = ["' OR '1'='1", "'; DROP TABLE users; --", '" OR ""="', "%' UNION SELECT password_hash FROM users -- ", '1) OR SLEEP(3)#', '\\', "x' AND (SELECT 1 FROM (SELECT SLEEP(3))x)='"];
  const total = (await ok('GET', '/admin/students?limit=500', { token: a.token })).pagination.total;
  const routes = [['/admin/students?page=', a], ['/admin/students?limit=', a], ['/admin/resources?topicId=', a], ['/admin/videos?topicId=', a], ['/topics?subjectId=', s],
    ['/resources?topicId=', s], ['/quizzes?topicId=', s], ['/students/me/videos?topicId=', s], ['/steve/brief?topic_id=', s], ['/subjects/by-selection?semester=3&branch=', s], ['/ml/kt/me/trajectory?days=', s], ['/performance/trends?limit=', s]];
  for (const [route, who] of routes) {
    for (const p of probes) {
      const r = await api('GET', route + encodeURIComponent(p), { token: who.token });
      assert.ok(r.status < 500, `${route}${p}: ${r.status} ${r.text.slice(0, 200)}`);
      assert.ok(r.ms < 2900, `${route}${p} slept`);
      assert.doesNotMatch(r.text, /\$2[aby]\$|password_hash|ER_PARSE|SQL syntax/, `${route}${p}`);
    }
  }
  assert.equal((await ok('GET', '/admin/students?limit=500', { token: a.token })).pagination.total, total);
  await fails('POST', '/auth/login', { body: { email: "' OR 1=1 -- @x.com", password: "' OR '1'='1" } }, [400, 401]);
});

test('the SQL task runs one harmless SELECT and nothing else', async () => {
  const [[q]] = await db().query("SELECT id, topic_id FROM assessment_questions WHERE qtype = 'task' AND is_evaluation = 0 AND presentation LIKE '%sql_query%' ORDER BY id LIMIT 1");
  const bad = ["ATTACH DATABASE 'x.db' AS x", "SELECT 1; ATTACH DATABASE '/etc/passwd' AS x", 'PRAGMA database_list', 'SELECT * FROM pragma_database_list', 'DROP TABLE student', 'WITH RECURSIVE c(x) AS (SELECT 1 UNION ALL SELECT x+1 FROM c) SELECT x FROM c',
    'WITH c(x) AS (SELECT 1 UNION ALL SELECT x+1 FROM c) SELECT count(*) FROM c', 'SELECT length(hex(zeroblob(400000000)))', "SELECT load_extension('x')", "SELECT readfile('/etc/passwd')", "SELECT '" + 'x'.repeat(2000) + "'", 'SELECT 1 --', "SELECT * FROM learnifyx_test.users", 'SELECT * FROM users'];
  const u = await student();
  for (const sql of bad) {
    const at = await ok('POST', `/assessments/topic/${q.topic_id}/start`, { token: u.token });
    const t = performance.now();
    const good = await answersFor(at.questions.slice(1));
    const r = await ok('POST', `/assessments/${at.attempt_id}/submit`, { token: u.token, body: { answers: [{ question_id: at.questions[0].question_id, response: { task: 'sql_query', sql } }, ...good] } });
    assert.ok(performance.now() - t < 8000, `${sql.slice(0, 60)} held the server`);
    assert.equal(r.correct_count, at.total_questions - 1, `${sql.slice(0, 60)} was accepted`);
  }
  const { json } = await api('GET', '/health');
  assert.equal(json.status, 'ok');
});

test('HTML in names, answers and messages comes back as plain data, never as a page', async () => {
  const html = '<script>alert(1)</script>';
  const x = await student({ first_name: 'A<b>B' });
  const p = await api('GET', '/students/profile', { token: x.token });
  assert.match(p.headers.get('content-type'), /application\/json/);
  assert.equal(p.headers.get('x-content-type-options'), 'nosniff');
  assert.ok(!p.headers.get('x-powered-by'), 'the server names its framework');
  assert.ok(p.headers.get('content-security-policy'));
  // the only HTML the server writes itself is the reset mail
  await ok('POST', '/auth/forgot-password', { body: { email: x.email } });
  const part = mailsTo(x.email).at(-1).raw.split(/text\/html/i)[1] ?? '';
  assert.doesNotMatch(part, /A<b>B/, 'a name is put into the mail as HTML');
  const r = await api('GET', `/nothing/${encodeURIComponent(html)}`, {});
  assert.match(r.headers.get('content-type'), /json/);
});

test('no password hash, reset token or device id in anything a student or teacher can list', async () => {
  for (const [p, who] of [['/auth/me', s], ['/students/profile', s], ['/auth/sessions', s], ['/admin/students?limit=500', a], [`/admin/monitor/students/${s.id}`, a], ['/admin/monitor/cohort', a], ['/admin/device-lock', a], ['/admin/live-tests', a]]) {
    const r = await api('GET', p, { token: who.token });
    assert.equal(r.status, 200, p);
    assert.doesNotMatch(r.text, /password|\$2[aby]\$|token_hash|token_version|device_hash/i, p);
    assert.ok(!r.text.includes(s.device_id), `${p} shows a device id`);
  }
});

const preflight = async (base, origin) => (await fetch(`${base}/api/subjects`, { method: 'OPTIONS', headers: { Origin: origin, 'Access-Control-Request-Method': 'GET', 'Access-Control-Request-Headers': 'authorization' } })).headers.get('access-control-allow-origin');

test('only the app’s own address may call the API from a browser', async () => {
  const { api: base, web } = services();
  assert.equal(await preflight(base, web), web);
  for (const o of ['https://evil.example', `${web}.evil.example`, 'null', 'http://127.0.0.1.evil.example']) assert.equal(await preflight(base, o), null, o);
});

test('in production: strict CORS, no internals in errors, secure device cookie, weak settings refuse to start', async () => {
  const sv = services();
  const env = { NODE_ENV: 'production', CORS_ORIGIN: 'https://app.test.local', FRONTEND_URL: 'https://app.test.local', ML_SERVICE_TOKEN: 't'.repeat(40), AUTH_RATE_LIMIT: 'off', DB_PASSWORD: dbTarget().password || 'test-none' };
  const start = async (over) => startApi({ db: dbTarget(), port: await freePort(), mlUrl: sv.ml, webUrl: sv.web, smtpPort: sv.smtpPort, env: { ...env, ...over }, name: 'api-production' });
  for (const weak of [{ JWT_SECRET: 'short' }, { ML_SERVICE_TOKEN: '' }, { CORS_ORIGIN: '' }]) await assert.rejects(start(weak), /stopped while starting/);
  const { url, child } = await start({});
  try {
    assert.equal(await preflight(url, 'https://app.test.local'), 'https://app.test.local');
    assert.equal(await preflight(url, sv.web), null, 'local addresses are allowed in production');
    const r = await api('POST', '/auth/login', { base: url, body: { email: s.email, password: s.password, device_id: s.device_id }, headers: { Origin: 'https://app.test.local', 'X-Forwarded-Proto': 'https' } });
    assert.equal(r.status, 200, r.text);
    const cookie = r.headers.getSetCookie().find((c) => c.startsWith('lx_device='));
    assert.match(cookie, /Secure/i); assert.match(cookie, /HttpOnly/i); assert.match(cookie, /SameSite=None/i);
    s = { ...s, token: r.json.data.token };
    const e = await api('GET', '/health', { base: url });
    assert.doesNotMatch(e.text, /127\.0\.0\.1|localhost|password/i);
  } finally { await stop(child); }
});
