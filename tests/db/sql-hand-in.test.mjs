// Handing in SQL answers while the server cannot run them: no score, no lost answer, no locked row, and the same
// hand-in works as soon as the server does. Evaluation, class test, the server's own hand-ins and "End test".
import test, { after, afterEach, before, beforeEach, mock } from 'node:test';
import assert from 'node:assert/strict';
import { fault, faultsHere, resetPeak, workersAlive, workersPeak, workersStarted } from '../lib/sql-faults.mjs';
import { openServices, person } from '../lib/in-process.mjs';
import { allRight, answersFor, fromJson, useDb } from '../lib/users.mjs';

faultsHere();
let s; let db; let teacher;
const isSql = (q) => q.presentation?.task === 'sql_query';
const one = async (sql, args) => (await db.query(sql, args))[0][0];
const attemptOf = (id) => one('SELECT status, score_pct, ended_reason, tab_switches FROM assessment_attempts WHERE id = ?', [id]);
const saved = async (id) => Object.fromEntries((await db.query('SELECT question_id, response, is_correct, partial_score FROM test_live_answers WHERE attempt_id = ?', [id]))[0]
  .map((r) => [r.question_id, { response: fromJson(r.response), right: r.is_correct, marks: Number(r.partial_score) }]));
const unavailable = (err) => { assert.equal(err.code, 'SQL_GRADING_UNAVAILABLE'); assert.equal(err.statusCode, 503); return true; };
const broken = () => fault({ crash: 'start' });

before(async () => { s = await openServices('sql'); db = s.db; useDb(db); teacher = await person(db, { role: 'ADMIN' }); });
after(() => s?.drop());
beforeEach(() => { fault(); s.sent.length = 0; mock.method(console, 'warn', () => {}); });
afterEach(async () => { // after every case: no worker and no place in the queue is left
  assert.equal(workersAlive(), 0, 'a worker is still running');
  fault({ startDelayMs: 400 });
  const { runQuery } = await import('../../backend/src/tasks/sqlRunner.js');
  const four = Array.from({ length: 4 }, () => runQuery('CREATE TABLE t(a INT)', 'SELECT 1'));
  await new Promise((r) => setTimeout(r, 0));
  const together = workersAlive();
  await Promise.all(four);
  assert.equal(together, 4, 'a place was not given back');
});

/** Nothing of a hand-in is in the database. */
async function nothingSaved(u, id) {
  assert.deepEqual({ ...await attemptOf(id), tab_switches: 0 }, { status: 'in_progress', score_pct: null, ended_reason: null, tab_switches: 0 });
  assert.equal((await one('SELECT COUNT(*) AS n FROM assessment_answers WHERE attempt_id = ?', [id])).n, 0);
  for (const table of ['topic_mastery', 'user_rewards', 'user_badges']) assert.equal((await one(`SELECT COUNT(*) AS n FROM ${table} WHERE user_id = ?`, [u.id])).n, 0, table);
  assert.equal((await one('SELECT evaluation_cleared_at AS at FROM users WHERE id = ?', [u.id])).at, null, 'the gate opened');
}
/** A student inside a class test on SQL alone (3 tasks), as if they had pressed Join. */
async function inClassTest({ minutes = 10, warnings = 2 } = {}) {
  const u = await person(db);
  const ct = await s.classTests.createClassTest(teacher, { title: 'SQL check', subject_id: 410, topic_ids: [42], task_count: 3, duration_minutes: minutes, starts_at: new Date().toISOString(), branch: 'ISE', semester: 4, max_warnings: warnings });
  const at = await s.classTests.joinClassTest(u, ct.id);
  assert.equal(at.questions.filter(isSql).length, 3);
  return { u, ct, at, id: at.attempt_id, right: await answersFor(at.questions) };
}
const report = (x, i, response) => s.live.reportAnswer(x.u, { attemptId: x.id, questionId: x.at.questions[i].question_id, index: i, response });
const sendAll = async (x) => { for (const [i, a] of x.right.entries()) await report(x, i, a.response); };

