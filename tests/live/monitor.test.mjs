// The teacher's live monitor and the student's socket during a test.
import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { api, fails, ok } from '../lib/client.mjs';
import { admin, answersFor, closeDb, db, fromJson, student } from '../lib/users.mjs';
import { ask, card, classTest, closeSockets, connect, until, openResults } from '../lib/live.mjs';

let a; let monitor;
const post = (p, u, body) => ok('POST', p, { token: u.token, body });
const join = (u, ct) => post(`/class-tests/${ct.id}/join`, u);
/** A student inside a running class test, connected like the test page. */
async function seated(over = {}, device = { type: 'phone', browser: 'Safari', os: 'iOS' }) {
  const u = await student();
  const ct = await classTest(a, over);
  const at = await join(u, ct);
  const sock = await connect(u.token);
  const joined = await ask(sock, 'test:join', { attemptId: at.attempt_id, device });
  assert.equal(joined.ok, true, joined.message);
  return { u, ct, at, sock, id: at.attempt_id };
}
const answer = (x, sock, i, response) => ask(sock, 'test:answer', { attemptId: x.id, questionId: x.at.questions[i].question_id, index: i, response });
before(async () => { a = await admin(); monitor = await connect(a.token); const r = await ask(monitor, 'monitor:join', {}); assert.equal(r.ok, true); });
after(async () => { closeSockets(); await closeDb(); });

test('who may connect and watch: a valid session only, the room is for teachers', async () => {
  const s = await student();
  for (const t of [undefined, 'junk', `${s.token}x`]) await assert.rejects(connect(t), /unauthorized/);
  const sock = await connect(s.token);
  const r = await ask(sock, 'monitor:join', {});
  assert.equal(r.ok, false); assert.ok(!r.cards);
  await ok('POST', '/auth/logout', { token: s.token });
  await assert.rejects(connect(s.token), /unauthorized/);
  assert.equal((await ask(monitor, 'test:join', { attemptId: 1 })).ok, false);
});

test('the row follows the student: device, task, answered, score, focus, submit', async () => {
  const x = await seated();
  let c = await card(monitor, x.id, (k) => k.connected);
  assert.equal(c.status, 'in_progress'); assert.ok(c.device, 'no device on the row'); assert.equal(c.class_test_id, x.ct.id);
  const right = await answersFor(x.at.questions, (i) => i !== 1);
  assert.equal((await answer(x, x.sock, 0, right[0].response)).ok, true);
  await answer(x, x.sock, 1, right[1].response);
  c = await card(monitor, x.id, (k) => k.answered === 2);
  assert.equal(c.live_score.correct, 1); assert.equal(c.question.index, 1);
  await ask(x.sock, 'test:position', { attemptId: x.id, index: 3 });
  c = await card(monitor, x.id, (k) => k.question.index === 3);
  await answer(x, x.sock, 1, null); // cleared again
  await card(monitor, x.id, (k) => k.answered === 1);
  await post(`/assessments/${x.id}/submit`, x.u, { answers: right });
  c = await card(monitor, x.id, (k) => k.status === 'submitted');
  assert.equal(c.final_score, (await ok('GET', `/admin/class-tests/${x.ct.id}/results`, { token: a.token })).rows.find((q) => q.attempt_id === x.id).score_pct); assert.equal(c.answered, 4);
  assert.ok(!x.sock.seen.some((e) => e.event === 'live:card'), 'a student received the monitor’s card');
  // a reload of the monitor shows the same row
  const again = (await ok('GET', '/admin/live-tests', { token: a.token })).cards.find((k) => k.attempt_id === x.id);
  assert.equal(again.final_score, c.final_score); assert.equal(again.status, 'submitted');
  assert.equal((await openResults(x.ct, x.u, x.id)).overall_pct, c.final_score, 'the student is told the same once the results are open');
});

test('refresh in the middle: the same tasks, what was answered is still with the teacher', async () => {
  const x = await seated();
  const [one] = await answersFor(x.at.questions.slice(0, 1));
  await answer(x, x.sock, 0, one.response);
  x.sock.close();
  await card(monitor, x.id, (k) => !k.connected && k.answered === 1);
  const again = await join(x.u, x.ct);
  assert.equal(again.attempt_id, x.id); assert.equal(again.resumed, true);
  const sock = await connect(x.u.token);
  await ask(sock, 'test:join', { attemptId: x.id });
  const c = await card(monitor, x.id, (k, cause) => cause?.type === 'reconnected' && k.connected);
  assert.equal(c.answered, 1); assert.equal(c.tab_switches, 0, 'a refresh counted as leaving the tab');
});

