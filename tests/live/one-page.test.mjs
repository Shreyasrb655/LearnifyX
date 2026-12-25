// PHASE1C_ONE_PAGE.md over the network: a test that is open on two pages. Who is told what, and what the teacher sees.
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { api, ok } from '../lib/client.mjs';
import { admin, answersFor, closeDb, db, student } from '../lib/users.mjs';
import { ask, card, classTest, closeSockets, connect, until } from '../lib/live.mjs';

after(async () => { closeSockets(); await closeDb(); });
let made = 0; const name = () => `page${String(made += 1).padStart(12, '0')}`;
const post = (u, url, body) => api('POST', url, { token: u.token, body });
/** Opens the test on a page of its own: its name, its socket (joined) and what the join said. */
const page = async (u, url, body = {}) => {
  const p = name(); const at = await ok('POST', url, { token: u.token, body: { page: p, ...body } }); const sock = await connect(u.token);
  return { page: p, at, sock, joined: await ask(sock, 'test:join', { attemptId: at.attempt_id, page: p }), say: (event, more) => ask(sock, event, { attemptId: at.attempt_id, page: p, ...more }) };
};
const EVAL = '/assessments/evaluation/start';
const quiet = (sock, event) => sock.seen.filter((e) => e.event === event).length;

test('the older page is told at once, its messages are refused by name, and after "Continue here" it is the other way round', async () => {
  const u = await student({ cleared: false }); const A = await page(u, EVAL); const B = await page(u, EVAL); const id = A.at.attempt_id;
  await until(A.sock, 'test:moved', (m) => m.attempt_id === id); assert.equal(quiet(B.sock, 'test:moved'), 0);
  const q = A.at.questions.find((x) => x.presentation?.task !== 'sql_query'); const [{ response }] = await answersFor([q]);
  const said = { questionId: q.question_id, index: 0, response };
  for (const [event, more] of [['test:answer', said], ['test:position', { index: 1 }], ['test:focus', { state: 'lost' }], ['test:idle', { state: 'idle' }], ['test:away', { ms: 9000 }]]) {
    const r = await A.say(event, more); assert.deepEqual([r.ok, r.code], [false, 'TEST_MOVED'], event);
  }
  assert.equal((await B.say('test:answer', said)).ok, true);
  const again = await ask(A.sock, 'test:join', { attemptId: id, page: A.page }); assert.deepEqual([again.ok, again.moved, again.messages], [true, true, []]); // connected again
  const C = await page(u, EVAL, { drafts: [A.page], attempt_id: id }); assert.deepEqual([C.joined.moved, C.at.overtaken, C.at.saved_answers.length], [undefined, true, 1]);
  await until(B.sock, 'test:moved'); assert.equal((await B.say('test:answer', said)).code, 'TEST_MOVED'); assert.equal((await C.say('test:answer', said)).ok, true);
  const r = await post(u, `/assessments/${id}/submit`, { answers: [], page: B.page }); assert.deepEqual([r.status, r.json.code], [409, 'TEST_MOVED']);
});

test('both pages hear about time and the end; only the page in use hears the teacher; a hand-in on one page is told to the other', async () => {
  const t = await admin(); const u = await student({ cleared: false }); const A = await page(u, EVAL); const B = await page(u, EVAL); const id = A.at.attempt_id; await until(A.sock, 'test:moved');
  await ok('POST', `/admin/live-tests/${id}/add-time`, { token: t.token, body: { minutes: 5 } });
  for (const p of [A, B]) assert.equal((await until(p.sock, 'test:time')).added_minutes, 5);
  await ok('POST', '/admin/live-tests/messages', { token: t.token, body: { attempt_id: id, body: 'Read task 3 again' } });
  await until(B.sock, 'test:message'); assert.equal(quiet(A.sock, 'test:message'), 0);
  const r = await post(u, `/assessments/${id}/submit`, { answers: [], page: B.page }); assert.equal(r.status, 200, r.text);
  assert.equal((await until(A.sock, 'test:ended')).reason, 'submitted'); assert.equal(quiet(B.sock, 'test:ended'), 0);

  const v = await student({ cleared: false }); const C = await page(v, EVAL); const D = await page(v, EVAL); await until(C.sock, 'test:moved');
  await ok('POST', `/admin/live-tests/${C.at.attempt_id}/end`, { token: t.token });
  for (const p of [C, D]) assert.equal((await until(p.sock, 'test:ended')).reason, undefined);
});

