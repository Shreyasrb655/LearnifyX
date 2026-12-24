// PHASE1C_STALE_PAGE_FIX.md on the server: what an old page sends again (`replay`) or hands in when its time is up
// (use_saved) never takes the place of what is saved. Services inside this process (tests/lib/in-process.mjs).
import test, { after, before, beforeEach, mock } from 'node:test';
import assert from 'node:assert/strict';
import { fault, faultsHere, workersStarted } from '../lib/sql-faults.mjs';
import { openServices, person } from '../lib/in-process.mjs';
import { allRight, answersFor, fromJson, useDb } from '../lib/users.mjs';
import { UNSURE, itemMark } from '../../backend/src/tasks/logic/selfReport.js';

faultsHere();
let s; let db; let teacher; let gate;
const many = async (sql, args) => (await db.query(sql, args))[0];
const one = async (sql, args) => (await many(sql, args))[0];
before(async () => {
  s = await openServices('stale'); db = s.db; useDb(db);
  gate = await import('../../backend/src/services/evaluationGate.js');
  teacher = await person(db, { role: 'ADMIN' });
});
after(() => s?.drop());
beforeEach(() => { fault(); mock.restoreAll(); mock.method(console, 'warn', () => {}); });

const isSql = (q) => q.presentation?.task === 'sql_query';
const seated = {
  evaluation: async (u) => s.assessment.startEvaluation(u.id),
  'class test': async (u) => {
    const ct = await s.classTests.createClassTest(teacher, { title: 'Check', subject_id: 410, topic_ids: [43], task_count: 2, duration_minutes: 10, starts_at: new Date().toISOString(), branch: 'ISE', semester: 4 });
    return s.classTests.joinClassTest(u, ct.id);
  },
};
const report = (u, at, q, response, more = {}) => s.live.reportAnswer(u, { attemptId: at.attempt_id, questionId: q.question_id, index: at.questions.indexOf(q), response, ...more });
const row = (at, q) => one('SELECT response, is_correct, partial_score, self_report FROM test_live_answers WHERE attempt_id = ? AND question_id = ?', [at.attempt_id, q.question_id]);
const seen = async (at, q) => { const r = await row(at, q); return r ? [fromJson(r.response), r.self_report] : null; };
const clear = (at) => db.query('DELETE FROM test_live_answers WHERE attempt_id = ?', [at.attempt_id]);
const events = async (at) => (await one("SELECT COUNT(*) AS n FROM test_events WHERE attempt_id = ? AND type = 'answered'", [at.attempt_id])).n;
const REPLAY = { replay: true };

for (const kind of Object.keys(seated)) {
  test(`replay, ${kind}: the same, another, a cleared and a missing answer: nothing that is held is ever replaced`, async () => {
    const u = await person(db); const at = await seated[kind](u); const q = at.questions.find((x) => !isSql(x));
    const [{ response: X }] = await answersFor([q], () => false); const [{ response: Z }] = await answersFor([q]); const [{ response: F }] = await answersFor([q], () => 'fragment');
    const evaluation = kind === 'evaluation';
    const said = { selfReport: UNSURE, replaces: [itemMark(X), itemMark(Z), itemMark(F), UNSURE, 'none'] };
    const sent = [['an answer', X, {}], ['an unfinished one', F, { replaces: said.replaces }], ['an empty one', null, { replaces: said.replaces }], ...(evaluation ? [['"I do not know"', null, said]] : [])];
    const held = [['the right answer', () => report(u, at, q, Z), Z, null], ['an unfinished one', () => report(u, at, q, F), F, null], ['a cleared one', async () => { await report(u, at, q, Z); await report(u, at, q, null, { replaces: [itemMark(Z)] }); }, null, null],
      ...(evaluation ? [['"I do not know"', () => report(u, at, q, null, { selfReport: UNSURE }), null, UNSURE]] : [])];
    for (const [what, response, more] of sent) for (const [there, save, was, self] of held) {
      await clear(at); await save();
      const before_ = [await row(at, q), await events(at)];
      for (let k = 0; k < 3; k += 1) await report(u, at, q, response, { ...more, ...REPLAY });
      assert.deepEqual([await row(at, q), await events(at)], before_, `${what} sent again over ${there}`);
      assert.deepEqual(await seen(at, q), [was, self], there);
    }
    // Nothing is held (the row is gone): then what the page has is all there is.
    for (const [what, response, more] of sent) {
      await clear(at); await report(u, at, q, response, { ...more, ...REPLAY });
      assert.deepEqual(await seen(at, q), [response, more.selfReport ?? null], `${what}, nothing held`);
    }
    // Only `true` says it: anything else is an ordinary answer, as from a page that knows nothing of it.
    for (const no of [undefined, false, 'true', 1, {}]) { await clear(at); await report(u, at, q, Z); await report(u, at, q, X, { replay: no }); assert.deepEqual(await seen(at, q), [X, null], JSON.stringify(no)); }
  });

  test(`replay, ${kind}: two at once, and one at the very moment another device answers`, async () => {
    const u = await person(db); const at = await seated[kind](u); const q = at.questions.find((x) => !isSql(x));
    const [{ response: X }] = await answersFor([q], () => false); const [{ response: Z }] = await answersFor([q]); const [{ response: F }] = await answersFor([q], () => 'fragment');
    await report(u, at, q, Z);
    await Promise.all([report(u, at, q, X, REPLAY), report(u, at, q, F, REPLAY), report(u, at, q, X, REPLAY)]);
    assert.deepEqual(await seen(at, q), [Z, null]);
    for (let k = 0; k < 10; k += 1) { // nothing held: one of the two is saved whole, and nobody gets an error
      await clear(at); await Promise.all([report(u, at, q, X, REPLAY), report(u, at, q, F, REPLAY)]);
      const [r] = await seen(at, q); assert.ok([X, F].some((v) => itemMark(v) === itemMark(r)), `round ${k}`);
    }
    // The other device's answer comes after the replay looked and before it writes: it waits for the replay and stays.
    await clear(at);
    const real = s.pool.getConnection.bind(s.pool); let between = 0; let theirs;
    mock.method(s.pool, 'getConnection', async () => {
      const conn = await real(); const execute = conn.execute.bind(conn);
      mock.method(conn, 'execute', async (sql, args) => {
        if (/^\s*INSERT (IGNORE )?INTO test_live_answers/.test(sql) && !between) { between += 1; theirs = report(u, at, q, Z); await new Promise((r) => setTimeout(r, 150)); }
        return execute(sql, args);
      });
      return conn;
    });
    await report(u, at, q, X, REPLAY); await theirs;
    mock.restoreAll();
    assert.equal(between, 1); assert.deepEqual(await seen(at, q), [Z, null], 'saved between the look and the write');
  });
}

