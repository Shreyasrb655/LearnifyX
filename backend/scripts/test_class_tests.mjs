// class-tests: teacher-hosted class tests end to end against a running backend (REST).
//   API_ORIGIN=http://localhost:5001 node scripts/test_class_tests.mjs
// Creates throwaway students (ct_<ts>_*@test.local) and one class test, moves the test's clock in
// the DB instead of waiting, and deletes its students and class test at the end (KEEP=1 keeps them).
// Signs in as the local admin (ADMIN_EMAIL / ADMIN_PASSWORD, defaults below).
import assert from 'node:assert/strict';
import dotenv from 'dotenv';
import pool from '../src/config/database.js';
import { gradeAnswer } from '../src/services/grading.js';
import { tick } from '../src/services/classTestService.js';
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
async function student(tag, { semester = 4, cleared = true } = {}) {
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

async function main() {
  console.log(`class tests against ${API}`);
  const adm = await call('POST', '/auth/login', { body: { email: ADMIN_EMAIL, password: ADMIN_PASSWORD } });
  assert.equal(adm.status, 200, 'admin login');
  const admin = adm.json.data.token;

  const A = await student('a');
  const B = await student('b');
  const O = await student('o', { semester: 3 }); // another semester: not in the audience
  const G = await student('g', { cleared: false }); // has not done the evaluation
  console.log(`  (test students ${made.join(', ')})`);

  const opts = (await call('GET', '/admin/class-tests/options', { token: admin })).json.data;
  const dbms = opts.subjects.find((s) => s.branch === 'ISE' && Number(s.semester) === 4 && s.visual > 0);
  const bank = (await call('GET', `/admin/class-tests/questions?subject_id=${dbms.id}`, { token: admin })).json.data;
  const ids = [...bank.questions.filter((q) => q.visual).slice(0, 3), ...bank.questions.filter((q) => !q.visual).slice(0, 4)].map((q) => q.id);

  // 1. Schedule (in an hour), then move the clock in the DB.
  const created = await call('POST', '/admin/class-tests', { token: admin, body: {
    title: `Script class test ${Date.now()}`, subject_id: dbms.id, question_ids: ids, duration_minutes: 10,
    starts_at: new Date(Date.now() + 3600e3).toISOString(), branch: 'ISE', semester: 4 } });
  assert.equal(created.status, 201, JSON.stringify(created.json));
  const ct = created.json.data;
  assert.equal(ct.state, 'scheduled');
  ok('admin schedules a class test (7 questions, 3 visual)');

  const mine = (await call('GET', '/class-tests/mine', { token: A.token })).json.data.tests;
  assert.ok(mine.some((t) => t.id === ct.id && t.state === 'scheduled'), 'A sees it');
  const other = (await call('GET', '/class-tests/mine', { token: O.token })).json.data.tests;
  assert.ok(!other.some((t) => t.id === ct.id), 'O does not');
  assert.equal((await call('POST', `/class-tests/${ct.id}/join`, { token: O.token })).status, 404);
  ok('only the audience (ISE sem 4) sees it; another semester gets 404');

  assert.equal((await call('POST', `/class-tests/${ct.id}/join`, { token: A.token })).status, 409);
  ok('joining before the start is refused (409)');
  const gated = await call('GET', '/class-tests/mine', { token: G.token });
  assert.equal(gated.status, 403);
  assert.equal(gated.json.code, 'EVALUATION_REQUIRED');
  ok('a student without the evaluation gets 403 EVALUATION_REQUIRED');

  // 2. Start it now (window: now - 1 min .. now + 9 min).
  await pool.execute('UPDATE class_tests SET starts_at = NOW() - INTERVAL 1 MINUTE WHERE id = ?', [ct.id]);
  const before = await snapshot(A.id);
  const j = await call('POST', `/class-tests/${ct.id}/join`, { token: A.token });
  assert.equal(j.status, 201, JSON.stringify(j.json));
  const at = j.json.data;
  assert.equal(at.kind, 'class_test');
  assert.equal(at.monitored, true);
  assert.deepEqual(at.questions.map((q) => q.question_id), ids);
  assert.ok(at.time_limit_seconds > 500 && at.time_limit_seconds <= 540, `limit ${at.time_limit_seconds}`);
  assert.ok(at.questions.every((q) => !('correct' in q)), 'no answer key');
  ok(`A joins: class_test attempt, teacher's order, monitored, timer to the window end (${at.time_limit_seconds}s)`);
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

  // 3. A answers 4 right, 1 wrong (by the grader), leaves 2 blank, submits.
  const [keys] = await pool.query('SELECT id, qtype, correct FROM assessment_questions WHERE id IN (?)', [ids]);
  const key = new Map(keys.map((k) => [k.id, k]));
  const right = (id) => { const k = key.get(id); const c = typeof k.correct === 'string' ? JSON.parse(k.correct) : k.correct; return c; };
  const answers = ids.slice(0, 4).map((id) => ({ question_id: id, response: right(id) }));
  answers.push({ question_id: ids[4], response: 'zzz-wrong' });
  for (const a of answers.slice(0, 4)) assert.equal(gradeAnswer(key.get(a.question_id).qtype, right(a.question_id), a.response).is_correct, true);
  const sub = await call('POST', `/assessments/${at.attempt_id}/submit`, { token: A.token, body: { answers } });
  assert.equal(sub.status, 200, JSON.stringify(sub.json));
  assert.equal(sub.json.data.kind, 'class_test');
  assert.equal(sub.json.data.correct_count, 4);
  assert.equal(sub.json.data.xp_awarded, undefined, 'no XP');
  ok(`A submits: graded by the unchanged grader (${sub.json.data.correct_count}/7, ${sub.json.data.overall_pct}%), no XP`);
  assert.equal(await snapshot(A.id), before);
  const m = (await call('GET', '/assessments/mastery', { token: A.token })).json.data;
  assert.ok(!m.attempts.some((x) => x.attempt_id === at.attempt_id));
  ok('topic_mastery unchanged; the class test is not in the mastery overview');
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
  await pool.execute('UPDATE class_tests SET starts_at = NOW() - INTERVAL 11 MINUTE WHERE id = ?', [ct.id]);
  await pool.execute('UPDATE assessment_attempts SET started_at = NOW() - INTERVAL 20 MINUTE WHERE id = ?', [jb.attempt_id]);
  await tick();
  const [[bRow]] = await pool.execute('SELECT status, ended_reason, correct_count FROM assessment_attempts WHERE id = ?', [jb.attempt_id]);
  assert.equal(bRow.status, 'completed');
  assert.equal(bRow.ended_reason, 'time_up');
  assert.equal(bRow.correct_count, 1);
  ok('B ran out of time with the tab closed: the server submitted B\'s live answers (time_up)');

  const res = (await call('GET', `/class-tests/${ct.id}/result`, { token: A.token })).json.data;
  assert.equal(res.ready, true);
  assert.equal(res.correct_count, 4);
  assert.equal(res.answered_count, 5);
  assert.ok(!JSON.stringify(res).includes('"correct":'), 'no answer key in the student result');
  ok(`A's result is ready after the window: ${res.overall_pct}%, 5 answered`);

  const table = (await call('GET', `/admin/class-tests/${ct.id}/results`, { token: admin })).json.data;
  const ra = table.rows.find((r) => r.student.id === A.id);
  const rb = table.rows.find((r) => r.student.id === B.id);
  assert.equal(ra.answered, 5); assert.equal(ra.outcome, 'Submitted'); assert.equal(ra.correct, 4);
  assert.equal(rb.outcome, 'Time up (auto-submitted)');
  assert.ok(table.rows.some((r) => r.student.id === G.id && r.status === 'not_joined'));
  assert.ok(!table.rows.some((r) => r.student.id === O.id));
  ok('admin results: score, answered, outcome per student; audience students who did not join listed');
  const csv = await fetch(`${API}/admin/class-tests/${ct.id}/results.csv`, { headers: { Authorization: `Bearer ${admin}` } });
  const text = await csv.text();
  assert.equal(csv.status, 200);
  assert.ok(text.includes(A.email) && text.split('\r\n')[0].includes('Focus lost'));
  ok('CSV export');

  assert.equal((await call('POST', `/admin/class-tests/${ct.id}/cancel`, { token: admin })).status, 409);
  assert.equal((await call('PUT', `/admin/class-tests/${ct.id}`, { token: admin, body: {} })).status, 409);
  ok('a finished class test cannot be edited or cancelled');

  console.log(`\n${passed} checks passed`);
  if (!process.env.KEEP) {
    await pool.execute('DELETE FROM class_tests WHERE id = ?', [ct.id]);
    await pool.query('DELETE FROM users WHERE id IN (?)', [made]);
    console.log(`  deleted test students ${made.join(', ')} and class test ${ct.id}`);
  }
}

main().catch((err) => { console.error(err); process.exitCode = 1; }).finally(() => pool.end());
