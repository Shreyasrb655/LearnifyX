// Two things at the same moment for one test: the student hands in while the teacher ends it, while its time runs out,
// or twice; a start tapped twice; a hand-in sent again because the reply was lost. One attempt, one saved score, paid
// once, and everybody can read the same result afterwards. Services inside this process (tests/lib/in-process.mjs).
import test, { after, before, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { isDeepStrictEqual } from 'node:util';
import { openServices, person } from '../lib/in-process.mjs';
import { allRight, fromJson, useDb } from '../lib/users.mjs';

let s; let db; let teacher;
const one = async (sql, args) => (await db.query(sql, args))[0][0];
before(async () => { s = await openServices('races'); db = s.db; useDb(db); teacher = await person(db, { role: 'ADMIN' }); });
after(() => s?.drop());
beforeEach(() => { s.sent.length = 0; });

const ROUNDS = 6;
const START = {
  topic: (u) => s.assessment.startTopicTest(u.id, 45),
  evaluation: (u) => s.assessment.startEvaluation(u.id),
  class_test: async (u) => {
    const ct = await s.classTests.createClassTest(teacher, { title: 'Race', subject_id: 411, topic_ids: [45], task_count: 3, duration_minutes: 10, starts_at: new Date().toISOString(), branch: 'ISE', semester: 4, max_warnings: 0 });
    return Object.assign(await s.classTests.joinClassTest(u, ct.id), { ct: ct.id });
  },
};
/** A student in a test of this kind, all answers right on the page; the server holds them too, one of them older and wrong. */
async function seated(kind) {
  const u = await person(db); const at = await START[kind](u); const id = at.attempt_id;
  const right = await allRight(at.questions);
  await Promise.all(right.map((a, i) => s.live.reportAnswer(u, { attemptId: id, questionId: a.question_id, index: i, response: a.response })));
  return { u, at, id, right, kind };
}
const timeIsUp = async (x) => {
  await db.query('UPDATE assessment_attempts SET started_at = started_at - INTERVAL 30 MINUTE WHERE id = ?', [x.id]);
  if (x.at.ct) await db.query('UPDATE class_tests SET starts_at = starts_at - INTERVAL 30 MINUTE WHERE id = ?', [x.at.ct]);
};
const settle = async (...jobs) => (await Promise.allSettled(jobs.map((j) => j()))).map((r) => (r.status === 'fulfilled' ? { ok: r.value } : { err: r.reason }));

/** What must be true of a finished test, however it was finished. */
async function finishedOnce(x, what) {
  const a = await one('SELECT status, score_pct, correct_count, total_questions, ended_reason, ended_by FROM assessment_attempts WHERE id = ?', [x.id]);
  assert.equal(a.status, 'completed', what);
  const rows = (await db.query('SELECT question_id, partial_score FROM assessment_answers WHERE attempt_id = ?', [x.id]))[0];
  assert.equal(rows.length, x.right.length, `${what}: one row for each question`);
  assert.equal(new Set(rows.map((r) => r.question_id)).size, rows.length);
  const pct = Number(a.score_pct);
  const mine = await s.assessment.getAttemptResult(x.u.id, x.id); // what the page shows after a 409, a reload or "ended by the teacher"
  const card = await s.live.buildCard(x.id);
  assert.deepEqual([mine.overall_pct, mine.correct_count, card.final_score], [pct, a.correct_count, pct], what);
  const m = (await db.query('SELECT attempts_count FROM topic_mastery WHERE user_id = ? AND attempts_count > 0', [x.u.id]))[0];
  assert.ok(m.every((r) => r.attempts_count === 1), `${what}: counted more than once`);
  assert.equal(m.length > 0, x.kind !== 'class_test', what);
  const [paid] = await db.query('SELECT total_xp FROM user_rewards WHERE user_id = ?', [x.u.id]);
  assert.equal(paid.length ? Number(paid[0].total_xp) : 0, x.kind === 'class_test' ? 0 : await fullPay(x.kind), `${what}: paid once`);
  assert.equal((await one('SELECT COUNT(*) AS n FROM test_live_answers WHERE attempt_id = ?', [x.id])).n, 0, `${what}: nothing left behind`);
  return { ...a, pct };
}
const pay = {};
/** What one hand-in with everything right pays, measured once on a quiet student. */
async function fullPay(kind) {
  if (!pay[kind]) {
    const u = await person(db); const at = await START[kind](u);
    await s.live.handIn(u.id, at.attempt_id, await allRight(at.questions));
    pay[kind] = Number((await one('SELECT total_xp FROM user_rewards WHERE user_id = ?', [u.id])).total_xp);
    assert.ok(pay[kind] > 0);
  }
  return pay[kind];
}

for (const kind of ['topic', 'evaluation', 'class_test']) {
  test(`${kind}: the student hands in at the moment the teacher ends it: one of them wins, the other is told, one score`, async () => {
    for (let i = 0; i < ROUNDS; i += 1) {
      const x = await seated(kind);
      const wait = (ms) => new Promise((r) => setTimeout(r, ms));
      const [hand, end] = await settle(async () => { await wait((i % 3) * 4); return s.live.handIn(x.u.id, x.id, x.right); }, async () => { await wait(((i + 1) % 3) * 4); return s.live.endTest(teacher, x.id); });
      if (hand.ok) await s.live.onSubmitted(x.id, hand.ok.result);
      assert.equal([hand, end].filter((r) => r.ok).length, 1, `${hand.err?.message} / ${end.err?.message}`);
      assert.equal((hand.err ?? end.err).statusCode, 409);
      const a = await finishedOnce(x, `${kind}, round ${i}`);
      assert.equal(a.pct, 100); assert.equal(a.ended_by !== null, Boolean(end.ok));
    }
  });

  test(`${kind}: handed in twice at once, and again later because the reply was lost: one result, the same one each time`, async () => {
    for (let i = 0; i < ROUNDS; i += 1) {
      const x = await seated(kind);
      const [p, q] = await settle(() => s.live.handIn(x.u.id, x.id, x.right), () => s.live.handIn(x.u.id, x.id, x.right.slice(1)));
      const won = p.ok ?? q.ok;
      assert.equal([p, q].filter((r) => r.ok).length, 1); assert.equal((p.err ?? q.err).statusCode, 409);
      await s.live.onSubmitted(x.id, won.result);
      await assert.rejects(s.live.handIn(x.u.id, x.id, x.right), (err) => err.statusCode === 409);
      const stored = await s.assessment.getAttemptResult(x.u.id, x.id);
      for (const f of ['attempt_id', 'kind', 'overall_pct', 'correct_count', 'total_questions']) assert.equal(stored[f], won.result[f], f);
      assert.deepEqual(stored.topics.map((t) => [t.topic_id, t.score, t.answered, t.correct]), won.result.topics.map((t) => [t.topic_id, t.score, t.answered, t.correct]));
      if (won === p.ok) await finishedOnce(x, `${kind}, round ${i}`);
    }
  });

  test(`${kind}: started twice at the same moment: one attempt, the same questions`, async () => {
    for (let i = 0; i < ROUNDS; i += 1) {
      const u = await person(db);
      let start = () => START[kind](u);
      if (kind === 'class_test') { const first = await START[kind](await person(db)); start = () => s.classTests.joinClassTest(u, first.ct); }
      const all = await Promise.all([start(), start(), start()]);
      assert.equal(new Set(all.map((x) => x.attempt_id)).size, 1);
      assert.equal(new Set(all.map((x) => JSON.stringify(x.questions.map((q) => q.question_id)))).size, 1);
      assert.equal((await one('SELECT COUNT(*) AS n FROM assessment_attempts WHERE user_id = ?', [u.id])).n, 1);
    }
  });
}

test('class test: the time runs out on the server at the moment the page hands in: one score, and no error for the student', async () => {
  for (let i = 0; i < ROUNDS; i += 1) {
    const x = await seated('class_test'); await timeIsUp(x);
    const [hand, tick] = await settle(() => s.live.handIn(x.u.id, x.id, x.right), () => s.classTests.tick(), () => s.classTests.tick());
    assert.equal(tick.err, undefined);
    if (hand.ok) await s.live.onSubmitted(x.id, hand.ok.result); else assert.equal(hand.err.statusCode, 409);
    const a = await finishedOnce(x, `round ${i}`);
    assert.equal(a.pct, 100); assert.equal(a.ended_reason, hand.ok ? null : 'time_up');
    await s.classTests.tick(); // a later tick finds nothing to do
    assert.equal((await finishedOnce(x, `round ${i}, later`)).pct, 100);
  }
});

test('class test: the last chance to leave the window is used at the moment the page hands in, and by two tabs at once', async () => {
  for (let i = 0; i < ROUNDS; i += 1) {
    const x = await seated('class_test');
    const away = () => s.live.reportAway(x.u, { attemptId: x.id, ms: 60000 });
    const hand = async () => { const { result, ended } = await s.live.handIn(x.u.id, x.id, x.right); if (!ended) await s.live.onSubmitted(x.id, result); }; // as the controller does
    const jobs = i % 2 ? [away, away] : [away, hand];
    const done = await settle(...jobs);
    assert.deepEqual(done.filter((r) => r.err && r.err.statusCode !== 409).map((r) => r.err.message), []);
    assert.equal((await finishedOnce(x, `round ${i}`)).pct, 100);
  }
});

test('an answer that arrives while the test is being ended is counted when it was confirmed, else refused, and never opens it again', async () => {
  for (let i = 0; i < ROUNDS; i += 1) {
    const x = await seated('class_test');
    const wrong = { task: x.right[0].response.task, actions: ['Suck'], expand: ['ZZ'], path: [] };
    const [answer, end] = await settle(() => s.live.reportAnswer(x.u, { attemptId: x.id, questionId: x.right[0].question_id, index: 0, response: wrong }), () => s.live.endTest(teacher, x.id));
    assert.equal(end.err, undefined); if (answer.err) assert.equal(answer.err.statusCode, 409);
    const a = await one('SELECT status, score_pct FROM assessment_attempts WHERE id = ?', [x.id]);
    const stored = fromJson((await one('SELECT response FROM assessment_answers WHERE attempt_id = ? AND question_id = ?', [x.id, x.right[0].question_id])).response);
    assert.equal(a.status, 'completed');
    // The saved score belongs to the saved answer, whichever of the two it is. (TiDB gives the keys of an answer back in its own order.)
    if (answer.err) { assert.ok(isDeepStrictEqual(stored, x.right[0].response)); assert.equal(Number(a.score_pct), 100); } else { assert.deepEqual(stored, wrong); assert.ok(Number(a.score_pct) < 100); }
    await assert.rejects(s.live.reportAnswer(x.u, { attemptId: x.id, questionId: x.right[0].question_id, index: 0, response: x.right[0].response }), (e) => e.statusCode === 409); // the page sends it again: refused
    assert.equal(Number((await one('SELECT score_pct FROM assessment_attempts WHERE id = ?', [x.id])).score_pct), Number(a.score_pct));
  }
});