test('evaluation: an engine that cannot start saves nothing and keeps the answers; the next try gets the full score, once', async () => {
  const u = await person(db);
  const at = await s.assessment.startEvaluation(u.id);
  const answers = await allRight(at.questions);
  assert.equal(at.questions.filter(isSql).length, 2);
  broken();
  await assert.rejects(s.live.handIn(u.id, at.attempt_id, answers), (err) => { assert.match(err.message, /Your answers are saved/); return unavailable(err); });
  await nothingSaved(u, at.attempt_id);
  const kept = await saved(at.attempt_id);
  for (const a of answers) assert.deepEqual(kept[a.question_id].response, a.response);
  assert.ok(Object.values(kept).every((r) => r.right === 0 && r.marks === -1), 'an answer nobody checked has marks');
  fault();
  const { result } = await s.live.handIn(u.id, at.attempt_id, answers);
  assert.equal(result.overall_pct, 100);
  const xp = (await one('SELECT total_xp FROM user_rewards WHERE user_id = ?', [u.id])).total_xp;
  assert.ok(xp > 0);
  await assert.rejects(s.live.handIn(u.id, at.attempt_id, answers), (err) => err.statusCode === 409);
  assert.equal((await one('SELECT total_xp FROM user_rewards WHERE user_id = ?', [u.id])).total_xp, xp, 'rewarded twice');
  assert.equal((await one('SELECT COUNT(*) AS n FROM assessment_answers WHERE attempt_id = ?', [at.attempt_id])).n, at.questions.length);
});

test('only the student\'s own running attempt ever starts an engine', async () => {
  const u = await person(db); const other = await person(db);
  const at = await s.assessment.startEvaluation(u.id);
  const answers = await answersFor(at.questions);
  fault();
  await assert.rejects(s.assessment.submitAttempt(other.id, at.attempt_id, answers), (e) => e.statusCode === 404);
  await assert.rejects(s.assessment.submitAttempt(u.id, 999999, answers), (e) => e.statusCode === 404);
  await assert.rejects(s.assessment.submitAttempt(u.id, at.attempt_id, [...answers, { question_id: 999999, response: { task: 'sql_query', sql: 'SELECT 1' } }]), (e) => e.statusCode === 400);
  fault();
  await s.assessment.submitAttempt(u.id, at.attempt_id, answers);
  assert.equal(workersStarted(), 2);
  await assert.rejects(s.assessment.submitAttempt(u.id, at.attempt_id, answers), (e) => e.statusCode === 409);
  assert.equal(workersStarted(), 2, 'a finished attempt was run again');
});

test('a slow engine (2.1 s late each time) still gives full marks, and no row is locked meanwhile', async () => {
  const x = await inClassTest();
  fault({ startDelayMs: 2100 });
  const handIn = s.live.handIn(x.u.id, x.id, x.right);
  await new Promise((r) => setTimeout(r, 1500));
  const conn = await db.getConnection();
  await conn.query('SET SESSION innodb_lock_wait_timeout = 1');
  await conn.beginTransaction();
  await conn.query('SELECT id FROM assessment_attempts WHERE id = ? FOR UPDATE', [x.id]); // waits, and fails, if the hand-in holds it
  await conn.rollback(); conn.release();
  assert.equal((await handIn).result.overall_pct, 100);
});

test('a deadlock runs the transaction again with the SQL results it has', async () => {
  const x = await inClassTest();
  const real = s.pool.getConnection.bind(s.pool);
  let failed = 0;
  mock.method(s.pool, 'getConnection', async () => {
    const conn = await real();
    const execute = conn.execute.bind(conn);
    conn.execute = async (sql, params) => {
      if (/INSERT INTO assessment_answers/.test(sql) && failed < 2) { failed += 1; throw Object.assign(new Error('Deadlock found'), { errno: 1213 }); }
      return execute(sql, params);
    };
    const release = conn.release.bind(conn);
    conn.release = () => { conn.execute = execute; conn.release = release; release(); };
    return conn;
  });
  try {
    assert.equal((await s.live.handIn(x.u.id, x.id, x.right)).result.overall_pct, 100);
  } finally { s.pool.getConnection.mock.restore(); }
  assert.equal(failed, 2); assert.equal(workersStarted(), 3);
});

