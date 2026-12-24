// PHASE1C_STALE_PAGE_FIX.md through the HTTP API: `use_saved`, the questions of a timer's hand-in where the page has nothing
// new. For those the saved answer counts; for everything else, and without the list, what the page sends.
import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { api, fails, ok } from '../lib/client.mjs';
import { allRight, answersFor, closeDb, db, fromJson, student } from '../lib/users.mjs';
import { ask, closeSockets, connect } from '../lib/live.mjs';
import { dbTarget } from '../lib/env.mjs';
import { freePort, services, startApi, stop } from '../lib/services.mjs';
import { fault, faultEnv } from '../lib/sql-faults.mjs';

let broken; // a server of its own whose SQL engine can be stopped
before(async () => {
  const sv = services();
  broken = await startApi({ db: dbTarget(), port: await freePort(), mlUrl: sv.ml, webUrl: sv.web, smtpPort: sv.smtpPort, name: 'api-stale-page', env: faultEnv() });
});
after(async () => { closeSockets(); await stop(broken?.child); await closeDb(); });

/** An evaluation where the other device has saved the first `n` right answers. */
async function worked(n) {
  const u = await student({ cleared: false }); const at = await ok('POST', '/assessments/evaluation/start', { token: u.token });
  const right = await allRight(at.questions); const ids = at.questions.map((q) => q.question_id);
  const sock = await connect(u.token);
  for (const [i, a] of right.slice(0, n).entries()) assert.equal((await ask(sock, 'test:answer', { attemptId: at.attempt_id, questionId: a.question_id, index: i, response: a.response, replaces: [] })).ok, true);
  sock.close();
  return { u, at, right, ids, submit: (body, base) => api('POST', `/assessments/${at.attempt_id}/submit`, { token: u.token, base, body }) };
}
const stateOf = async (at) => {
  const [[a]] = await db().query('SELECT status, correct_count, score_pct FROM assessment_attempts WHERE id = ?', [at.attempt_id]);
  const [rows] = await db().query('SELECT question_id, response FROM test_live_answers WHERE attempt_id = ? ORDER BY question_id', [at.attempt_id]);
  return { ...a, held: rows.map((r) => [r.question_id, fromJson(r.response)]) };
};

test('use_saved with a wrong type or too many entries is refused, and the test keeps running', async () => {
  const x = await worked(2); const was = await stateOf(x.at); const id = x.ids[0];
  for (const bad of ['all', String(id), id, true, {}, { 0: id }, ['a'], [0], [-1], [1.5], [null], [''], [true], [{ id }], [[id]], [id, 'x'], Array(101).fill(id)]) {
    const r = await x.submit({ answers: [], use_saved: bad });
    assert.equal(r.status, 400, `${JSON.stringify(bad).slice(0, 60)}: ${r.text.slice(0, 200)}`); assert.match(r.text, /use_saved/);
  }
  assert.deepEqual(await stateOf(x.at), was);
  for (const none of [null, []]) { // as if it was not there
    const y = await worked(1); const r = await y.submit({ answers: y.right.slice(2, 4), use_saved: none });
    assert.deepEqual([r.status, r.json.data.answered_count], [200, 2], JSON.stringify(none));
  }
});

test('use_saved: the saved answer counts for the questions named, the page\u2019s for all others, and where nothing is saved', async () => {
  const x = await worked(7); const wrong = await answersFor(x.at.questions, () => false);
  // The page shows an old wrong answer to 0 and 1, and one of its own to 8, which the server never got.
  const page = [wrong[0], wrong[1], x.right[8]];
  const r = await x.submit({ answers: page, use_saved: x.ids.filter((id) => id !== x.ids[1]) });
  assert.equal(r.status, 200, r.text);
  assert.deepEqual([r.json.data.answered_count, r.json.data.correct_count], [8, 7], 'question 1: the page has something new there');
  const [rows] = await db().query('SELECT question_id, response, is_correct, time_taken FROM assessment_answers WHERE attempt_id = ? ORDER BY position', [x.at.attempt_id]);
  assert.deepEqual([fromJson(rows[0].response), rows[0].is_correct], [x.right[0].response, 1]);
  assert.deepEqual([fromJson(rows[1].response), rows[1].is_correct], [wrong[1].response, 0]);
  assert.deepEqual([fromJson(rows[8].response), rows[8].time_taken], [x.right[8].response, 30]);
  // The student's own hand-in (no list) is as it always was: what that page shows counts.
  const y = await worked(7); const own = await y.submit({ answers: (await answersFor(y.at.questions, () => false)).slice(0, 7) });
  assert.deepEqual([own.json.data.answered_count, own.json.data.correct_count], [7, 0]);
});

