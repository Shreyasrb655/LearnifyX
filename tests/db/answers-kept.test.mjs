// The answers of a running test on the server: never lost, never able to stop a hand-in, and the marks shown to the
// teacher always belong to the answer that is saved. Services inside this process (tests/lib/in-process.mjs).
import test, { after, before, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { openServices, person } from '../lib/in-process.mjs';
import { answersFor, fromJson, useDb } from '../lib/users.mjs';

let s; let db; let teacher;
const one = async (sql, args) => (await db.query(sql, args))[0][0];
before(async () => { s = await openServices('kept'); db = s.db; useDb(db); teacher = await person(db, { role: 'ADMIN' }); });
after(() => s?.drop());
beforeEach(() => { s.sent.length = 0; });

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
  for (const [bad, why] of [[made(4000), /too long/], [{ task: 'normalise', tables: [[{ toString: 1 }]] }, /could not be read/], ['x'.repeat(30000), /too long/]]) {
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
