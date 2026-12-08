// Phase 13 C: live test monitoring end to end against a running backend (REST + Socket.IO).
//   node scripts/test_live_tests.mjs        (API defaults to http://localhost:5000)
// Creates two throwaway students (p13l_<ts>_a/b@test.local), prints their ids and leaves deleting
// them to the caller. Signs in as the local admin (ADMIN_EMAIL / ADMIN_PASSWORD, defaults below).
import assert from 'node:assert/strict';
import { io } from 'socket.io-client';
import dotenv from 'dotenv';
import pool from '../src/config/database.js';
import { gradeAnswer } from '../src/services/grading.js';
dotenv.config({ quiet: true });

const BASE = process.env.API_ORIGIN || 'http://localhost:5000';
const API = `${BASE}/api`;
const ADMIN_EMAIL = process.env.ADMIN_EMAIL || 'admin@learnifyx.com';
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || 'Admin@2026';

let passed = 0;
const ok = (name) => { passed++; console.log(`  ✓ ${name}`); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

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

async function student(tag) {
  const stamp = Date.now();
  const email = `p13l_${stamp}_${tag}@test.local`;
  const r = await call('POST', '/auth/register', {
    body: { first_name: 'Live', last_name: `Tester ${tag.toUpperCase()}`, email, password: 'Test@12345', age: 20, usn: `P13L${String(stamp).slice(-7)}${tag}`, branch: 'ISE', semester: 4 },
  });
  assert.equal(r.status, 201, JSON.stringify(r.json));
  console.log(`  (test student id ${r.json.data.user.id}, ${email})`);
  // eval-gate: these students start topic tests without an evaluation, so let them through.
  await pool.execute("UPDATE users SET evaluation_cleared_at = NOW(), evaluation_cleared_by = 'script' WHERE id = ?", [r.json.data.user.id]);
  return { id: r.json.data.user.id, token: r.json.data.token, email };
}

function connect(token) {
  const s = io(BASE, { auth: { token }, transports: ['websocket'], reconnection: false, forceNew: true });
  s.received = [];
  s.onAny((event, payload) => s.received.push({ event, payload }));
  return new Promise((resolve, reject) => {
    s.on('connect', () => resolve(s));
    s.on('connect_error', (e) => reject(e));
  });
}
const ask = (s, event, payload) => new Promise((resolve) => s.timeout(8000).emit(event, payload, (err, res) => resolve(err ? { ok: false, message: 'timeout' } : res)));

/** Waits for the next live:card for this attempt that satisfies pred. */
function nextCard(admin, attemptId, pred = () => true, ms = 8000) {
  return new Promise((resolve, reject) => {
    const t = setTimeout(() => { admin.off('live:card', on); reject(new Error(`no matching card for ${attemptId}`)); }, ms);
    const on = ({ card, cause }) => {
      if (card.attempt_id !== attemptId || !pred(card, cause)) return;
      clearTimeout(t); admin.off('live:card', on); resolve({ card, cause });
    };
    admin.on('live:card', on);
  });
}
function nextStudentEvent(s, event, ms = 8000) {
  return new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error(`no ${event}`)), ms);
    s.once(event, (p) => { clearTimeout(t); resolve(p); });
  });
}

const keyRows = async (ids) => {
  const [rows] = await pool.query('SELECT id, qtype, correct FROM assessment_questions WHERE id IN (?)', [ids]);
  return new Map(rows.map((r) => [r.id, { qtype: r.qtype, correct: typeof r.correct === 'string' ? JSON.parse(r.correct) : r.correct }]));
};
function responseFor(q, key, right) {
  const c = key.correct;
  const keys = (q.options ?? []).map((o) => o.key);
  switch (key.qtype) {
    case 'mcq': return right ? c : keys.find((k) => k !== c);
    case 'multi': { if (right) return [...c]; const off = keys.filter((k) => !c.includes(k)); return off.length ? off : [keys[0]]; }
    case 'ordering': return right ? c : [...c].reverse();
    case 'numeric': return right ? c.value : c.value + 3;
    case 'fill_blank': return right ? c[0] : 'zebra';
    default: return right ? c : 'zebra';
  }
}