test('messages: to one, to all, delivered, seen, again after a lost connection, shown as text', async () => {
  const x = await seated();
  const y = { u: await student() };
  y.at = await join(y.u, x.ct); y.id = y.at.attempt_id; y.sock = await connect(y.u.token);
  await ask(y.sock, 'test:join', { attemptId: y.id });
  const html = '<img src=x onerror=alert(1)> read task 2';
  await post('/admin/live-tests/messages', a, { attempt_id: x.id, body: html });
  const m = (await until(x.sock, 'test:message')).message;
  assert.equal(m.body, html, 'the text is kept as typed (pages print it as text; see the browser suite)');
  assert.ok(!y.sock.seen.some((e) => e.event === 'test:message'), 'the other student got it');
  await ask(x.sock, 'test:message-ack', { attemptId: x.id, ids: [m.id], state: 'delivered' });
  await card(monitor, x.id, (k) => k.messages[0]?.delivered_at && !k.messages[0]?.seen_at);
  assert.equal((await ask(y.sock, 'test:message-ack', { attemptId: x.id, ids: [m.id], state: 'seen' })).ok, false);
  await ask(x.sock, 'test:message-ack', { attemptId: x.id, ids: [m.id], state: 'seen' });
  await card(monitor, x.id, (k) => k.messages[0]?.seen_at);
  // y is offline while the class is told something
  y.sock.close();
  await post('/admin/live-tests/messages', a, { class_test_id: x.ct.id, body: 'Ten minutes left' });
  await until(x.sock, 'test:message', (p) => p.message.body === 'Ten minutes left');
  y.sock = await connect(y.u.token);
  const back = await ask(y.sock, 'test:join', { attemptId: y.id });
  assert.deepEqual(back.messages.map((q) => q.body), ['Ten minutes left']);
  for (const bad of [{}, { attempt_id: x.id }, { attempt_id: x.id, body: ' ' }, { attempt_id: x.id, body: 'x'.repeat(301) }, { attempt_id: x.id, body: { a: 1 } }]) await fails('POST', '/admin/live-tests/messages', { token: a.token, body: bad }, 400);
  await fails('POST', '/admin/live-tests/messages', { token: a.token, body: { attempt_id: 999999, body: 'Hi' } }, 404);
  await fails('POST', '/admin/live-tests/messages', { token: x.u.token, body: { attempt_id: x.id, body: 'Hi' } }, 403);
});

test('leaving the tab: short switches free, warnings 1 and 2, the third hands the test in', async () => {
  const x = await seated();
  const away = async (ms) => ask(x.sock, 'test:away', { attemptId: x.id, ms });
  assert.equal((await away(900)).counted, false);
  assert.deepEqual([(await away(3000)).count, (await away(3000)).count], [1, 2]);
  assert.deepEqual(await until(x.sock, 'test:warning', (w) => w.count === 2), { attempt_id: x.id, count: 2, max: 2 });
  // the teacher forgives once
  const c = await post(`/admin/live-tests/${x.id}/reset-warnings`, a);
  assert.equal(c.tab_switches, 0);
  await until(x.sock, 'test:warnings-reset');
  await away(3000); await away(3000);
  const [one] = await answersFor(x.at.questions.slice(0, 1));
  await answer(x, x.sock, 0, one.response);
  const last = await away(3000);
  assert.equal(last.auto_submitted, true);
  assert.equal((await until(x.sock, 'test:ended')).reason, 'left_window');
  const k = await card(monitor, x.id, (q) => q.status === 'auto_submitted');
  assert.equal(k.answered, 1);
  await fails('POST', `/assessments/${x.id}/submit`, { token: x.u.token, body: { answers: [one] } }, 409);
  const bell = await ok('GET', '/notifications', { token: a.token });
  assert.ok(bell.items.some((n) => JSON.stringify(n).includes(String(x.id)) || JSON.stringify(n).includes('Week 5 check')), 'the teacher was not told');
});

test('zero chances: the first long switch hands it in; five students leaving at once are each counted once', async () => {
  const x = await seated({ max_warnings: 0 });
  assert.equal((await ask(x.sock, 'test:away', { attemptId: x.id, ms: 5000 })).auto_submitted, true);
  const y = await seated({ max_warnings: 5 });
  const r = await Promise.all([1, 2, 3].map(() => ask(y.sock, 'test:away', { attemptId: y.id, ms: 3000 })));
  assert.deepEqual(r.map((q) => q.count).sort(), [1, 2, 3]);
});

