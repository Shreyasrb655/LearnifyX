// Phase 13 C: live test monitoring end to end (REST + Socket.IO), plus logic-fixes 3.1/3.3/3.4:
// device and presence on the teacher's row, teacher messages with delivered/seen, the tab-switch policy.
//   node scripts/test_live_tests.mjs        (starts its own server; set API_ORIGIN to use a running one)
// Creates throwaway users (p13l_<ts>_*@test.local) and class tests, and deletes them at the end.
import http from 'node:http';
import assert from 'node:assert/strict';
import { io } from 'socket.io-client';
import dotenv from 'dotenv';
import pool from '../src/config/database.js';
dotenv.config({ quiet: true });

let server = null;
let BASE = process.env.API_ORIGIN;
if (!BASE) {
  const { default: app } = await import('../src/app.js');
  const { initSocket } = await import('../src/realtime/socket.js');
  server = http.createServer(app);
  initSocket(server);
  await new Promise((r) => server.listen(0, r));
  BASE = `http://localhost:${server.address().port}`;
}
const API = `${BASE}/api`;
const made = [];
const tests = [];
const sockets = [];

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

async function student(tag, semester = 4) {
  const stamp = Date.now();
  const email = `p13l_${stamp}_${tag}@test.local`;
  const r = await call('POST', '/auth/register', {
    body: { first_name: 'Live', last_name: `Tester ${tag.toUpperCase()}`, email, password: 'Test@12345', age: 20, usn: `P13L${String(stamp).slice(-7)}${tag}`, branch: 'ISE', semester },
  });
  assert.equal(r.status, 201, JSON.stringify(r.json));
  made.push(r.json.data.user.id);
  // eval-gate: these students start topic tests without an evaluation, so let them through.
  await pool.execute("UPDATE users SET evaluation_cleared_at = NOW(), evaluation_cleared_by = 'script' WHERE id = ?", [r.json.data.user.id]);
  return { id: r.json.data.user.id, token: r.json.data.token, email };
}