test('use_saved: the same answer keeps the time of the page; a question named twice counts once; one answered twice is refused as always', async () => {
  const x = await worked(7);
  assert.equal((await x.submit({ answers: [x.right[0], x.right[0]], use_saved: x.ids })).status, 400);
  assert.equal((await stateOf(x.at)).status, 'in_progress');
  const r = await x.submit({ answers: [x.right[0]], use_saved: [...x.ids, ...x.ids, x.ids[0]] });
  assert.deepEqual([r.status, r.json.data.answered_count, r.json.data.overall_pct], [200, 7, 63.64], r.text.slice(0, 200));
  const [[first]] = await db().query('SELECT time_taken FROM assessment_answers WHERE attempt_id = ? AND question_id = ?', [x.at.attempt_id, x.ids[0]]);
  assert.equal(first.time_taken, 30);
});

test('use_saved: questions that were not served, and tests and answers of another student, give nothing', async () => {
  const x = await worked(7); const other = await student({ cleared: false });
  await fails('POST', `/assessments/${x.at.attempt_id}/submit`, { token: other.token, body: { answers: [], use_saved: x.ids } }, 404);
  assert.equal((await stateOf(x.at)).status, 'in_progress');
  // Another student's saved answers are never looked at, and a question that is not in this test adds none.
  const at = await ok('POST', '/assessments/evaluation/start', { token: other.token });
  const [[foreign]] = await db().query('SELECT id FROM assessment_questions WHERE is_evaluation = 0 LIMIT 1');
  const mine = (await answersFor(at.questions.slice(0, 1)));
  const r = await ok('POST', `/assessments/${at.attempt_id}/submit`, { token: other.token, body: { answers: mine, use_saved: [...x.ids, foreign.id, 99999999] } });
  assert.deepEqual([r.accepted, r.answered_count, r.total_questions], [false, 1, 11]);
  const [[n]] = await db().query('SELECT COUNT(*) AS n FROM assessment_answers WHERE attempt_id = ?', [at.attempt_id]); assert.equal(n.n, 11);
  const done = await x.submit({ answers: [], use_saved: x.ids }); assert.equal(done.json.data.answered_count, 7, 'and the first student loses nothing');
});

test('use_saved: SQL cannot be checked (503) at the timer\u2019s hand-in: nothing is lost, and the retry hands everything in, once', async () => {
  const x = await worked(9); const was = await stateOf(x.at); assert.ok(x.at.questions.slice(0, 9).some((q) => q.presentation?.task === 'sql_query'));
  fault({ crash: 'start' });
  for (let k = 0; k < 2; k += 1) {
    const r = await x.submit({ answers: [], use_saved: x.ids }, broken.url);
    assert.deepEqual([r.status, r.json.code], [503, 'SQL_GRADING_UNAVAILABLE']); assert.match(r.json.message, /Your answers are saved/);
    assert.deepEqual(await stateOf(x.at), was);
  }
  fault();
  const r = await x.submit({ answers: [], use_saved: x.ids }, broken.url);
  assert.deepEqual([r.status, r.json.data.answered_count, r.json.data.correct_count, r.json.data.overall_pct], [200, 9, 9, 81.82]);
  assert.equal((await x.submit({ answers: [], use_saved: x.ids }, broken.url)).status, 409);
});