test('add time and end the test', async () => {
  const x = await seated();
  for (const minutes of [0, -5, 61, 'x', undefined]) await fails('POST', `/admin/live-tests/${x.id}/add-time`, { token: a.token, body: { minutes } }, 400);
  await post(`/admin/live-tests/${x.id}/add-time`, a, { minutes: 5 });
  const t = await until(x.sock, 'test:time');
  assert.equal(t.time_limit_seconds, x.at.time_limit_seconds + 300);
  assert.equal((await join(x.u, x.ct)).time_limit_seconds, x.at.time_limit_seconds + 300, 'a refresh loses the extra time');
  const [one] = await answersFor(x.at.questions.slice(0, 1));
  await answer(x, x.sock, 0, one.response);
  const done = await post(`/admin/live-tests/${x.id}/end`, a);
  assert.equal(done.status, 'ended'); assert.equal(done.final_score, 25);
  await until(x.sock, 'test:ended');
  for (const p of ['end', 'add-time', 'reset-warnings']) await fails('POST', `/admin/live-tests/${x.id}/${p}`, { token: a.token, body: { minutes: 5 } }, 409);
  for (const p of ['end', 'add-time', 'reset-warnings']) await fails('POST', `/admin/live-tests/999999/${p}`, { token: a.token, body: { minutes: 5 } }, 404);
});

test('two tabs: both follow the same test, closing one keeps the student online', async () => {
  const x = await seated();
  const tab2 = await connect(x.u.token);
  await ask(tab2, 'test:join', { attemptId: x.id });
  const from = monitor.seen.length;
  x.sock.close();
  await answer(x, tab2, 0, (await answersFor(x.at.questions.slice(0, 1)))[0].response);
  const c = await card(monitor, x.id, (k) => k.answered === 1, { from });
  assert.equal(c.connected, true, 'shown as offline although a tab is open');
  const list = (await ok('GET', '/admin/live-tests', { token: a.token })).cards.find((k) => k.attempt_id === x.id);
  assert.equal(list.connected, true);
  assert.deepEqual((await Promise.all([1, 2].map(() => api('POST', `/assessments/${x.id}/submit`, { token: x.u.token, body: { answers: [] } })))).map((r) => r.status).sort(), [200, 409]);
});

test('a student cannot touch another student’s test, and broken messages never break the server', async () => {
  const x = await seated(); const thief = await connect((await student()).token);
  const q = x.at.questions[0].question_id;
  const events = { 'test:join': {}, 'test:answer': { questionId: q, index: 0, response: 'x' }, 'test:position': { index: 1 }, 'test:focus': { state: 'lost' }, 'test:idle': { state: 'idle' }, 'test:away': { ms: 9000 }, 'test:message-ack': { ids: [1], state: 'seen' } };
  for (const [e, p] of Object.entries(events)) assert.equal((await ask(thief, e, { ...p, attemptId: x.id })).ok, false, `${e} worked on someone else’s test`);
  for (const e of [...Object.keys(events), 'test:leave', 'monitor:join']) {
    for (const p of [null, undefined, 'x', 5, [], { attemptId: 'x' }, { attemptId: { a: 1 } }, { attemptId: x.id, questionId: 'x', index: 'x', response: { a: 1 }, ms: 'x', state: 'x', ids: 'x' }, { attemptId: x.id, questionId: 999999, index: -1, response: '1', ids: [{}], state: 'seen' }]) {
      const r = await ask(x.sock, e, p);
      assert.notEqual(r.message, 'timeout', `${e} ${JSON.stringify(p)} never answered`);
      assert.doesNotMatch(r.message ?? '', /SELECT|ER_|undefined|Cannot |not iterable|SQL|Bind/, `${e} ${JSON.stringify(p)}`);
    }
  }
  const [[{ n }]] = await db().execute('SELECT COUNT(*) AS n FROM test_live_answers WHERE attempt_id = ?', [x.id]);
  assert.equal(n, 0, 'an answer to a question outside the test was saved');
  assert.equal((await answer(x, x.sock, 0, 'ok')).ok, true);
});

