// class-tests: teacher-hosted class tests end to end against a running backend (REST).
//   API_ORIGIN=http://localhost:5001 node scripts/test_class_tests.mjs
// Creates throwaway students (ct_<ts>_*@test.local) and one class test, moves the test's clock in
// the DB instead of waiting, and deletes its students, class test and announcement at the end
// (KEEP=1 keeps them). The class test's audience is ISE semester 6, where no real student is, so
// the demo accounts (ISE semester 4) never get its notifications.
// Signs in as the local admin (ADMIN_EMAIL / ADMIN_PASSWORD, defaults below).
import assert from 'node:assert/strict';
import dotenv from 'dotenv';
import pool from '../src/config/database.js';
import { io } from 'socket.io-client';
import { tick } from '../src/services/classTestService.js';
import '../src/services/notificationService.js'; // wires the notification hooks into tick()
dotenv.config({ quiet: true });

const BASE = process.env.API_ORIGIN || 'http://localhost:5000';
const API = `${BASE}/api`;
const ADMIN_EMAIL = process.env.ADMIN_EMAIL || 'admin@learnifyx.com';
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || 'Admin@2026';

let passed = 0;
const ok = (name) => { passed++; console.log(`  ✓ ${name}`); };

async function call(method, path, { token, body } = {}) {
  const res = await fetch(API + path, {
    method,
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  let json = null;
  try { json = await res.json(); } catch { /* empty */ }
  return { status: res.status, json };
}

const made = [];
const SEM = 6;
async function student(tag, { semester = SEM, cleared = true } = {}) {
  const stamp = Date.now();
  const email = `ct_${stamp}_${tag}@test.local`;
  const r = await call('POST', '/auth/register', {
    body: { first_name: 'Class', last_name: `Tester ${tag.toUpperCase()}`, email, password: 'Test@12345', age: 20, usn: `CT${String(stamp).slice(-7)}${tag}`, branch: 'ISE', semester },
  });
  assert.equal(r.status, 201, JSON.stringify(r.json));
  made.push(r.json.data.user.id);
  if (cleared) await pool.execute("UPDATE users SET evaluation_cleared_at = NOW(), evaluation_cleared_by = 'script' WHERE id = ?", [r.json.data.user.id]);
  return { id: r.json.data.user.id, token: r.json.data.token, email };
}

const snapshot = async (userId) => {
  const [rows] = await pool.execute('SELECT topic_id, mastery_score, state, evaluation_score, best_topic_test_score, attempts_count FROM topic_mastery WHERE user_id = ? ORDER BY topic_id', [userId]);
  return JSON.stringify(rows);
};

let classTestId = null;
let sock = null;
async function main() {
  console.log(`class tests against ${API}`);
  const adm = await call('POST', '/auth/login', { body: { email: ADMIN_EMAIL, password: ADMIN_PASSWORD } });
  assert.equal(adm.status, 200, 'admin login');
  const admin = adm.json.data.token;

  const A = await student('a');
  const B = await student('b');
  const C = await student('c'); // in the audience, never joins
  const O = await student('o', { semester: 5 }); // another semester: not in the audience
  const G = await student('g', { semester: 4, cleared: false }); // has not done the evaluation
  console.log(`  (test students ${made.join(', ')})`);

  // Final pass A4: class tests are built from topics + a task count (interactive tasks only, verified bank).
  const opts = (await call('GET', '/admin/class-tests/options', { token: admin })).json.data;
  const dbms = opts.subjects.find((s) => s.topics.some((t) => t.name === 'SQL and Relational Algebra'));
  const TASKS = dbms.topics.reduce((n, t) => n + t.tasks, 0);
  assert.equal(TASKS, 6, 'SQL + Normalization: 3 verified tasks each');

  // 1. Schedule (in an hour), then move the clock in the DB.
  const created = await call('POST', '/admin/class-tests', { token: admin, body: {
    title: `Script class test ${Date.now()}`, subject_id: dbms.id, topic_ids: dbms.topics.map((t) => t.id), task_count: TASKS,
    starts_at: new Date(Date.now() + 3600e3).toISOString(), branch: 'ISE', semester: SEM } });
  assert.equal(created.status, 201, JSON.stringify(created.json));
  const ct = created.json.data;
  classTestId = ct.id;
  assert.equal(ct.state, 'scheduled');
  assert.equal(ct.duration_minutes, TASKS * 2);
  ok(`admin schedules a class test (${TASKS} tasks from 2 topics, ${ct.duration_minutes} min)`);

  const mine = (await call('GET', '/class-tests/mine', { token: A.token })).json.data.tests;
  assert.ok(mine.some((t) => t.id === ct.id && t.state === 'scheduled'), 'A sees it');
  const other = (await call('GET', '/class-tests/mine', { token: O.token })).json.data.tests;
  assert.ok(!other.some((t) => t.id === ct.id), 'O does not');
  assert.equal((await call('POST', `/class-tests/${ct.id}/join`, { token: O.token })).status, 404);
  ok('only the audience (ISE sem 6) sees it; another semester gets 404');
  const bell = async (u) => (await call('GET', '/notifications', { token: u.token })).json.data;
  let nA = await bell(A);
  assert.equal(nA.unread, 1);
  assert.equal(nA.items[0].type, 'class_test_scheduled');
  assert.equal(nA.items[0].link, `/class-tests/${ct.id}`);
  assert.equal((await bell(O)).items.length, 0);
  const [[demo]] = await pool.query("SELECT COUNT(*) n FROM notifications WHERE ref_key IS NULL AND title LIKE ? AND user_id NOT IN (?)", [`%${ct.title}%`, made]);
  assert.equal(Number(demo.n), 0);
  ok('"class test scheduled" notification for the audience only (bell unread 1)');

  assert.equal((await call('POST', `/class-tests/${ct.id}/join`, { token: A.token })).status, 409);
  ok('joining before the start is refused (409)');
  const gated = await call('GET', '/class-tests/mine', { token: G.token });
  assert.equal(gated.status, 403);
  assert.equal(gated.json.code, 'EVALUATION_REQUIRED');
  ok('a student without the evaluation gets 403 EVALUATION_REQUIRED');

  // 2. Start it now (window: now - 1 min .. now + 9 min). A's open socket gets "starting now" live.
  await pool.execute('UPDATE class_tests SET starts_at = NOW() - INTERVAL 1 MINUTE WHERE id = ?', [ct.id]);
  sock = io(BASE, { auth: { token: A.token }, transports: ['websocket'], reconnection: false, forceNew: true });
  await new Promise((resolve, reject) => { sock.on('connect', resolve); sock.on('connect_error', reject); });
  const pushed = new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error('no notification:new')), 25000);
    sock.on('notification:new', (n) => { if (n.type === 'class_test_starting') { clearTimeout(t); resolve(n); } });
  });
  // The server's own 10 s ticker sends it (this process has no Socket.IO server); then two more
  // ticks here must not send it again.
  const live1 = await pushed;
  await tick();
  await tick();
  assert.equal(live1.link, `/class-tests/${ct.id}`);
  nA = await bell(A);
  assert.equal(nA.items.filter((n) => n.type === 'class_test_starting').length, 1);
  assert.equal(nA.unread, 2);
  ok('"starting now" (with the Join link) arrives live over Socket.IO, once');
  const before = await snapshot(A.id);
  const j = await call('POST', `/class-tests/${ct.id}/join`, { token: A.token });
  assert.equal(j.status, 201, JSON.stringify(j.json));
  const at = j.json.data;
  assert.equal(at.kind, 'class_test');
  assert.equal(at.monitored, true);
  const ids = at.questions.map((q) => q.question_id);
  assert.equal(ids.length, TASKS);
  assert.ok(at.questions.every((q) => q.qtype === 'task' && q.presentation?.task), 'only interactive tasks');
  const window = (TASKS * 2 - 1) * 60;
  assert.ok(at.time_limit_seconds > window - 40 && at.time_limit_seconds <= window, `limit ${at.time_limit_seconds}`);
  assert.ok(at.questions.every((q) => !('correct' in q)), 'no answer key');
  ok(`A joins: class_test attempt, ${TASKS} tasks, monitored, timer to the window end (${at.time_limit_seconds}s)`);
  const again = await call('POST', `/class-tests/${ct.id}/join`, { token: A.token });
  assert.equal(again.status, 200);
  assert.equal(again.json.data.attempt_id, at.attempt_id);
  assert.equal(again.json.data.resumed, true);
  ok('joining again resumes the same attempt');
  const [[ev]] = await pool.execute("SELECT COUNT(*) n FROM test_events WHERE attempt_id = ? AND type = 'started'", [at.attempt_id]);
  assert.equal(Number(ev.n), 1);
  const live = (await call('GET', '/admin/live-tests', { token: admin })).json.data.cards.find((c) => c.attempt_id === at.attempt_id);
  assert.ok(live && live.class_test_id === ct.id && live.test.startsWith('Class test:'), JSON.stringify(live));
  ok('it is on the admin Live tests page with its class_test_id');

  // 3. A solves 3 tasks, gets 1 wrong, leaves 2 untouched, submits.
  const [keys] = await pool.query('SELECT id, correct, presentation FROM assessment_questions WHERE id IN (?)', [ids]);
  const J = (v) => (typeof v === 'string' ? JSON.parse(v) : v);
  const key = new Map(keys.map((k) => [k.id, { key: J(k.correct), kind: J(k.presentation).task, spec: J(k.presentation) }]));
  const right = (id) => {
    const { key: c, kind } = key.get(id);
    return { task: kind, ...({ agent_run: { actions: c.actions }, search_order: { expand: c.expand, path: c.path }, normalise: { tables: c.tables }, sql_query: { sql: c.sql } })[kind] };
  };
  const wrong = (id) => {
    const { kind, spec } = key.get(id);
    return kind === 'sql_query' ? { task: kind, sql: 'SELECT 1' } : { task: kind, tables: [spec.attrs] };
  };
  const answers = ids.slice(0, 3).map((id) => ({ question_id: id, response: right(id) }));
  answers.push({ question_id: ids[3], response: wrong(ids[3]) });
  const ktAnswers = async () => (await call('GET', '/ml/kt/me/state', { token: A.token })).json.data?.answers;
  const ktBefore = await ktAnswers();
  const sub = await call('POST', `/assessments/${at.attempt_id}/submit`, { token: A.token, body: { answers } });
  assert.equal(sub.status, 200, JSON.stringify(sub.json));
  assert.equal(sub.json.data.kind, 'class_test');
  assert.equal(sub.json.data.correct_count, 3);
  assert.equal(sub.json.data.answered_count, 4);
  assert.equal(sub.json.data.overall_pct, 50);
  assert.equal(sub.json.data.xp_awarded, undefined, 'no XP');
  ok(`A submits: graded by the task graders (${sub.json.data.correct_count}/${TASKS}, ${sub.json.data.overall_pct}%), no XP`);
  assert.equal(await snapshot(A.id), before);
  const m = (await call('GET', '/assessments/mastery', { token: A.token })).json.data;
  assert.ok(!m.attempts.some((x) => x.attempt_id === at.attempt_id));
  ok('topic_mastery unchanged; the class test is not in the mastery overview');
  const ktAfter = await ktAnswers();
  assert.ok(Number.isInteger(ktBefore) && ktAfter === ktBefore, `KT answers ${ktBefore} -> ${ktAfter}`);
  ok(`KT ignores the class test (${ktAfter} answers before and after; 4 were given)`);
  assert.equal((await call('POST', `/class-tests/${ct.id}/join`, { token: A.token })).status, 409);
  ok('one attempt: joining after submitting is refused (409)');
  const pending = (await call('GET', `/class-tests/${ct.id}/result`, { token: A.token })).json.data;
  assert.equal(pending.ready, false);
  ok('the result waits for the window to close');

  // 4. B joins and leaves; the window closes; the server submits B's live answers (time up).
  const jb = (await call('POST', `/class-tests/${ct.id}/join`, { token: B.token })).json.data;
  await pool.execute(
    'INSERT INTO test_live_answers (attempt_id, question_id, question_index, response, is_correct, partial_score) VALUES (?, ?, 0, ?, 1, 1)',
    [jb.attempt_id, ids[0], JSON.stringify(right(ids[0]))]);
  await pool.execute(`UPDATE class_tests SET starts_at = NOW() - INTERVAL ${TASKS * 2 + 1} MINUTE WHERE id = ?`, [ct.id]);
  await pool.execute('UPDATE assessment_attempts SET started_at = NOW() - INTERVAL 20 MINUTE WHERE id = ?', [jb.attempt_id]);
  await tick();
  const [[bRow]] = await pool.execute('SELECT status, ended_reason, correct_count FROM assessment_attempts WHERE id = ?', [jb.attempt_id]);
  assert.equal(bRow.status, 'completed');
  assert.equal(bRow.ended_reason, 'time_up');
  assert.equal(bRow.correct_count, 1);
  ok('B ran out of time with the tab closed: the server submitted B\'s live answers (time_up)');

  const res = (await call('GET', `/class-tests/${ct.id}/result`, { token: A.token })).json.data;
  assert.equal(res.ready, true);
  assert.equal(res.correct_count, 3);
  assert.equal(res.answered_count, 4);
  assert.ok(!JSON.stringify(res).includes('"correct":{'), 'no answer key in the student result');
  ok(`A's result is ready after the window: ${res.overall_pct}%, 4 answered`);

  const table = (await call('GET', `/admin/class-tests/${ct.id}/results`, { token: admin })).json.data;
  const ra = table.rows.find((r) => r.student.id === A.id);
  const rb = table.rows.find((r) => r.student.id === B.id);
  assert.equal(ra.answered, 4); assert.equal(ra.outcome, 'Submitted'); assert.equal(ra.correct, 3);
  assert.equal(rb.outcome, 'Time up (auto-submitted)');
  assert.ok(table.rows.some((r) => r.student.id === C.id && r.status === 'not_joined'));
  assert.ok(!table.rows.some((r) => r.student.id === O.id || r.student.id === G.id));
  ok('admin results: score, answered, outcome per student; audience students who did not join listed');
  const csv = await fetch(`${API}/admin/class-tests/${ct.id}/results.csv`, { headers: { Authorization: `Bearer ${admin}` } });
  const text = await csv.text();
  assert.equal(csv.status, 200);
  assert.ok(text.includes(A.email) && text.split('\r\n')[0].includes('Focus lost'));
  ok('CSV export');

  assert.equal((await call('POST', `/admin/class-tests/${ct.id}/cancel`, { token: admin })).status, 409);
  assert.equal((await call('PUT', `/admin/class-tests/${ct.id}`, { token: admin, body: {} })).status, 409);
  ok('a finished class test cannot be edited or cancelled');

  // Part 3: result ready (once), read / read all, announcements.
  await tick();
  nA = await bell(A);
  const ready = nA.items.filter((n) => n.type === 'result_ready');
  assert.equal(ready.length, 1);
  assert.equal((await bell(B)).items.filter((n) => n.type === 'result_ready').length, 1);
  assert.equal((await bell(C)).items.filter((n) => n.type === 'result_ready').length, 0);
  ok('"result ready" for the two who submitted, once; not for the one who did not join');
  const r1 = (await call('POST', `/notifications/${ready[0].id}/read`, { token: A.token })).json.data;
  assert.equal(r1.unread, nA.unread - 1);
  assert.equal((await call('POST', `/notifications/${ready[0].id}/read`, { token: B.token })).status, 404);
  const r2 = (await call('POST', '/notifications/read-all', { token: A.token })).json.data;
  assert.equal(r2.unread, 0);
  assert.ok(r2.items.every((n) => n.read));
  ok('mark one read (owner only), mark all read');
  assert.equal((await call('POST', '/admin/announcements', { token: A.token, body: { title: 'x', body: 'y' } })).status, 403);
  const an = await call('POST', '/admin/announcements', { token: admin, body: { title: 'Script announcement', body: 'Lab moved to Friday.', branch: 'ISE', semester: SEM } });
  assert.equal(an.status, 201, JSON.stringify(an.json));
  assert.equal(an.json.data.recipients, 3);
  assert.equal((await bell(A)).items[0].type, 'announcement');
  assert.equal((await bell(O)).items.length, 0);
  const sent = (await call('GET', '/admin/announcements', { token: admin })).json.data;
  assert.ok(sent.some((x) => x.id === an.json.data.id && x.recipients === 3));
  ok('announcement to ISE sem 6 reaches its 3 students only; admins only');
  sock.disconnect();

  console.log(`\n${passed} checks passed`);
}

async function cleanup() {
  sock?.disconnect();
  if (process.env.KEEP) return;
  if (classTestId) await pool.execute('DELETE FROM class_tests WHERE id = ?', [classTestId]);
  await pool.execute("DELETE FROM announcements WHERE title = 'Script announcement'");
  // decision 5: the user's saved knowledge state and device-lock log go too
  if (made.length) await (await import('../src/services/userCleanup.js')).deleteUserSideRows(pool, made);
  if (made.length) await pool.query("DELETE FROM users WHERE id IN (?) AND email LIKE 'ct\_%@test.local'", [made]);
  console.log(`  deleted test students ${made.join(', ')}${classTestId ? ` and class test ${classTestId}` : ''}`);
}

main().catch((err) => { console.error(err); process.exitCode = 1; }).finally(() => cleanup().finally(() => pool.end().then(() => process.exit())));