try {
  // ── auth ──
  const admin = await call('POST', '/auth/login', { body: { email: ADMIN_EMAIL, password: ADMIN_PASSWORD } });
  assert.equal(admin.status, 200, 'admin login');
  const adminToken = admin.json.data.token;
  await assert.rejects(connect('not-a-jwt'), /unauthorized/);
  await assert.rejects(connect(''), /unauthorized/);
  ok('socket without a valid JWT is refused');

  const A = await student('a');
  const B = await student('b');
  const sockA = await connect(A.token);
  assert.equal((await ask(sockA, 'monitor:join')).ok, false);
  ok('a student cannot join the monitoring room');

  const sockAdmin = await connect(adminToken);
  const joined = await ask(sockAdmin, 'monitor:join');
  assert.equal(joined.ok, true);
  assert.ok(Array.isArray(joined.cards));
  ok('an admin joins the monitoring room and gets the current cards');

  // ── evaluation: started ──
  const evStart = await call('POST', '/assessments/evaluation/start', { token: A.token });
  assert.ok([200, 201].includes(evStart.status), JSON.stringify(evStart.json));
  const ev = evStart.json.data;
  assert.equal(ev.monitored, true);
  assert.equal(ev.time_limit_seconds, 30 * 60);
  const [[startedRow]] = await pool.execute("SELECT COUNT(*) n FROM test_events WHERE attempt_id = ? AND type = 'started'", [ev.attempt_id]);
  assert.equal(startedRow.n, 1);
  ok('starting the evaluation is timed (30 min) and logs "started"');

  let c = nextCard(sockAdmin, ev.attempt_id, (k) => k.connected);
  assert.equal((await ask(sockA, 'test:join', { attemptId: ev.attempt_id })).ok, true);
  let { card } = await c;
  assert.equal(card.status, 'in_progress');
  assert.equal(card.test, 'Evaluation test');
  assert.equal(card.question.of, ev.questions.length);
  assert.ok(card.subjects.length >= 1);
  ok('student joins: the admin card shows them online, question 1 of n');

  // ── answered + running score ──
  const keys = await keyRows(ev.questions.map((q) => q.question_id));
  const q0 = ev.questions[0]; const q1 = ev.questions[1];
  c = nextCard(sockAdmin, ev.attempt_id, (k, cause) => cause?.type === 'answered' && k.answered === 1);
  sockA.emit('test:answer', { attemptId: ev.attempt_id, questionId: q0.question_id, index: 0, response: responseFor(q0, keys.get(q0.question_id), true) });
  ({ card } = await c);
  assert.deepEqual([card.answered, card.live_score.correct], [1, 1]);
  c = nextCard(sockAdmin, ev.attempt_id, (k, cause) => cause?.type === 'answered' && k.answered === 2);
  sockA.emit('test:answer', { attemptId: ev.attempt_id, questionId: q1.question_id, index: 1, response: responseFor(q1, keys.get(q1.question_id), false) });
  ({ card } = await c);
  assert.deepEqual([card.answered, card.live_score.correct, card.question.index], [2, 1, 1]);
  ok('answers update question x, answered count and the running score (1 right of 2)');
  assert.ok(!sockA.received.some((r) => r.event === 'live:card'));
  ok('the student never receives the live card or score');

  // ── focus ──
  c = nextCard(sockAdmin, ev.attempt_id, (k) => k.alerts.includes('focus_lost'));
  sockA.emit('test:focus', { attemptId: ev.attempt_id, state: 'lost', via: 'visibility' });
  let got = await c;
  assert.equal(got.cause.type, 'focus_lost');
  assert.equal(got.card.focus_lost_count, 1);
  c = nextCard(sockAdmin, ev.attempt_id, (k, cause) => cause?.type === 'focus_regained');
  sockA.emit('test:focus', { attemptId: ev.attempt_id, state: 'regained', via: 'visibility' });
  got = await c;
  assert.ok(!got.card.alerts.includes('focus_lost'));
  ok('focus lost raises an alert (count 1); focus regained clears it');

  // ── idle ──
  c = nextCard(sockAdmin, ev.attempt_id, (k) => k.alerts.includes('idle'));
  sockA.emit('test:idle', { attemptId: ev.attempt_id, state: 'idle', seconds: 121 });
  await c;
  c = nextCard(sockAdmin, ev.attempt_id, (k, cause) => cause?.type === 'active');
  sockA.emit('test:idle', { attemptId: ev.attempt_id, state: 'active' });
  got = await c;
  assert.ok(!got.card.alerts.includes('idle'));
  ok('idle 2 min raises an alert; activity clears it');

  // ── add time (logged) ──
  const timeP = nextStudentEvent(sockA, 'test:time');
  const added = await call('POST', `/admin/live-tests/${ev.attempt_id}/add-time`, { token: adminToken, body: { minutes: 5 } });
  assert.equal(added.status, 200, JSON.stringify(added.json));
  assert.equal(added.json.data.time_limit_seconds, 35 * 60);
  const t = await timeP;
  assert.deepEqual([t.time_limit_seconds, t.added_minutes], [35 * 60, 5]);
  const [[tEv]] = await pool.execute("SELECT actor_id, payload FROM test_events WHERE attempt_id = ? AND type = 'time_added'", [ev.attempt_id]);
  assert.equal(tEv.actor_id, admin.json.data.user.id);
  assert.equal(JSON.parse(tEv.payload).minutes, 5);
  assert.equal((await call('POST', `/admin/live-tests/${ev.attempt_id}/add-time`, { token: A.token, body: { minutes: 5 } })).status, 403);
  ok('admin adds 5 min: student told the new limit, logged with the admin as actor; students cannot');

  // ── a student cannot report on someone else's test ──
  const sockB = await connect(B.token);
  assert.equal((await ask(sockB, 'test:join', { attemptId: ev.attempt_id })).ok, false);
  assert.equal((await ask(sockB, 'test:focus', { attemptId: ev.attempt_id, state: 'lost' })).ok, false);
  ok("a student cannot join or report on another student's test");

  // ── disconnect + reconnect ──
  c = nextCard(sockAdmin, ev.attempt_id, (k) => k.alerts.includes('disconnected'));
  sockA.disconnect();
  await c;
  const sockA2 = await connect(A.token);
  c = nextCard(sockAdmin, ev.attempt_id, (k, cause) => cause?.type === 'reconnected' && k.connected);
  await ask(sockA2, 'test:join', { attemptId: ev.attempt_id });
  await c;
  ok('disconnect shows the student offline; rejoining logs "reconnected"');

  // ── reload restores the view ──
  const list = await call('GET', '/admin/live-tests', { token: adminToken });
  assert.equal(list.status, 200);
  const restored = list.json.data.cards.find((k) => k.attempt_id === ev.attempt_id);
  assert.ok(restored, 'card restored');
  assert.deepEqual([restored.answered, restored.live_score.correct, restored.focus_lost_count, restored.extra_seconds, restored.connected], [2, 1, 1, 300, true]);
  assert.ok(restored.events.length >= 5);
  assert.equal((await call('GET', '/admin/live-tests', { token: A.token })).status, 403);
  ok('GET /admin/live-tests rebuilds the same card from stored events (admins only)');

  // ── end test (logged), graded by the normal grader ──
  const endedP = nextStudentEvent(sockA2, 'test:ended');
  const ended = await call('POST', `/admin/live-tests/${ev.attempt_id}/end`, { token: adminToken });
  assert.equal(ended.status, 200, JSON.stringify(ended.json));
  assert.equal(ended.json.data.status, 'ended');
  assert.equal(ended.json.data.answered, 2);
  assert.equal(ended.json.data.live_score.pct_of_total, ended.json.data.final_score);
  await endedP;
  const [[att]] = await pool.execute('SELECT status, ended_by, correct_count, total_questions FROM assessment_attempts WHERE id = ?', [ev.attempt_id]);
  assert.deepEqual([att.status, att.ended_by], ['completed', admin.json.data.user.id]);
  const expectCorrect = [q0, q1].filter((q, i) => gradeAnswer(keys.get(q.question_id).qtype, keys.get(q.question_id).correct, responseFor(q, keys.get(q.question_id), i === 0)).is_correct).length;
  assert.equal(att.correct_count, expectCorrect);
  const [[eEv]] = await pool.execute("SELECT actor_id FROM test_events WHERE attempt_id = ? AND type = 'ended_by_admin'", [ev.attempt_id]);
  assert.equal(eEv.actor_id, admin.json.data.user.id);
  const [tm] = await pool.execute('SELECT COUNT(*) n FROM topic_mastery WHERE user_id = ? AND evaluation_score IS NOT NULL', [A.id]);
  assert.ok(tm[0].n >= 1);
  assert.equal((await call('POST', `/admin/live-tests/${ev.attempt_id}/end`, { token: adminToken })).status, 409);
  ok('admin ends the test: student told, answers so far graded by the grader, logged with the admin as actor');

  // ── topic visual test: covered; standard topic test: not ──
  let visualTopic = null;
  for (let id = 40; id <= 50 && !visualTopic; id++) {
    const p = await call('GET', `/assessments/topic/${id}/pools`, { token: B.token });
    if (p.json?.data?.visual > 0) visualTopic = id;
  }
  assert.ok(visualTopic, 'a topic with a visual pool');
  const vs = (await call('POST', `/assessments/topic/${visualTopic}/start`, { token: B.token, body: { pool: 'visual' } })).json.data;
  assert.deepEqual([vs.monitored, vs.time_limit_seconds], [true, 15 * 60]);
  c = nextCard(sockAdmin, vs.attempt_id, (k) => k.connected);
  await ask(sockB, 'test:join', { attemptId: vs.attempt_id });
  ({ card } = await c);
  assert.match(card.test, /^Visual test: /);
  const vkeys = await keyRows(vs.questions.map((q) => q.question_id));
  const answers = vs.questions.map((q) => ({ question_id: q.question_id, response: responseFor(q, vkeys.get(q.question_id), true) }));
  c = nextCard(sockAdmin, vs.attempt_id, (k) => k.status === 'submitted');
  const sub = await call('POST', `/assessments/${vs.attempt_id}/submit`, { token: B.token, body: { answers } });
  assert.equal(sub.status, 200);
  ({ card } = await c);
  assert.equal(card.final_score, Number(sub.json.data.overall_pct));
  // Submitted over REST with no live answers: the card still counts the graded submission.
  assert.equal(card.answered, answers.length);
  assert.equal(card.live_score.pct_of_total, card.final_score);
  assert.equal(card.live_score.correct, Number(sub.json.data.correct_count ?? card.live_score.correct));
  ok('a topic visual test is timed (15 min), monitored; once submitted its card counts the graded answers (answered, score = final score)');

  const std = (await call('POST', `/assessments/topic/${visualTopic}/start`, { token: B.token, body: {} })).json.data;
  assert.deepEqual([std.monitored, std.time_limit_seconds], [false, null]);
  assert.equal((await ask(sockB, 'test:join', { attemptId: std.attempt_id })).ok, false);
  const [[none]] = await pool.execute('SELECT COUNT(*) n FROM test_events WHERE attempt_id = ?', [std.attempt_id]);
  assert.equal(none.n, 0);
  ok('a plain topic test stays untimed and unmonitored');

  // ── subject filter data ──
  const finalList = (await call('GET', '/admin/live-tests', { token: adminToken })).json.data.cards;
  const mine = finalList.filter((k) => [ev.attempt_id, vs.attempt_id].includes(k.attempt_id));
  assert.equal(mine.length, 2);
  assert.ok(mine.every((k) => k.subjects.length >= 1));
  ok('finished tests stay listed (30 min) with their subjects for the filter');

  [sockA2, sockB, sockAdmin].forEach((s) => s.disconnect());
  console.log(`\n${passed} checks passed. Test students: ${A.id}, ${B.id}`);
} finally {
  await pool.end();
}