// Phase 1A: while an evaluation runs, the teacher's row counts real attempts only (the same rule as the
// student's page and the server), the fragment stays stored as the student's draft, and "End test"
// hands in through the same rule.
test('evaluation: the teacher sees 6 answered, not 7, when one task is a fragment; ending it gives 6/11', async () => {
  const u = await student({ cleared: false });
  const at = await ok('POST', '/assessments/evaluation/start', { token: u.token, body: {} });
  const sock = await connect(u.token);
  assert.equal((await ask(sock, 'test:join', { attemptId: at.attempt_id })).ok, true);
  const x = { id: at.attempt_id, at };
  const frag = at.questions.findIndex((q) => q.presentation?.task === 'agent_run');
  const real = at.questions.map((_, i) => i).filter((i) => i !== frag && at.questions[i].qtype === 'task').slice(0, 6);
  const plan = await answersFor(at.questions, (i) => (i === frag ? 'fragment' : real.includes(i) ? i === real[0] : null));
  for (const r of plan) await answer(x, sock, at.questions.findIndex((q) => q.question_id === r.question_id), r.response);
  const last = at.questions.findIndex((q) => q.question_id === plan.at(-1).question_id);
  const c = await card(monitor, x.id, (k, cause) => cause?.type === 'answered' && k.question.index === last);
  assert.equal(c.answered, 6, 'the fragment was counted on the teacher’s row');
  assert.equal(c.live_score.correct, 1);
  const [[draft]] = await db().execute('SELECT response, is_correct, partial_score FROM test_live_answers WHERE attempt_id = ? AND question_id = ?', [x.id, at.questions[frag].question_id]);
  assert.notEqual(draft.response, null, 'the draft must stay stored while the test runs');
  assert.deepEqual([draft.is_correct, Number(draft.partial_score)], [0, 0], 'a fragment earned live points');
  const fresh = (await ok('GET', '/admin/live-tests', { token: a.token })).cards.find((k) => k.attempt_id === x.id);
  assert.equal(fresh.answered, 6, 'a reload of the monitor counts the fragment');
  const ended = await ok('POST', `/admin/live-tests/${x.id}/end`, { token: a.token, body: {} });
  assert.equal(ended.status, 'ended'); assert.equal(ended.answered, 6);
  const [[row]] = await db().execute('SELECT status, ended_reason, ended_by FROM assessment_attempts WHERE id = ?', [x.id]);
  assert.deepEqual([row.status, row.ended_reason, row.ended_by], ['abandoned', 'not_accepted', a.id]);
  const result = await ok('GET', `/assessments/${x.id}`, { token: u.token });
  assert.deepEqual([result.accepted, result.answered_count], [false, 6]);
  const [[ev]] = await db().execute("SELECT payload FROM test_events WHERE attempt_id = ? AND type = 'ended_by_admin'", [x.id]);
  assert.equal(fromJson(ev.payload).answered, 6, 'the audit event reports the fragment as answered');
  const [[saved]] = await db().execute('SELECT response, time_taken FROM assessment_answers WHERE attempt_id = ? AND question_id = ?', [x.id, at.questions[frag].question_id]);
  assert.deepEqual([saved.response, saved.time_taken], [null, null]);
  sock.close();
});

// Phase 1 corrections: the same rule reads a right query whose table is in brackets, on the teacher's row and at "End test".
test('evaluation: a right query with its table in brackets is the seventh answer on the teacher’s row; ending it accepts 7/11', async () => {
  const u = await student({ cleared: false });
  const at = await ok('POST', '/assessments/evaluation/start', { token: u.token, body: {} });
  const sock = await connect(u.token);
  assert.equal((await ask(sock, 'test:join', { attemptId: at.attempt_id })).ok, true);
  const x = { id: at.attempt_id, at };
  const e1 = at.questions.findIndex((q) => q.presentation?.task === 'sql_query' && /at least 8\.0/.test(JSON.stringify(q)));
  const others = at.questions.map((_, i) => i).filter((i) => at.questions[i].presentation?.task !== 'sql_query').slice(0, 6);
  const plan = await answersFor(at.questions, (i) => (others.includes(i) ? false : null));
  plan.push({ question_id: at.questions[e1].question_id, response: { task: 'sql_query', sql: 'SELECT usn, name FROM (students) WHERE cgpa >= 8.0' } });
  for (const r of plan) await answer(x, sock, at.questions.findIndex((q) => q.question_id === r.question_id), r.response);
  const c = await card(monitor, x.id, (k, cause) => cause?.type === 'answered' && k.question.index === e1);
  assert.deepEqual([c.answered, c.live_score.correct], [7, 1]);
  const ended = await ok('POST', `/admin/live-tests/${x.id}/end`, { token: a.token, body: {} });
  assert.deepEqual([ended.status, ended.answered], ['ended', 7]);
  const result = await ok('GET', `/assessments/${x.id}`, { token: u.token });
  assert.notEqual(result.accepted, false);
  assert.equal(result.correct_count, 1);
  sock.close();
});