test('a live answer that cannot be checked is saved, shown as not checked, and checked with the next answer', async () => {
  const x = await inClassTest();
  await report(x, 0, x.right[0].response);
  broken();
  await report(x, 1, x.right[1].response);
  let card = await s.live.buildCard(x.id);
  assert.deepEqual([card.answered, card.live_score.correct, card.live_score.partly, card.live_score.not_checked, card.live_score.points], [2, 1, 0, 1, 1]);
  assert.deepEqual((await saved(x.id))[x.right[1].question_id].response, x.right[1].response);
  const event = card.events.find((e) => e.type === 'answered');
  assert.deepEqual([event.payload.answered, event.payload.running_correct, event.payload.running_unchecked], [2, 1, 1]);
  const { eventText, rightText } = await import('../../frontend/src/pages/admin/liveEvents.js');
  assert.equal(eventText(event), 'Answered Q2 (2/3 answered, 1 fully right, 1 not checked yet so far)');
  assert.equal(rightText(card.live_score.correct, card.live_score.partly, card.live_score.not_checked), '1 fully right, 1 not checked yet');
  fault();
  await report(x, 2, x.right[2].response);
  card = await s.live.buildCard(x.id);
  assert.deepEqual([card.answered, card.live_score.correct, card.live_score.not_checked, card.live_score.pct_of_total], [3, 3, 0, 100]);
});

test('time up with the tab closed: the server\'s hand-in fails, the test stays open, and a later tick hands it in', async () => {
  const x = await inClassTest();
  await sendAll(x);
  await db.query('UPDATE assessment_attempts SET started_at = started_at - INTERVAL 1 HOUR WHERE id = ?', [x.id]);
  broken();
  const errors = mock.method(console, 'error', () => {});
  await s.classTests.tick(); await s.classTests.tick();
  assert.equal(errors.mock.calls.filter((c) => /expire failed/.test(c.arguments[0])).length, 2, 'each tick tries once');
  errors.mock.restore();
  await nothingSaved(x.u, x.id);
  fault();
  await s.classTests.tick();
  assert.deepEqual({ ...await attemptOf(x.id) }, { status: 'completed', score_pct: (await attemptOf(x.id)).score_pct, ended_reason: 'time_up', tab_switches: 0 });
  assert.equal(Number((await attemptOf(x.id)).score_pct), 100);
});

test('the last chance is used while the engine is down: the answers are fixed and the server hands them in later', async () => {
  const x = await inClassTest({ warnings: 0 });
  await report(x, 0, x.right[0].response);
  broken();
  await assert.rejects(s.live.reportAway(x.u, { attemptId: x.id, ms: 5000 }), unavailable);
  assert.equal((await attemptOf(x.id)).status, 'in_progress');
  await assert.rejects(report(x, 1, x.right[1].response), (e) => e.statusCode === 409);
  await assert.rejects(s.live.handIn(x.u.id, x.id, x.right), unavailable); // the page's own hand-in, with more answers
  assert.deepEqual(Object.keys(await saved(x.id)), [String(x.right[0].question_id)], 'an answer given after the test was over was saved');
  fault();
  await s.classTests.tick();
  const row = await attemptOf(x.id);
  assert.deepEqual([row.status, row.ended_reason, Number(row.score_pct)], ['completed', 'left_window', 33.33]);
  assert.ok(s.sent.some((e) => e.event === 'test:ended' && e.payload.attempt_id === x.id && e.payload.reason === 'left_window'), 'the page was not told');
});

test('the student\'s own hand-in after the last chance hands in the saved answers, not the ones the page sends', async () => {
  const x = await inClassTest({ warnings: 0 });
  await report(x, 0, x.right[0].response);
  broken();
  await assert.rejects(s.live.reportAway(x.u, { attemptId: x.id, ms: 5000 }), unavailable);
  fault();
  const { result, ended } = await s.live.handIn(x.u.id, x.id, x.right);
  assert.deepEqual([result.overall_pct, ended], [33.33, true]);
  assert.equal((await attemptOf(x.id)).ended_reason, 'left_window');
});

