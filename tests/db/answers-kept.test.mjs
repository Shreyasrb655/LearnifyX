// The answers of a running test on the server: never lost, never able to stop a hand-in, and the marks shown to the
// teacher always belong to the answer that is saved. Services inside this process (tests/lib/in-process.mjs).
import test, { after, before, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { fault, faultsHere, workersStarted } from '../lib/sql-faults.mjs';
import { openServices, person } from '../lib/in-process.mjs';
import { answersFor, fromJson, useDb } from '../lib/users.mjs';

faultsHere();
let s; let db; let teacher;
const one = async (sql, args) => (await db.query(sql, args))[0][0];
before(async () => { s = await openServices('kept'); db = s.db; useDb(db); teacher = await person(db, { role: 'ADMIN' }); });
after(() => s?.drop());
beforeEach(() => { fault(); s.sent.length = 0; });

const attemptOf = (id) => one('SELECT status, score_pct, ended_reason FROM assessment_attempts WHERE id = ?', [id]);
const row = (id, q) => one('SELECT response, is_correct, partial_score FROM test_live_answers WHERE attempt_id = ? AND question_id = ?', [id, q]);
/** A student inside a class test of these topics, as if they had pressed Join. */
async function seated({ subject = 410, topics = [43], tasks = 3, minutes = 10 } = {}) {
  const u = await person(db);
  const ct = await s.classTests.createClassTest(teacher, { title: 'Check', subject_id: subject, topic_ids: topics, task_count: tasks, duration_minutes: minutes, starts_at: new Date().toISOString(), branch: 'ISE', semester: 4, max_warnings: 2 });
  const at = await s.classTests.joinClassTest(u, ct.id);
  return { u, ct, at, id: at.attempt_id, right: await answersFor(at.questions) };
}
const report = (x, i, response) => s.live.reportAnswer(x.u, { attemptId: x.id, questionId: x.right[i].question_id, index: i, response });

// ---------- one answer cannot stop the server ----------
const made = (n) => ({ task: 'normalise', tables: [Array.from({ length: n }, (_, i) => `c${i}`)] });
const quick = async (fn) => { const t = Date.now(); const out = await fn(); assert.ok(Date.now() - t < 2000, `took ${Date.now() - t} ms`); return out; };

test('a table of made-up columns is graded at once, live and in a hand-in, and gets 0', async () => {
  const x = await seated();
  await quick(() => report(x, 0, made(24)));
  assert.deepEqual({ ...await row(x.id, x.right[0].question_id), response: 0 }, { response: 0, is_correct: 0, partial_score: '0.000' });
  const { result } = await quick(() => s.live.handIn(x.u.id, x.id, [{ ...x.right[0], response: made(24) }, x.right[1], x.right[2]]));
  assert.deepEqual([result.correct_count, result.overall_pct], [2, 66.67]);
});

test('an answer that is too long or not readable is refused, and the saved one stays', async () => {
  const x = await seated();
  await report(x, 0, x.right[0].response);
  for (const [bad, why] of [[made(20000), /too long/], [{ task: 'normalise', tables: [[{ toString: 1 }]] }, /could not be read/], ['x'.repeat(150000), /too long/]]) {
    await assert.rejects(report(x, 0, bad), (err) => err.statusCode === 400 && why.test(err.message));
  }
  assert.deepEqual(fromJson((await row(x.id, x.right[0].question_id)).response), x.right[0].response);
});

test('such an answer that is in the database already cannot stop "End test" or the end of the time', async () => {
  for (const finish of ['endTest', 'tick']) {
    const x = await seated();
    await report(x, 1, x.right[1].response);
    await db.query('INSERT INTO test_live_answers (attempt_id, question_id, question_index, response, is_correct, partial_score) VALUES (?, ?, 0, ?, 0, 0)', [x.id, x.right[0].question_id, JSON.stringify(made(5000))]);
    if (finish === 'endTest') await quick(() => s.live.endTest(teacher, x.id));
    else {
      await db.query('UPDATE assessment_attempts SET started_at = started_at - INTERVAL 30 MINUTE WHERE id = ?', [x.id]);
      await db.query('UPDATE class_tests SET starts_at = starts_at - INTERVAL 30 MINUTE WHERE id = ?', [x.ct.id]);
      await quick(() => s.classTests.tick());
    }
    const a = await attemptOf(x.id);
    assert.deepEqual([a.status, Number(a.score_pct)], ['completed', 33.33], finish);
  }
});

// ---------- opening a running test again ----------

test('opening a test again sends the answers the server holds: question and response, nothing about right or wrong', async () => {
  const x = await seated();
  assert.equal(x.at.saved_answers, undefined); // a new test has none
  await report(x, 0, x.right[0].response); await report(x, 1, { task: 'normalise', tables: [['usn']] }); await report(x, 2, x.right[2].response);
  await report(x, 2, null); // cleared again
  const again = await s.classTests.joinClassTest(x.u, x.ct.id);
  assert.equal(again.resumed, true);
  assert.deepEqual(again.saved_answers, [{ question_id: x.right[0].question_id, response: x.right[0].response }, { question_id: x.right[1].question_id, response: { task: 'normalise', tables: [['usn']] } }]);
  const other = await person(db);
  const theirs = await s.classTests.joinClassTest(other, x.ct.id);
  assert.equal(theirs.saved_answers, undefined);
  assert.deepEqual((await s.classTests.joinClassTest(other, x.ct.id)).saved_answers, []);
});

// ---------- saved first, then checked ----------
const sqlTest = () => seated({ topics: [42] });
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const saw = async (x, i) => { const r = await row(x.id, x.right[i].question_id); return r ? [fromJson(r.response)?.sql ?? null, Number(r.is_correct), Number(r.partial_score)] : null; };
const answeredEvents = async (x) => (await db.query("SELECT payload FROM test_events WHERE attempt_id = ? AND type = 'answered' ORDER BY id", [x.id]))[0].map((e) => fromJson(e.payload));

test('an answer is saved before it is checked: a slow check cannot lose it, and End test counts it', async () => {
  const x = await sqlTest(); const { sql } = x.right[0].response;
  fault({ startDelayMs: 1500 });
  let next = false;
  const slow = s.live.reportAnswer(x.u, { attemptId: x.id, questionId: x.right[0].question_id, index: 0, response: x.right[0].response }, () => { next = true; });
  await wait(600);
  assert.deepEqual(await saw(x, 0), [sql, 0, -1]); assert.equal(next, true, 'the next message of the page has to wait');
  const card = await s.live.buildCard(x.id);
  assert.deepEqual([card.answered, card.live_score.correct, card.live_score.not_checked], [1, 0, 1]);
  fault();
  await s.live.endTest(teacher, x.id);
  assert.deepEqual(await attemptOf(x.id), { status: 'completed', score_pct: '33.33', ended_reason: 'admin_ended' });
  await slow;
  assert.equal(await row(x.id, x.right[0].question_id), undefined, 'a row came back after the test ended');
  assert.deepEqual(await answeredEvents(x), []);
});

test('the older of two answers never wins, and its marks never land on the newer one', async () => {
  for (const [older, newer, marks] of [['SELECT 1', 'right', [1, 1]], ['right', 'SELECT 1', [0, 0]]]) {
    const x = await sqlTest();
    const response = (q) => (q === 'right' ? x.right[0].response : { task: 'sql_query', sql: q });
    fault({ startDelayMs: 900, times: 1 }); // only the check of the older answer is slow
    const first = report(x, 0, response(older));
    await wait(300);
    await Promise.all([first, report(x, 0, response(newer))]);
    assert.deepEqual(await saw(x, 0), [response(newer).sql, ...marks], `${older} then ${newer}`);
    const last = (await answeredEvents(x)).at(-1);
    assert.deepEqual([last.answered, last.running_correct, last.running_unchecked], [1, marks[0], undefined]);
  }
});

test('typing in an SQL answer runs one check at a time, and the last text gets its marks', async () => {
  const x = await sqlTest(); const { sql } = x.right[0].response;
  fault({ startDelayMs: 300 });
  const all = [];
  for (let i = 4; i >= 0; i -= 1) { all.push(report(x, 0, { task: 'sql_query', sql: sql.slice(0, sql.length - i) })); await wait(40); }
  await Promise.all(all);
  assert.deepEqual(await saw(x, 0), [sql, 1, 1]);
  assert.ok(workersStarted() <= 6, `${workersStarted()} engines for five versions of one answer`);
});

test('the same answers sent again after a lost connection change nothing and run nothing', async () => {
  const x = await sqlTest();
  for (const i of [0, 1]) await report(x, i, x.right[i].response);
  await report(x, 2, { task: 'sql_query', sql: 'SELECT 1' }); await report(x, 2, null);
  const before = [await answeredEvents(x), (await db.query('SELECT * FROM test_live_answers WHERE attempt_id = ?', [x.id]))[0]];
  fault();
  for (const i of [0, 1]) await report(x, i, { sql: x.right[i].response.sql, task: 'sql_query' }); // the keys in another order
  await report(x, 2, null);
  assert.deepEqual([await answeredEvents(x), (await db.query('SELECT * FROM test_live_answers WHERE attempt_id = ?', [x.id]))[0]], before);
  assert.equal(workersStarted(), 0);
});

test('a check that ends after the student moved on does not put the teacher\u2019s "task x of n" back', async () => {
  const x = await sqlTest();
  fault({ startDelayMs: 700 });
  const slow = report(x, 0, x.right[0].response);
  await wait(250);
  await s.live.reportPosition(x.u, { attemptId: x.id, index: 2 });
  await slow;
  const card = await s.live.buildCard(x.id);
  assert.deepEqual([card.question.index, card.live_score.correct, (await answeredEvents(x)).at(-1).index], [2, 1, 0]);
  await report(x, 1, x.right[1].response);
  assert.equal((await s.live.buildCard(x.id)).question.index, 1);
});

// ---------- nothing that happens around a test can lock it ----------

test('an unreadable answer from an older version cannot stop End test, and is not sent back to the page', async () => {
  const x = await seated();
  await report(x, 1, x.right[1].response);
  await db.query('INSERT INTO test_live_answers (attempt_id, question_id, question_index, response, is_correct, partial_score) VALUES (?, ?, 0, ?, 0, 0), (?, ?, 2, ?, 0, 0)',
    [x.id, x.right[0].question_id, JSON.stringify({ task: 'normalise', tables: [[{ toString: 1 }]] }), x.id, x.right[2].question_id, JSON.stringify(made(20000))]);
  const again = await s.classTests.joinClassTest(x.u, x.ct.id);
  assert.deepEqual(again.saved_answers, [{ question_id: x.right[1].question_id, response: x.right[1].response }]);
  await s.live.endTest(teacher, x.id);
  const a = await attemptOf(x.id);
  assert.deepEqual([a.status, Number(a.score_pct)], ['completed', 33.33]);
});

test('a question removed while the test runs: the student, the teacher and the end of the time can still hand it in', async () => {
  for (const finish of ['student', 'endTest', 'tick']) {
    const x = await seated();
    for (const i of [0, 1, 2]) await report(x, i, x.right[i].response);
    // As when its topic is deleted: the question is gone, the page and the saved answers still have it.
    const [[copy]] = await db.query('SELECT * FROM assessment_questions WHERE id = ?', [x.right[2].question_id]);
    await db.query('DELETE FROM assessment_answers WHERE question_id = ?', [copy.id]);
    await db.query('DELETE FROM assessment_questions WHERE id = ?', [copy.id]);
    try {
      if (finish === 'student') await s.live.handIn(x.u.id, x.id, x.right);
      else if (finish === 'endTest') await s.live.endTest(teacher, x.id);
      else {
        await db.query('UPDATE assessment_attempts SET started_at = started_at - INTERVAL 30 MINUTE WHERE id = ?', [x.id]);
        await db.query('UPDATE class_tests SET starts_at = starts_at - INTERVAL 30 MINUTE WHERE id = ?', [x.ct.id]);
        await s.classTests.tick();
      }
      const a = await one('SELECT status, score_pct, correct_count, total_questions FROM assessment_attempts WHERE id = ?', [x.id]);
      assert.deepEqual([a.status, Number(a.score_pct), a.correct_count, a.total_questions], ['completed', 100, 2, 2], finish);
      const seen = await s.assessment.getAttemptResult(x.u.id, x.id);
      assert.deepEqual([seen.overall_pct, seen.correct_count, seen.total_questions], [100, 2, 2], finish);
    } finally {
      const cols = Object.keys(copy); // TiDB gives the JSON columns back as objects, MariaDB as text
      const back = Object.values(copy).map((v) => (v && typeof v === 'object' && !(v instanceof Date) ? JSON.stringify(v) : v));
      await db.query(`INSERT INTO assessment_questions (${cols.map((c) => `\`${c}\``).join(', ')}) VALUES (?)`, [back]);
    }
  }
  // An answer for a question the test never had is still refused.
  const x = await seated();
  await assert.rejects(s.live.handIn(x.u.id, x.id, [...x.right, { question_id: 999999, response: 'A' }]), /not served/);
});

test('"starting now" is never sent before the test can be joined', async () => {
  const u = await person(db);
  const starts = new Date(Math.ceil((Date.now() + 1500) / 1000) * 1000);
  const ct = await s.classTests.createClassTest(teacher, { title: 'On time', subject_id: 410, topic_ids: [43], task_count: 2, duration_minutes: 10, starts_at: starts.toISOString(), branch: 'ISE', semester: 4, max_warnings: 2 });
  const told = () => one('SELECT start_notified_at FROM class_tests WHERE id = ?', [ct.id]).then((r) => r.start_notified_at);
  await wait(starts.getTime() - Date.now() - 450);
  await s.classTests.tick(); // 0.45 s early: a database that rounds the time to seconds would call this "now"
  if (Date.now() < starts.getTime()) assert.equal(await told(), null);
  await wait(Math.max(0, starts.getTime() - Date.now()) + 5);
  await s.classTests.tick();
  assert.ok(await told());
  assert.equal((await s.classTests.joinClassTest(u, ct.id)).status, 'in_progress');
});