function connect(token) {
  const s = io(BASE, { auth: { token }, transports: ['websocket'], reconnection: false, forceNew: true });
  sockets.push(s);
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
  if (key.qtype === 'task') {
    const kind = q.presentation.task;
    const good = { agent_run: { actions: c.actions }, search_order: { expand: c.expand, path: c.path }, normalise: { tables: c.tables }, sql_query: { sql: c.sql } };
    // Phase 1A: serious but wrong (each one counts as a real evaluation attempt).
    const nodes = (q.presentation.nodes ?? []).map((n) => n.id);
    const bad = { agent_run: { actions: ['TurnLeft', 'TurnLeft', 'TurnLeft'] }, search_order: { expand: [...nodes].reverse().slice(0, 2), path: [] },
      normalise: { tables: [[...(q.presentation.attrs ?? [])]] }, sql_query: { sql: `SELECT 1, 1, 1, 1, 1, 1 FROM ${q.presentation.tables?.[0]?.name}` } };
    return { task: kind, ...(right ? good : bad)[kind] };
  }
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
  const boss = await student('adm');
  await pool.execute("UPDATE users SET role = 'ADMIN' WHERE id = ?", [boss.id]);
  const admin = await call('POST', '/auth/login', { body: { email: boss.email, password: 'Test@12345' } });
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
  assert.equal((await ask(sockA, 'test:join', { attemptId: ev.attempt_id, device: { platform: 'Android', brands: ['Not A;Brand', 'Chromium', 'Google Chrome'], model: 'Pixel 7' } })).ok, true);
  let { card } = await c;
  assert.deepEqual([card.device, card.presence], ['Android · Chrome · Pixel 7', 'online']);
  assert.ok(card.last_activity_at);
  ok('the row shows the device, "online" and last activity');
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
  // Final pass A5: a partly right task counts as "partly right", not hidden inside "0 right".
  const qp = ev.questions.slice(2).find((q) => ['agent_run', 'search_order'].includes(q.presentation?.task));
  if (qp) {
    const kp = keys.get(qp.question_id).correct;
    const partResp = qp.presentation.task === 'agent_run' ? { task: 'agent_run', actions: kp.actions.slice(0, 2) } : { task: 'search_order', expand: kp.expand.slice(0, 2), path: [] };
    c = nextCard(sockAdmin, ev.attempt_id, (k, cause) => cause?.type === 'answered' && k.answered === 3);
    sockA.emit('test:answer', { attemptId: ev.attempt_id, questionId: qp.question_id, index: ev.questions.indexOf(qp), response: partResp });
    ({ card } = await c);
    assert.deepEqual([card.live_score.correct, card.live_score.partly], [1, 1]);
    ok('a partly right task shows as "1 fully right, 1 partly right"');
    // Put the card back the way the later checks expect it (2 answered).
    c = nextCard(sockAdmin, ev.attempt_id, (k, cause) => cause?.type === 'answered' && k.answered === 2);
    sockA.emit('test:answer', { attemptId: ev.attempt_id, questionId: qp.question_id, index: 1, response: null });
    await c;
  }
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
  assert.equal((await c).card.presence, 'disconnected');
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

  // ── logic-fixes 3.4: message to one student ──
  const msgP = nextStudentEvent(sockA2, 'test:message');
  const sent = await call('POST', '/admin/live-tests/messages', { token: adminToken, body: { attempt_id: ev.attempt_id, body: '  Check <b>task 3</b>  ' } });
  assert.equal(sent.status, 200, JSON.stringify(sent.json));
  const msg = await msgP;
  assert.equal(msg.message.body, 'Check <b>task 3</b>');
  assert.equal((await call('POST', '/admin/live-tests/messages', { token: adminToken, body: { attempt_id: ev.attempt_id, body: 'x'.repeat(301) } })).status, 400);
  assert.equal((await call('POST', '/admin/live-tests/messages', { token: adminToken, body: { attempt_id: ev.attempt_id, body: '   ' } })).status, 400);
  assert.equal((await call('POST', '/admin/live-tests/messages', { token: A.token, body: { attempt_id: ev.attempt_id, body: 'hi' } })).status, 403);
  c = nextCard(sockAdmin, ev.attempt_id, (k) => k.messages[0]?.delivered_at);
  await ask(sockA2, 'test:message-ack', { attemptId: ev.attempt_id, ids: [msg.message.id], state: 'delivered' });
  assert.equal((await c).card.messages[0].seen_at, null);
  c = nextCard(sockAdmin, ev.attempt_id, (k) => k.messages[0]?.seen_at);
  await ask(sockA2, 'test:message-ack', { attemptId: ev.attempt_id, ids: [msg.message.id], state: 'seen' });
  await c;
  const rejoin = await ask(sockA2, 'test:join', { attemptId: ev.attempt_id });
  assert.equal(rejoin.messages.length, 1);
  ok('a message reaches one student, shows delivered then seen, survives a rejoin; 300 characters max; students cannot send');

  // The evaluation needs 60% answered to count: answer enough of it before the teacher ends it.
  const needed = Math.ceil(ev.questions.length * 0.6);
  for (let i = 2; i < needed; i++) {
    const q = ev.questions[i];
    c = nextCard(sockAdmin, ev.attempt_id, (k) => k.answered === i + 1);
    sockA2.emit('test:answer', { attemptId: ev.attempt_id, questionId: q.question_id, index: i, response: responseFor(q, keys.get(q.question_id), false) });
    await c;
  }

  // ── end test (logged), graded by the normal grader ──
  const endedP = nextStudentEvent(sockA2, 'test:ended');
  const ended = await call('POST', `/admin/live-tests/${ev.attempt_id}/end`, { token: adminToken });
  assert.equal(ended.status, 200, JSON.stringify(ended.json));
  assert.equal(ended.json.data.status, 'ended');
  assert.equal(ended.json.data.answered, needed);
  assert.equal(ended.json.data.live_score.pct_of_total, ended.json.data.final_score);
  await endedP;
  const [[att]] = await pool.execute('SELECT status, ended_by, correct_count, total_questions FROM assessment_attempts WHERE id = ?', [ev.attempt_id]);
  assert.deepEqual([att.status, att.ended_by], ['completed', admin.json.data.user.id]);
  assert.equal(att.correct_count, 1);
  const [[eEv]] = await pool.execute("SELECT actor_id FROM test_events WHERE attempt_id = ? AND type = 'ended_by_admin'", [ev.attempt_id]);
  assert.equal(eEv.actor_id, admin.json.data.user.id);
  const [tm] = await pool.execute('SELECT COUNT(*) n FROM topic_mastery WHERE user_id = ? AND evaluation_score IS NOT NULL', [A.id]);
  assert.ok(tm[0].n >= 1);
  assert.equal((await call('POST', `/admin/live-tests/${ev.attempt_id}/end`, { token: adminToken })).status, 409);
  const [[left]] = await pool.execute(
    `SELECT (SELECT COUNT(*) FROM test_events WHERE attempt_id = ? AND type IN ('viewing', 'connected', 'reconnected', 'disconnected', 'idle', 'active', 'answered')) AS presence,
            (SELECT COUNT(*) FROM test_live_answers WHERE attempt_id = ?) AS live,
            (SELECT COUNT(*) FROM test_messages WHERE attempt_id = ?) AS messages`, [ev.attempt_id, ev.attempt_id, ev.attempt_id]);
  assert.deepEqual([Number(left.presence), Number(left.live), Number(left.messages)], [0, 0, 0]);
  assert.equal(ended.json.data.device, null);
  ok('when the test ends, presence data, live answers and messages are deleted');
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

  // ── subject filter data ──
  const finalList = (await call('GET', '/admin/live-tests', { token: adminToken })).json.data.cards;
  const mine = finalList.filter((k) => [ev.attempt_id, vs.attempt_id].includes(k.attempt_id));
  assert.equal(mine.length, 2);
  assert.ok(mine.every((k) => k.subjects.length >= 1));
  ok('finished tests stay listed (30 min) with their subjects for the filter');

  // ── class test: message to all, tab-switch policy (3.3) ──
  const opts = (await call('GET', '/admin/class-tests/options', { token: adminToken })).json.data;
  const subject = opts.subjects[0];
  const made1 = await call('POST', '/admin/class-tests', { token: adminToken, body: { title: `p13l ${Date.now()}`, subject_id: subject.id, topic_ids: subject.topics.map((x) => x.id), task_count: 3, starts_at: new Date(Date.now() + 3600e3).toISOString(), branch: 'ISE', semester: 6 } });
  assert.equal(made1.status, 201, JSON.stringify(made1.json));
  const ctId = made1.json.data.id; tests.push(ctId);
  await pool.execute('UPDATE class_tests SET starts_at = ? WHERE id = ?', [new Date(Date.now() - 5000), ctId]);
  const [C, D] = [await student('c', 6), await student('d', 6)];
  const takers = [];
  for (const s of [C, D]) {
    const j = await call('POST', `/class-tests/${ctId}/join`, { token: s.token });
    assert.equal(j.status, 201, JSON.stringify(j.json));
    const sock = await connect(s.token);
    assert.equal((await ask(sock, 'test:join', { attemptId: j.json.data.attempt_id })).ok, true);
    takers.push({ ...s, sock, attempt: j.json.data.attempt_id });
  }
  const both = takers.map((x) => nextStudentEvent(x.sock, 'test:message'));
  const all = await call('POST', '/admin/live-tests/messages', { token: adminToken, body: { class_test_id: ctId, body: 'Ten minutes left' } });
  assert.equal(all.json.data.recipients, 2);
  assert.ok((await Promise.all(both)).every((m) => m.message.body === 'Ten minutes left' && m.message.to_all));
  for (const x of takers) await ask(x.sock, 'test:message-ack', { attemptId: x.attempt, ids: [all.json.data.message.id], state: 'seen' });
  const seen = (await call('GET', '/admin/live-tests', { token: adminToken })).json.data.cards.filter((k) => k.class_test_id === ctId);
  assert.ok(seen.length === 2 && seen.every((k) => k.messages[0].seen_at && k.tab_switches === 0));
  ok('a message to all reaches both students, shows seen, and counts no warning');

  const [x] = takers;
  const away = async () => {
    await ask(x.sock, 'test:focus', { attemptId: x.attempt, state: 'lost', via: 'blur' });
    await sleep(3200);
    const r = await ask(x.sock, 'test:away', { attemptId: x.attempt, ms: 3100 });
    x.sock.emit('test:focus', { attemptId: x.attempt, state: 'regained', via: 'blur' });
    return r;
  };
  const short = await ask(x.sock, 'test:away', { attemptId: x.attempt, ms: 1500 });
  assert.equal(short.counted, false);
  c = nextCard(sockAdmin, x.attempt, (k) => k.tab_switches === 1);
  let w = await away();
  assert.deepEqual([w.counted, w.count, w.auto_submitted], [true, 1, false]);
  await c;
  w = await away();
  assert.deepEqual([w.count, w.auto_submitted], [2, false]);
  const gone = nextStudentEvent(x.sock, 'test:ended');
  w = await away();
  assert.deepEqual([w.count, w.auto_submitted], [3, true]);
  assert.equal((await gone).reason, 'left_window');
  const [notes] = await pool.execute("SELECT title FROM notifications WHERE user_id = ? AND type IN ('tab_switch', 'tab_switch_submitted')", [boss.id]);
  assert.ok(notes.length >= 3 && notes.every((n) => n.title.startsWith('Live Tester C')));
  const [[logRow]] = await pool.execute("SELECT COUNT(*) AS n FROM test_events WHERE attempt_id = ? AND type = 'tab_switch'", [x.attempt]);
  assert.equal(Number(logRow.n), 2);
  ok('tab switching: short ones ignored, warnings 1 and 2, third auto-submits, teacher told by name, log kept');

  console.log(`\n${passed} checks passed.`);
} catch (err) {
  console.error('FAIL', err);
  process.exitCode = 1;
} finally {
  sockets.forEach((s) => s.disconnect());
  await sleep(500);
  if (tests.length) {
    await pool.query('DELETE FROM test_message_receipts WHERE message_id IN (SELECT id FROM test_messages WHERE class_test_id IN (?))', [tests]);
    await pool.query('DELETE FROM test_messages WHERE class_test_id IN (?)', [tests]);
    await pool.query('DELETE FROM class_tests WHERE id IN (?)', [tests]);
  }
  // decision 5: the user's saved knowledge state and device-lock log go too
  if (made.length) await (await import('../src/services/userCleanup.js')).deleteUserSideRows(pool, made);
  if (made.length) await pool.query("DELETE FROM users WHERE id IN (?) AND email LIKE 'p13l\\_%@test.local'", [made]);
  console.log(`cleaned up ${made.length} users, ${tests.length} class tests`);
  server?.close();
  await pool.end();
  setTimeout(() => process.exit(), 300);
}
