// A slow or broken server must never give a right SQL answer zero. Starting the engine has its own limit, the
// student's query has its own 2 seconds, and when neither can say whether the answer is right the grader throws
// SQL_GRADING_UNAVAILABLE instead of a mark. The faults come from tests/lib/sql-faults.mjs, outside the app.
import '../lib/unit-env.mjs';
import test, { afterEach, beforeEach, mock } from 'node:test';
import assert from 'node:assert/strict';
import { fault, faultsHere, workersAlive, workersStarted } from '../lib/sql-faults.mjs';

faultsHere();
const { TASKS } = await import('../../backend/src/tasks/bank.js');
const { computeKey, gradeTask, toPresentation } = await import('../../backend/src/tasks/index.js');
const { gradeSql, runQuery } = await import('../../backend/src/tasks/sqlRunner.js');

const SQL_TASKS = TASKS.filter((t) => t.kind === 'sql_query');
const e1 = SQL_TASKS.find((t) => t.id === 'sql-e1');
const answer = (sql) => ({ task: 'sql_query', sql });
const endless = `SELECT count(*) FROM ${Array.from({ length: 12 }, (_, i) => `students s${i}, marks m${i}`).join(', ')}`;
const unavailable = (err) => {
  assert.equal(err.code, 'SQL_GRADING_UNAVAILABLE'); assert.equal(err.statusCode, 503);
  assert.match(err.message, /couldn't finish checking your answer.*try again/i);
  return true;
};
const keys = new Map();
fault();
for (const t of SQL_TASKS) keys.set(t.id, await computeKey('sql_query', t.spec, t));
const key = keys.get('sql-e1');
const quiet = mock.method(console, 'warn', () => {}); // the server's own note about an answer it could not check
const timersNow = () => process.getActiveResourcesInfo().filter((r) => r === 'Timeout').length;
let timersBefore = 0;
beforeEach(() => { fault(); quiet.mock.resetCalls(); timersBefore = timersNow(); });
afterEach(async () => { // after every case: no worker, timer or place in the queue is left
  assert.equal(workersAlive(), 0, 'a worker is still running');
  assert.ok(timersNow() <= timersBefore, `${timersNow()} timers are running, ${timersBefore} before`);
  fault({ startDelayMs: 400 }); // all four places are free: four queries start at once
  const four = Array.from({ length: 4 }, () => runQuery(e1.spec.schema, 'SELECT 1'));
  await new Promise((r) => setTimeout(r, 0));
  const together = workersAlive();
  await Promise.all(four);
  assert.equal(together, 4, 'a place was not given back');
});

test('an engine that starts 2.1 seconds late: every SQL task still gives its right answer full marks', async () => {
  fault({ startDelayMs: 2100 });
  assert.equal(SQL_TASKS.length, 5);
  const got = await Promise.all(SQL_TASKS.map((t) => gradeTask(toPresentation(t.kind, t.spec), keys.get(t.id), answer(t.reference))));
  assert.deepEqual(got.map((g) => [g.is_correct, g.partial_score]), SQL_TASKS.map(() => [true, 1]));
});

test('an engine that does not start in time, or crashes while starting, is never a mark', async () => {
  fault({ startDelayMs: 1500 });
  await assert.rejects(gradeSql(e1.spec, key, answer(e1.reference), { startMs: 200 }), unavailable);
  for (const crash of ['start', 'start-exit']) {
    fault({ crash });
    await assert.rejects(gradeSql(e1.spec, key, answer(e1.reference)), unavailable, crash);
  }
  assert.equal(quiet.mock.callCount(), 3);
  assert.ok(quiet.mock.calls.every((c) => !String(c.arguments[0]).includes('students')), 'the log holds an answer');
});

test('a worker that dies while a right query runs: checked again and right; when all of them die: not a mark', async () => {
  fault({ crash: 'run', times: 1 });
  const g = await gradeSql(e1.spec, key, answer(e1.reference));
  assert.deepEqual([g.is_correct, g.partial_score], [true, 1]);
  fault({ crash: 'run' });
  await assert.rejects(gradeSql(e1.spec, key, answer(e1.reference)), unavailable);
});

test('a query that brings its worker down every time is the query\'s fault: 0, and the test can still be handed in', async () => {
  // worker 0: the student's query, 1: the task's own query (fine), 2: the student's query again
  fault({ crash: 'run', only: [0, 2] });
  const g = await gradeSql(e1.spec, key, answer(e1.reference));
  assert.deepEqual([g.partial_score, g.rubric.steps[0].got], [0, 'The query could not be run.']);
  assert.equal(workersStarted(), 3);
});

test('a server too slow to run even the task\'s own query in time: not a mark', async () => {
  fault({ runDelayMs: 700 });
  await assert.rejects(gradeSql(e1.spec, key, answer(e1.reference), { timeoutMs: 400 }), unavailable);
  assert.equal(workersStarted(), 2, 'one control run, no more');
});

test('a server on which the task\'s own query barely finishes blames nobody', async () => {
  fault({ runDelayMs: 700 }); // within the limit of 1 s, but not by a clear margin
  await assert.rejects(gradeSql(e1.spec, key, answer(endless), { timeoutMs: 1000 }), unavailable);
});

test('a query that is really too expensive is still 0, found out with one control run and one second try', async () => {
  const at = Date.now();
  const g = await gradeSql(e1.spec, key, answer(endless));
  assert.deepEqual([g.is_correct, g.partial_score, g.rubric.steps[0].got], [false, 0, 'The query took too long.']);
  assert.equal(workersStarted(), 3); // was 2: a query that timed out now gets its second try
  assert.ok(Date.now() - at >= 4000, 'the student\'s query did not get its full 2 seconds, twice');
});

test('refused, broken and wrong queries are marked as before, with one worker at most', async () => {
  for (const [sql, error] of [['', 'Write a query first.'], ['DROP TABLE students', 'Only SELECT queries can be run here.'], ['SELECT 1; SELECT 2', 'Run one statement at a time.']]) {
    const g = await gradeSql(e1.spec, key, answer(sql));
    assert.deepEqual([g.partial_score, g.rubric.steps[0].got], [0, error]);
  }
  assert.equal(workersStarted(), 0);
  assert.match((await gradeSql(e1.spec, key, answer('SELECT nope FROM students'))).rubric.steps[0].got, /no such column/);
  assert.equal((await gradeSql(e1.spec, key, answer('SELECT usn, name FROM students'))).partial_score, 0);
  assert.equal(workersStarted(), 2);
});

test('the whole time a hand-in may take holds while waiting, starting and running, and the place in the queue is given up', async () => {
  fault({ startDelayMs: 1200 });
  const busy = Array.from({ length: 4 }, () => runQuery(e1.spec.schema, 'SELECT 1')); // every worker place is taken
  const at = Date.now();
  await assert.rejects(gradeSql(e1.spec, key, answer(e1.reference), { deadline: at + 300 }), unavailable);
  assert.ok(Date.now() - at < 1000, `waited ${Date.now() - at} ms`);
  await Promise.all(busy);
  fault({ startDelayMs: 1200 });
  const later = Date.now();
  await assert.rejects(gradeSql(e1.spec, key, answer(e1.reference), { deadline: later + 300 }), unavailable);
  assert.ok(Date.now() - later < 1100, `took ${Date.now() - later} ms`);
  await assert.rejects(gradeSql(e1.spec, key, answer(e1.reference), { deadline: Date.now() - 1 }), unavailable);
});

test('after any number of failures the engine works again and nothing is left running', async () => {
  const timers = () => process.getActiveResourcesInfo().filter((r) => r === 'Timeout').length;
  const before = timers();
  fault({ crash: 'start', times: 6 });
  const bad = await Promise.allSettled(Array.from({ length: 6 }, () => gradeSql(e1.spec, key, answer(e1.reference))));
  assert.ok(bad.every((r) => r.status === 'rejected'));
  const good = await Promise.all(Array.from({ length: 12 }, () => gradeSql(e1.spec, key, answer(e1.reference))));
  assert.ok(good.every((g) => g.is_correct));
  assert.ok(timers() <= before, `${timers()} timers are running, ${before} before`);
});

test('an engine that failed to load once is loaded again for the next answer', async () => {
  const fresh = await import('../../backend/src/tasks/sqlRunner.js?fresh');
  const load = mock.method(WebAssembly, 'compile', async () => { throw new Error('not enough memory'); }, { times: 1 });
  await assert.rejects(fresh.gradeSql(e1.spec, key, answer(e1.reference)), (e) => e.code === 'SQL_GRADING_UNAVAILABLE');
  assert.equal((await fresh.gradeSql(e1.spec, key, answer(e1.reference))).is_correct, true);
  load.mock.restore();
});

const late = { runDelayMs: 2100 }; const dies = { crash: 'run' };

test('one slow moment (2.1 s) while a right query runs: tried again, full marks, on every SQL task', async () => {
  for (const t of SQL_TASKS) {
    fault({ each: [late] });
    const g = await gradeSql(t.spec, keys.get(t.id), answer(t.reference));
    assert.deepEqual([t.id, g.is_correct, g.partial_score, workersStarted()], [t.id, true, 1, 3]);
  }
});

test('the second try decides: the same marks a wrong or broken query gets at once', async () => {
  for (const sql of ['SELECT usn, name FROM students', 'SELECT nope FROM students']) {
    fault();
    const atOnce = await gradeSql(e1.spec, key, answer(sql));
    for (const first of [late, dies]) {
      fault({ each: [first] });
      assert.deepEqual(await gradeSql(e1.spec, key, answer(sql)), atOnce);
      assert.equal(workersStarted(), 3);
    }
  }
});

test('the task\'s own query fails after a timeout or a crash: not a mark, and no second try', async () => {
  for (const each of [[late, late], [late, dies], [dies, late], [dies, dies]]) {
    fault({ each });
    await assert.rejects(gradeSql(e1.spec, key, answer(e1.reference)), unavailable);
    assert.equal(workersStarted(), 2);
  }
  fault({ each: [late] }); // an error of its own is a failure too, such as an engine out of memory
  await assert.rejects(gradeSql(e1.spec, { ...key, sql: 'SELECT nope FROM students' }, answer(e1.reference)), unavailable);
  assert.equal(workersStarted(), 2);
});

test('the same failure twice around a good run of the task\'s own query: 0, as before', async () => {
  for (const [f, got] of [[late, 'The query took too long.'], [dies, 'The query could not be run.']]) {
    fault({ each: [f, {}, f] });
    const g = await gradeSql(e1.spec, key, answer(e1.reference));
    assert.deepEqual([g.is_correct, g.partial_score, g.rubric.steps[0].got, workersStarted()], [false, 0, got, 3]);
  }
});

test('a timeout and a crash, in either order, prove nothing about the query: not a mark, and no third try', async () => {
  for (const each of [[late, {}, dies], [dies, {}, late]]) {
    fault({ each });
    await assert.rejects(gradeSql(e1.spec, key, answer(e1.reference)), unavailable);
    assert.equal(workersStarted(), 3);
  }
  fault({ each: [late, {}, { crash: 'start' }] });
  await assert.rejects(gradeSql(e1.spec, key, answer(e1.reference)), unavailable);
});

test('the time of the hand-in runs out during the second try, starting or running: not a mark', async () => {
  for (const second of [{ startDelayMs: 4000 }, { runDelayMs: 4000 }]) {
    fault({ each: [{ runDelayMs: 4000 }, {}, second] });
    const at = Date.now();
    await assert.rejects(gradeSql(e1.spec, key, answer(e1.reference), { timeoutMs: 1500, deadline: at + 2900 }), unavailable);
    assert.equal(workersStarted(), 3, 'it did not get as far as the second try');
    assert.ok(Date.now() - at < 3800, `took ${Date.now() - at} ms`);
  }
});