test('warnings reset by the teacher: the student may answer again', async () => {
  const x = await inClassTest({ warnings: 0 });
  await report(x, 0, x.right[0].response);
  broken();
  await assert.rejects(s.live.reportAway(x.u, { attemptId: x.id, ms: 5000 }), unavailable);
  await s.live.resetWarnings(teacher, x.id);
  fault();
  await s.classTests.tick();
  assert.equal((await attemptOf(x.id)).status, 'in_progress', 'handed in although the teacher gave the chances back');
  await report(x, 1, x.right[1].response);
  assert.equal(Object.keys(await saved(x.id)).length, 2);
});

test('a hand-in that could not be checked replaces the saved answers: a changed one is new, one taken back is empty, marks already given stay', async () => {
  const x = await inClassTest();
  await report(x, 0, x.right[0].response); await report(x, 1, x.right[1].response); await report(x, 2, { task: 'sql_query', sql: 'SELECT 1' });
  broken();
  await assert.rejects(s.live.handIn(x.u.id, x.id, [x.right[0], x.right[2]]), unavailable); // the second one was cleared while offline
  const kept = await saved(x.id); const at = (i) => kept[x.right[i].question_id];
  assert.deepEqual([at(0).response, at(0).right, at(0).marks], [x.right[0].response, 1, 1]);
  assert.deepEqual([at(1).response, at(1).right, at(1).marks], [null, 0, 0]);
  assert.deepEqual([at(2).response, at(2).right, at(2).marks], [x.right[2].response, 0, -1]);
  const card = await s.live.buildCard(x.id);
  assert.deepEqual([card.answered, card.live_score.correct, card.live_score.not_checked], [2, 1, 1]);
});

test('"End test" while the engine is down: the teacher is told, nothing is lost, and pressing it again works', async () => {
  const x = await inClassTest();
  await sendAll(x);
  broken();
  await assert.rejects(s.live.endTest(teacher, x.id), (err) => { assert.match(err.message, /still running.*End test again/); return unavailable(err); });
  await nothingSaved(x.u, x.id);
  assert.equal(Object.keys(await saved(x.id)).length, 3);
  fault();
  const card = await s.live.endTest(teacher, x.id);
  assert.deepEqual([card.status, card.final_score], ['ended', 100]);
});

test('list_sql_timeouts.mjs names the saved answers that got 0 without a result, and changes nothing', async () => {
  const x = await inClassTest();
  await s.live.handIn(x.u.id, x.id, x.right);
  const [first, second, third] = x.right.map((a) => a.question_id);
  const rubric = (got) => JSON.stringify({ steps: [{ label: 'The query runs', ok: false, got }], first_mistake: 1, counted: 0, of: 1 });
  for (const [q, got] of [[first, 'The query took too long.'], [second, 'The query could not be run.'], [third, 'no such column: x']]) {
    await db.query('UPDATE assessment_answers SET partial_score = 0, is_correct = 0, rubric = ? WHERE attempt_id = ? AND question_id = ?', [rubric(got), x.id, q]);
  }
  const rows = async () => JSON.stringify((await db.query('SELECT * FROM assessment_answers ORDER BY attempt_id, question_id'))[0]);
  const before = await rows();
  const r = await s.script('list_sql_timeouts.mjs');
  assert.equal(r.code, 0, r.out);
  assert.match(r.out, new RegExp(`attempt ${x.id} .*question ${first}: took too long: SELECT`));
  assert.match(r.out, new RegExp(`attempt ${x.id} .*question ${second}: could not be run: SELECT`));
  assert.match(r.out, /^2 saved SQL answers without a result\. Nothing was changed\.$/m);
  assert.equal(await rows(), before);
});

test('the same test handed in many times at once runs its SQL once, not once for each request', async () => {
  const x = await inClassTest(); const other = await inClassTest();
  fault({ startDelayMs: 300 });
  const many = Promise.allSettled(Array.from({ length: 12 }, () => s.live.handIn(x.u.id, x.id, x.right)));
  assert.equal((await s.live.handIn(other.u.id, other.id, other.right)).result.overall_pct, 100); // someone else, meanwhile
  const all = await many;
  assert.deepEqual(all.filter((r) => r.status === 'fulfilled').map((r) => r.value.result.overall_pct), [100]);
  assert.ok(all.filter((r) => r.status === 'rejected').every((r) => r.reason.statusCode === 409));
  assert.equal(workersStarted(), 6, 'three for each of the two students');
  // The first cannot be checked: the one behind it is a try of its own, not a copy of the failure.
  const y = await inClassTest();
  fault({ crash: 'start', times: 1 });
  const [p, q] = await Promise.allSettled([s.live.handIn(y.u.id, y.id, y.right), s.live.handIn(y.u.id, y.id, y.right)]);
  assert.equal([p, q].filter((r) => r.status === 'fulfilled').length, 1, `${p.reason?.message} / ${q.reason?.message}`);
  assert.deepEqual([(await attemptOf(y.id)).status, Number((await attemptOf(y.id)).score_pct)], ['completed', 100]);
});