test('replay of an SQL answer that is held but not checked yet: it is checked now, and stays', async () => {
  const u = await person(db); const at = await seated.evaluation(u); const q = at.questions.find(isSql);
  const [{ response: Z }] = await answersFor([q]); const [{ response: X }] = await answersFor([q], () => false);
  fault({ crash: 'start' }); await report(u, at, q, Z);
  assert.equal(Number((await row(at, q)).partial_score), -1);
  fault(); await report(u, at, q, X, REPLAY);
  assert.deepEqual([...await seen(at, q), Number((await row(at, q)).partial_score)], [Z, null, 1]);
  fault(); await report(u, at, q, X, REPLAY); assert.equal(workersStarted(), 0, 'checked once');
});

// ---------- the timer's hand-in ----------

test('use_saved: SQL cannot be checked at the timer\u2019s hand-in: what is saved stays saved, and the next press gives the same result', async () => {
  const u = await person(db); const at = await seated.evaluation(u); const ids = at.questions.map((q) => q.question_id);
  const right = await allRight(at.questions); const [old] = await answersFor([at.questions[0]], () => false);
  for (const [i, a] of right.slice(0, 9).entries()) await report(u, at, at.questions[i], a.response);
  await report(u, at, at.questions[9], null, { selfReport: UNSURE });
  assert.ok(at.questions.slice(0, 9).some(isSql));
  const held = () => many('SELECT question_id, response, self_report FROM test_live_answers WHERE attempt_id = ? ORDER BY question_id', [at.attempt_id]);
  const was = await held();
  fault({ crash: 'start' });
  for (let k = 0; k < 2; k += 1) await assert.rejects(s.live.handIn(u.id, at.attempt_id, [old], ids), (e) => e.code === 'SQL_GRADING_UNAVAILABLE' && /saved/.test(e.message));
  assert.deepEqual(await held(), was); assert.equal((await one('SELECT status FROM assessment_attempts WHERE id = ?', [at.attempt_id])).status, 'in_progress');
  fault();
  const { result } = await s.live.handIn(u.id, at.attempt_id, [old], ids);
  assert.deepEqual([result.correct_count, result.answered_count, result.overall_pct], [9, 9, 81.82]);
});

test('GPT\u2019s case with numbers: 7 right answers from the other device are 63.64%, accepted, whatever the old page sends and however the test ends', async () => {
  const outcome = async (u, at) => {
    const a = await one('SELECT status, ended_reason, correct_count, total_questions, score_pct FROM assessment_attempts WHERE id = ?', [at.attempt_id]);
    const [xp] = await many('SELECT total_xp FROM user_rewards WHERE user_id = ?', [u.id]);
    return { status: a.status, right: a.correct_count, of: a.total_questions, pct: Number(a.score_pct), gate: (await gate.evaluationGateStatus(u.id)).reason, xp: Number(xp.total_xp),
      mastery: (await many('SELECT topic_id, mastery_score, state FROM topic_mastery WHERE user_id = ? ORDER BY topic_id', [u.id])).map((m) => `${m.topic_id}: ${Number(m.mastery_score)} ${m.state}`),
      answered: (await one('SELECT COUNT(*) AS n FROM assessment_answers WHERE attempt_id = ? AND response IS NOT NULL', [at.attempt_id])).n };
  };
  let want = null;
  for (const end of ['End test', 'timer']) for (const back of [0, 1, 2, 3]) {
    const u = await person(db); const at = await seated.evaluation(u); const label = `${end}, back ${back} times`;
    const right = await allRight(at.questions); const old = at.questions[0];
    await report(u, at, old, null, { selfReport: UNSURE, replaces: [] }); await report(u, at, old, null, { replaces: [UNSURE] }); // A
    for (const [i, a] of right.slice(0, 7).entries()) await report(u, at, at.questions[i], a.response, { replaces: ['none'] }); // B
    for (let k = 0; k < back; k += 1) await report(u, at, old, null, { replaces: ['none'], ...REPLAY }); // A comes back
    if (end === 'timer') await s.live.handIn(u.id, at.attempt_id, [], at.questions.map((q) => q.question_id)); else await s.live.endTest(teacher, at.attempt_id);
    const got = await outcome(u, at);
    assert.deepEqual([got.status, got.right, got.of, got.pct, got.gate, got.answered], ['completed', 7, 11, 63.64, 'done', 7], label);
    assert.ok(got.xp > 0); want ??= got; assert.deepEqual(got, want, label);
    await assert.rejects(s.live.handIn(u.id, at.attempt_id, right, at.questions.map((q) => q.question_id)), (e) => e.statusCode === 409); // B's page, a moment later
    assert.deepEqual(await outcome(u, at), want, `${label}: paid once`);
  }
});