test('the teacher\u2019s card follows the page in use: closing that one is "disconnected" though the paused page is still open, and closing the paused one is nothing', async () => {
  const t = await admin(); const mon = await connect(t.token); const u = await student({ cleared: false }); const A = await page(u, EVAL); const B = await page(u, EVAL); const id = A.at.attempt_id; await until(A.sock, 'test:moved');
  await ask(mon, 'monitor:join', {}); let from = mon.seen.length;
  await B.say('test:position', { index: 2 }); assert.equal((await card(mon, id, (c) => c.question.index === 2, { from })).connected, true);
  B.sock.close(); from = mon.seen.length; assert.equal((await card(mon, id, (c, cause) => cause?.type === 'disconnected', { from })).connected, false);
  const [[{ n }]] = await db().query("SELECT COUNT(*) AS n FROM test_events WHERE attempt_id = ? AND type = 'disconnected'", [id]);
  A.sock.close(); await new Promise((r) => setTimeout(r, 400));
  assert.equal((await db().query("SELECT COUNT(*) AS n FROM test_events WHERE attempt_id = ? AND type = 'disconnected'", [id]))[0][0].n, n);
});

test('what a page says about itself is checked: names, the list of drafts, the test it wants, and saved_only', async () => {
  const u = await student({ cleared: false }); const v = await student(); const ct = await classTest(await admin()); const at = await ok('POST', EVAL, { token: u.token });
  const long = 'a'.repeat(21); const ok_ = 'abcdefgh1234';
  for (const [who, url] of [[u, EVAL], [v, '/assessments/topic/42/start'], [v, `/class-tests/${ct.id}/join`]]) for (const body of [
    { page: 7 }, { page: '' }, { page: 'short' }, { page: long }, { page: 'ABCDEFGH' }, { page: "a' OR 1=1 --" }, { page: 'abcdefgh,ijklmnop' }, { page: [ok_] }, { page: {} },
    { page: ok_, drafts: ok_ }, { page: ok_, drafts: [long] }, { page: ok_, drafts: [null] }, { page: ok_, drafts: {} }, { page: ok_, drafts: Array(21).fill(ok_) },
    { page: ok_, attempt_id: 'x' }, { page: ok_, attempt_id: -1 }, { page: ok_, attempt_id: 1.5 }, { page: ok_, attempt_id: [1] },
  ]) assert.equal((await post(who, url, body)).status, 400, `${url} ${JSON.stringify(body).slice(0, 60)}`);
  assert.equal((await db().query('SELECT COUNT(*) AS n FROM assessment_attempts WHERE user_id = ?', [v.id]))[0][0].n, 0, 'nothing was started');
  for (const body of [{ saved_only: 'true' }, { saved_only: 1 }, { page: long }, { page: 7 }, { time_limit: '600' }, { time_limit: -1 }, { time_limit: 1.5 }, { time_limit: [600] }, { no: 0 }, { no: -1 }, { no: 1.5 }, { no: '7' }, { no: [7] }, { no: 1e10 }, { no: 2 ** 60 }]) assert.equal((await post(u, `/assessments/${at.attempt_id}/submit`, { answers: [], ...body })).status, 400, JSON.stringify(body));
  const early = await post(u, `/assessments/${at.attempt_id}/submit`, { answers: [], saved_only: true }); assert.deepEqual([early.status, early.json.code, early.json.time_limit_seconds], [409, 'TEST_RUNNING', at.time_limit_seconds]);
  // Another student's test cannot be named, and other students are not told anything.
  const w = await student({ cleared: false }); const r = await post(w, EVAL, { page: ok_, attempt_id: at.attempt_id }); assert.deepEqual([r.status, r.json.code], [409, 'TEST_FINISHED']);
  assert.equal((await db().query("SELECT COUNT(*) AS n FROM assessment_attempts WHERE user_id = ? AND status = 'in_progress'", [w.id]))[0][0].n, 0);
});

test('30 students open the same class test on two devices at once and answer: one page each is in use, and every answer it confirmed is saved', async () => {
  const ct = await classTest(await admin(), { topic_ids: [43], task_count: 3 }); const students = await Promise.all(Array.from({ length: 30 }, () => student()));
  const done = await Promise.all(students.map(async (u) => {
    const [A, B] = await Promise.all([page(u, `/class-tests/${ct.id}/join`), page(u, `/class-tests/${ct.id}/join`)]); assert.equal(A.at.attempt_id, B.at.attempt_id);
    const right = await answersFor(A.at.questions); let kept = 0; const both = await Promise.all([A, B].map(async (p) => { let n = 0; for (const [i, a] of right.entries()) { const r = await p.say('test:answer', { questionId: a.question_id, index: i, response: a.response }); if (r.ok) n += 1; else assert.equal(r.code, 'TEST_MOVED', r.message); } return n; }));
    kept = Math.max(...both); const [[{ n }]] = await db().query('SELECT COUNT(*) AS n FROM test_live_answers WHERE attempt_id = ?', [A.at.attempt_id]); return [both.filter((x) => x === right.length).length, kept, n];
  }));
  for (const [inUse, kept, n] of done) assert.deepEqual([inUse, kept, n], [1, 3, 3]);
});