/** Counts a table of the task joined to itself 25 times: it never ends. */
const endless = (q) => { const t = /CREATE TABLE (\w+)/i.exec(q.presentation.schema)[1]; return `SELECT count(*) FROM ${Array.from({ length: 25 }, (_, i) => `${t} t${i}`).join(', ')}`; };

test('three queries that are too expensive, on an engine that starts 1.5 s late: handed in within the 20 seconds, marked 0, and listed', async () => {
  const x = await inClassTest();
  fault({ startDelayMs: 1500 });
  const at = Date.now();
  const { result } = await s.live.handIn(x.u.id, x.id, x.at.questions.map((q) => ({ question_id: q.question_id, response: { task: 'sql_query', sql: endless(q) } })));
  assert.ok(Date.now() - at < 20000, `took ${Date.now() - at} ms`);
  assert.deepEqual([result.overall_pct, (await attemptOf(x.id)).status, workersStarted()], [0, 'completed', 9]);
  const r = await s.script('list_sql_timeouts.mjs');
  assert.equal(r.code, 0, r.out);
  for (const a of x.right) assert.match(r.out, new RegExp(`attempt ${x.id} .*question ${a.question_id}: took too long: SELECT count`));
});

test('the SQL answers of one hand-in are checked together, one check for each question', async () => {
  const x = await inClassTest();
  fault({ startDelayMs: 500 }); resetPeak();
  assert.equal((await s.live.handIn(x.u.id, x.id, x.right)).result.overall_pct, 100);
  assert.deepEqual([workersPeak(), workersStarted()], [3, 3]);
  const y = await inClassTest(); // the same question three times: one check, and the hand-in is refused
  fault();
  await assert.rejects(s.assessment.submitAttempt(y.u.id, y.id, [y.right[0], y.right[0], y.right[0]]), (e) => e.statusCode === 400);
  assert.equal(workersStarted(), 1);
});

test('one answer of three cannot be checked: the reply waits for the others, nothing is saved, and the next hand-in gives one result', async () => {
  const x = await inClassTest();
  fault({ each: [{ crash: 'start' }, { startDelayMs: 900 }, { startDelayMs: 900 }] });
  let left;
  await assert.rejects(s.live.handIn(x.u.id, x.id, x.right).catch((err) => { left = workersAlive(); throw err; }), unavailable);
  assert.deepEqual([left, workersStarted()], [0, 3], 'answered while a worker of this hand-in was running');
  await nothingSaved(x.u, x.id);
  const kept = await saved(x.id);
  for (const a of x.right) assert.deepEqual(kept[a.question_id].response, a.response);
  fault();
  assert.equal((await s.live.handIn(x.u.id, x.id, x.right)).result.overall_pct, 100);
  await assert.rejects(s.live.handIn(x.u.id, x.id, x.right), (e) => e.statusCode === 409);
  assert.equal((await one('SELECT COUNT(*) AS n FROM assessment_answers WHERE attempt_id = ?', [x.id])).n, 3);
});

test('30 students hand in three SQL answers each at the same time: every right answer gets full marks', async () => {
  const all = [];
  for (let i = 0; i < 30; i += 1) all.push(await inClassTest());
  fault(); resetPeak();
  const at = Date.now();
  const got = await Promise.allSettled(all.map((x) => s.live.handIn(x.u.id, x.id, x.right)));
  console.log(`30 students, 90 SQL answers: ${Date.now() - at} ms`);
  assert.deepEqual(got.map((r) => r.value?.result.overall_pct ?? r.reason?.message), all.map(() => 100));
  assert.deepEqual([workersPeak(), workersStarted()], [4, 90], 'at most four workers for the whole server');
});
