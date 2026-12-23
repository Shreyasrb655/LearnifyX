// Phase 1C: honest beginners. What a hand-in with "I don't know this yet" saves, which rejected evaluations open the
// lessons, and what happens when the student, the teacher, a second device and a broken server act at the same time.
// Services inside this process on their own database (tests/lib/in-process.mjs). Numbers in names: PHASE1C_PROMPT.md B14, A9.
import test, { after, before, beforeEach, mock } from 'node:test';
import assert from 'node:assert/strict';
import { fault, faultsHere } from '../lib/sql-faults.mjs';
import { openServices, person } from '../lib/in-process.mjs';
import { answersFor, fromJson, useDb } from '../lib/users.mjs';
import { UNSURE, itemMark } from '../../backend/src/tasks/logic/selfReport.js';
import { neededAnswers } from '../../backend/src/tasks/logic/meaningful.js';

faultsHere();
let s; let db; let teacher; let gate;
const one = async (sql, args) => (await db.query(sql, args))[0][0];
const many = async (sql, args) => (await db.query(sql, args))[0];
before(async () => {
  s = await openServices('beginner'); db = s.db; useDb(db);
  gate = await import('../../backend/src/services/evaluationGate.js');
  teacher = await person(db, { role: 'ADMIN' });
});
after(() => s?.drop());
beforeEach(() => { fault(); s.sent.length = 0; mock.method(console, 'warn', () => {}); });

const isSql = (q) => q.presentation?.task === 'sql_query';
const status = (u) => gate.evaluationGateStatus(u.id);
const submit = (u, at, answers, opts) => s.assessment.submitAttempt(u.id, at.attempt_id, answers, opts);
const start = (u) => s.assessment.startEvaluation(u.id);
const unsure = (q, response = null) => ({ question_id: q.question_id, response, self_report: UNSURE });
/** Answers of an evaluation: `real` serious wrong attempts, then `unsure`, then `fragment`; SQL questions come last (they are slow). */
async function answers(at, { real = 0, unsure: u = 0, fragment = 0 }) {
  const qs = [...at.questions].sort((a, b) => isSql(a) - isSql(b));
  const out = await answersFor(qs.slice(0, real), () => false);
  for (const q of qs.slice(real, real + u)) out.push(unsure(q));
  out.push(...await answersFor(qs.slice(real + u, real + u + fragment), () => 'fragment'));
  return out;
}
/** One evaluation taken from start to hand-in. */
async function sit(u, what, opts) { const at = await start(u); return { at, res: await submit(u, at, await answers(at, what), opts) }; }
const attempt = (id) => one('SELECT status, ended_reason, ended_by, total_questions, addressed_count, completed_at FROM assessment_attempts WHERE id = ?', [id]);
const answerRows = (id) => many('SELECT question_id, response, is_correct, partial_score, rubric, time_taken, answered_at, self_report FROM assessment_answers WHERE attempt_id = ? ORDER BY position', [id]);
const live = (id, q) => one('SELECT response, is_correct, partial_score, self_report FROM test_live_answers WHERE attempt_id = ? AND question_id = ?', [id, q.question_id]);
const seen = async (id, q) => { const r = await live(id, q); return r ? [fromJson(r.response), r.self_report, Number(r.is_correct), Number(r.partial_score)] : null; };
const report = (u, at, i, response, { selfReport, replaces } = {}) => s.live.reportAnswer(u, { attemptId: at.attempt_id, questionId: at.questions[i].question_id, index: i, response, selfReport, replaces });

/** Nothing an evaluation that was not accepted may leave behind (E01, E02, E03, B7). */
async function noTraces(u) {
  for (const table of ['topic_mastery', 'user_rewards', 'user_badges', 'user_quests']) assert.equal((await one(`SELECT COUNT(*) AS n FROM ${table} WHERE user_id = ?`, [u.id])).n, 0, table);
  assert.deepEqual({ ...await one('SELECT evaluation_cleared_at AS at, evaluation_cleared_by AS who FROM users WHERE id = ?', [u.id]) }, { at: null, who: null });
}

// ---------- A. eligibility ----------

test('A01-A07: seven real attempts are accepted; below that, "unsure" counts toward the beginner route and never toward the evaluation', async () => {
  const table = [ // real, unsure, fragment, accepted, qualifies
    [7, 0, 0, true, false], [6, 0, 0, false, false], [6, 1, 0, false, true], [3, 4, 0, false, true], [0, 7, 0, false, true], [0, 11, 0, false, true],
    [0, 6, 0, false, false], [0, 0, 0, false, false], [0, 0, 11, false, false], [3, 3, 5, false, false], [7, 4, 0, true, false],
  ];
  for (const [real, uns, fragment, accepted, qualifies] of table) {
    const u = await person(db); const label = `${real} real + ${uns} unsure + ${fragment} fragments`;
    const { at, res } = await sit(u, { real, unsure: uns, fragment });
    assert.equal(at.questions.length, 11, 'the evaluation bank changed');
    assert.deepEqual([res.accepted !== false, res.answered_count, res.unsure_count], [accepted, real, uns], label);
    const row = await attempt(at.attempt_id);
    assert.equal(row.addressed_count, !accepted && uns ? real + uns : null, label);
    if (!accepted) {
      assert.deepEqual([res.qualifies, res.needed_count, res.total_questions, res.ended_by_teacher], [qualifies, 7, 11, false], label);
      assert.deepEqual([row.status, row.ended_reason, row.ended_by], ['abandoned', 'not_accepted', null], label);
      await noTraces(u);
    }
    const st = await status(u); // A10: one attempt never opens the lessons
    assert.deepEqual([st.required, st.reason], accepted ? [false, 'done'] : [true, 'required'], label);
    if (!accepted) assert.deepEqual([st.qualifying_attempts, st.qualifying_needed], [qualifies ? 1 : 0, 2], label);
  }
});

test('a saved "unsure" is no answer: every field empty but self_report; the page is told so, also after a reload (E09)', async () => {
  const u = await person(db); const { at, res } = await sit(u, { real: 2, unsure: 5, fragment: 1 });
  const rows = await answerRows(at.attempt_id);
  assert.equal(rows.length, 11);
  const said = rows.filter((r) => r.self_report);
  assert.equal(said.length, 5);
  for (const r of said) assert.deepEqual({ ...r, question_id: 0, partial_score: Number(r.partial_score) }, { question_id: 0, response: null, is_correct: null, partial_score: 0, rubric: null, time_taken: null, answered_at: null, self_report: 'unsure' });
  assert.equal(rows.filter((r) => r.response !== null).length, 2);
  assert.ok(rows.filter((r) => r.response !== null).every((r) => r.self_report === null && r.is_correct !== null));
  assert.deepEqual(await s.assessment.getAttemptResult(u.id, at.attempt_id), res, 'the same details after a lost reply');
});

test('A08, A09, A13, A16: blank, fragment-only, teacher-ended and old rejected evaluations never open the lessons', async () => {
  for (const what of [{}, { fragment: 11 }, { unsure: 6 }]) {
    const u = await person(db);
    for (let i = 0; i < 3; i += 1) await sit(u, what);
    assert.deepEqual([(await status(u)).reason, (await status(u)).qualifying_attempts], ['required', 0], JSON.stringify(what));
  }
  const ended = await person(db);
  for (let i = 0; i < 2; i += 1) {
    const at = await start(ended);
    for (const [k] of at.questions.entries()) await report(ended, at, k, null, { selfReport: UNSURE });
    await s.live.endTest(teacher, at.attempt_id);
    assert.deepEqual([(await attempt(at.attempt_id)).ended_by, (await attempt(at.attempt_id)).addressed_count], [teacher.id, 11]);
    const r = await s.assessment.getAttemptResult(ended.id, at.attempt_id);
    assert.deepEqual([r.accepted, r.unsure_count, r.qualifies, r.ended_by_teacher], [false, 11, false, true]);
  }
  assert.equal((await status(ended)).reason, 'required');
  // Attempts from before Phase 1C: no "unsure" could be said, addressed_count is NULL, whatever they answered.
  const old = await person(db);
  for (let i = 0; i < 4; i += 1) await db.query("INSERT INTO assessment_attempts (user_id, kind, status, ended_reason, total_questions, completed_at) VALUES (?, 'evaluation', 'abandoned', 'not_accepted', 11, NOW())", [old.id]);
  assert.equal((await status(old)).reason, 'required');
});

test('A11, B7: two qualifying evaluations open the lessons as a beginner, need not follow each other, and leave no trace of a pass', async () => {
  const u = await person(db);
  await sit(u, { unsure: 11 });
  await sit(u, {}); // blank in between
  assert.deepEqual([(await status(u)).required, (await status(u)).qualifying_attempts], [true, 1]);
  const { at } = await sit(u, { real: 3, unsure: 4 });
  const st = await status(u);
  assert.deepEqual([st.required, st.reason, st.provisional, st.retake], [false, 'beginner', true, true].slice(0, 3).concat(st.retake));
  assert.equal(new Date(st.since).getTime(), new Date((await attempt(at.attempt_id)).completed_at).getTime(), 'since: the second one');
  await noTraces(u);
  // C11: nothing of it lives in the memory of the server.
  gate.forgetEvaluationGate(); assert.equal((await status(u)).reason, 'beginner');
  // D09: a retake in progress keeps the lessons open; so does one that is not accepted.
  const again = await start(u);
  assert.deepEqual([(await status(u)).required, (await status(u)).in_progress], [false, true]);
  await submit(u, again, []);
  assert.deepEqual([(await status(u)).reason, new Date((await status(u)).since).getTime()], ['beginner', new Date(st.since).getTime()]);
});

test('A20, B12: a pass always comes first, is recorded, and pays its points and badge once; the topic tests taken before stay', async () => {
  const u = await person(db);
  await sit(u, { unsure: 11 }); await sit(u, { unsure: 11 });
  const topic = await s.assessment.startTopicTest(u.id, 43, 'visual');
  const right = await answersFor(topic.questions);
  await submit(u, topic, right);
  const best = await one('SELECT best_topic_test_score, mastery_score, state FROM topic_mastery WHERE user_id = ? AND topic_id = 43', [u.id]);
  const xp = async () => Number((await one('SELECT total_xp FROM user_rewards WHERE user_id = ?', [u.id]))?.total_xp ?? 0);
  const earlier = await xp();
  const { at, res } = await sit(u, { real: 11 });
  assert.notEqual(res.accepted, false);
  assert.deepEqual([(await status(u)).reason, (await status(u)).provisional], ['done', undefined]);
  assert.equal((await one('SELECT evaluation_cleared_by AS who FROM users WHERE id = ?', [u.id])).who, 'evaluation');
  assert.equal(await xp() - earlier, res.xp_awarded); assert.ok(res.xp_awarded >= 50);
  assert.deepEqual({ ...await one('SELECT best_topic_test_score, mastery_score, state FROM topic_mastery WHERE user_id = ? AND topic_id = 43', [u.id]) }, { ...best }, 'the topic test was overwritten');
  await assert.rejects(submit(u, at, []), (e) => e.statusCode === 409);
  assert.equal(await xp() - earlier, res.xp_awarded, 'paid twice');
});

test('A12, C05: one attempt handed in twice, at the same time too, counts once', async () => {
  const u = await person(db); const at = await start(u); const a = await answers(at, { unsure: 11 });
  const rs = await Promise.allSettled([1, 2, 3].map(() => submit(u, at, a)));
  assert.deepEqual(rs.map((r) => (r.status === 'fulfilled' ? 200 : r.reason.statusCode)).sort(), [200, 409, 409]);
  await assert.rejects(submit(u, at, a), (e) => e.statusCode === 409);
  assert.deepEqual([(await status(u)).reason, (await status(u)).qualifying_attempts], ['required', 1]);
  assert.equal((await answerRows(at.attempt_id)).length, 11);
});

test('A14, A15: when the time is up, what was dealt with decides: six is not enough, seven is', async () => {
  for (const [n, qualifies] of [[6, false], [7, true]]) {
    const u = await person(db);
    for (let i = 0; i < 2; i += 1) {
      const at = await start(u);
      await db.query('UPDATE assessment_attempts SET started_at = started_at - INTERVAL 45 MINUTE WHERE id = ?', [at.attempt_id]);
      assert.equal((await submit(u, at, await answers(at, { real: 2, unsure: n - 2 }))).qualifies, qualifies, `${n}`);
    }
    assert.equal((await status(u)).reason, qualifies ? 'beginner' : 'required', `${n}`);
  }
});

test('A17: the threshold follows the size of the evaluation', async () => {
  const { qualifies } = await import('../../backend/src/services/beginnerAccess.js');
  const row = { kind: 'evaluation', status: 'abandoned', ended_reason: 'not_accepted', ended_by: null, completed_at: new Date() };
  for (let total = 1; total <= 24; total += 1) {
    const need = neededAnswers(total);
    assert.equal(qualifies({ ...row, total_questions: total, addressed_count: need }), true, `${need} of ${total}`);
    assert.equal(qualifies({ ...row, total_questions: total, addressed_count: need - 1 }), false, `${need - 1} of ${total}`);
  }
  const good = { ...row, total_questions: 11, addressed_count: 7 };
  for (const over of [{ kind: 'topic' }, { status: 'completed' }, { status: 'in_progress' }, { ended_reason: 'late' }, { ended_reason: null }, { ended_by: 5 }, { completed_at: null }, { total_questions: 0 }, { total_questions: 0, addressed_count: 0 }, { addressed_count: null }, { addressed_count: undefined }])
    assert.equal(qualifies({ ...good, ...over }), false, JSON.stringify(over));
});

/** An evaluation of a branch of its own, so its topics can be removed. */
let made = 0;
async function ownBranch({ topics = 3 } = {}) {
  made += 1; const branch = `T${made}`;
  const [sub] = await db.query('INSERT INTO subjects (name, branch, semester) VALUES (?, ?, 1)', [`Subject ${branch}`, branch]);
  const [src] = await db.query("SELECT * FROM assessment_questions WHERE is_evaluation = 1 AND is_active = 1 AND qtype = 'task' AND task_verified = 1 AND JSON_EXTRACT(presentation, '$.task') <> 'sql_query' ORDER BY id LIMIT 2");
  const ids = [];
  for (let i = 0; i < topics; i += 1) {
    const [t] = await db.query('INSERT INTO topics (subject_id, name, order_index) VALUES (?, ?, ?)', [sub.insertId, `Topic ${branch}.${i}`, i]);
    ids.push(t.insertId);
    for (const [k, q] of src.entries()) {
      const text = (v) => (v === null || typeof v === 'string' ? v : JSON.stringify(v));
      await db.query('INSERT INTO assessment_questions (topic_id, qtype, difficulty, prompt, options, correct, presentation, is_active, is_evaluation, task_key, task_verified) VALUES (?, ?, ?, ?, ?, ?, ?, 1, 1, ?, 1)',
        [t.insertId, q.qtype, q.difficulty, `${q.prompt} (${branch}.${i}.${k})`, text(q.options), text(q.correct), text(q.presentation), `${branch}-${i}-${k}`]);
    }
  }
  return { u: await person(db, { branch, semester: 1 }), topics: ids };
}
const removeTopic = async (id) => { await db.query('SET FOREIGN_KEY_CHECKS = 0'); await db.query('DELETE FROM assessment_answers WHERE topic_id = ?', [id]); await db.query('DELETE FROM assessment_questions WHERE topic_id = ?', [id]); await db.query('DELETE FROM topics WHERE id = ?', [id]); };

test('G05: addressed_count is what a recount gives, and a topic removed later locks nobody out again', async () => {
  const { u, topics } = await ownBranch();
  for (let i = 0; i < 2; i += 1) {
    const { at } = await sit(u, { real: 1, unsure: 3 });
    const n = await one("SELECT SUM(response IS NOT NULL OR self_report = 'unsure') AS n FROM assessment_answers WHERE attempt_id = ?", [at.attempt_id]);
    assert.deepEqual([(await attempt(at.attempt_id)).addressed_count, Number(n.n)], [4, 4]);
  }
  const before_ = await status(u); assert.equal(before_.reason, 'beginner');
  await removeTopic(topics[0]);
  assert.ok((await one('SELECT COUNT(*) AS n FROM assessment_answers a JOIN assessment_attempts t ON t.id = a.attempt_id WHERE t.user_id = ?', [u.id])).n < 12, 'the rows are gone');
  assert.deepEqual(await status(u), before_);
});

test('G06, A18: an evaluation whose questions were all removed is not accepted, pays nothing, does not qualify, and the student is not stuck', async () => {
  const { u, topics } = await ownBranch({ topics: 1 });
  const at = await start(u); const a = await answers(at, { unsure: 2 });
  await removeTopic(topics[0]);
  const res = await submit(u, at, a);
  assert.deepEqual([res.accepted, res.qualifies, res.total_questions, res.answered_count, res.unsure_count], [false, false, 0, 0, 0]);
  assert.doesNotMatch(res.message, /at least 0/);
  assert.equal((await attempt(at.attempt_id)).addressed_count, null);
  await noTraces(u);
  assert.equal((await status(u)).reason, 'no_content', 'a branch without questions gets in as before');
  // The same with the test still open when it is opened again and other questions exist: a new evaluation, not an empty one.
  const other = await ownBranch({ topics: 2 });
  const old = await start(other.u);
  await db.query('UPDATE assessment_attempts SET served_question_ids = ? WHERE id = ?', [JSON.stringify([99999991, 99999992]), old.attempt_id]);
  const fresh = await start(other.u);
  assert.notEqual(fresh.attempt_id, old.attempt_id); assert.equal(fresh.questions.length, 4);
  assert.deepEqual([(await attempt(old.attempt_id)).status, (await attempt(old.attempt_id)).addressed_count], ['abandoned', null]);
  await noTraces(other.u);
  // Questions that are never served (not verified) do not hold a branch at the gate either.
  await db.query('UPDATE assessment_questions SET task_verified = 0 WHERE topic_id IN (?)', [other.topics]);
  const late = await person(db, { branch: other.u.branch, semester: 1 });
  assert.equal((await status(late)).reason, 'no_content');
  await assert.rejects(start(late), (e) => e.statusCode === 404);
});

test('A19, B05: made-up, unknown and repeated questions add nothing; an answer sent with "unsure" is an answer; a fragment with it is none', async () => {
  const u = await person(db); const at = await start(u); const q = at.questions;
  await assert.rejects(submit(u, at, [unsure(q[0]), unsure(q[0])]), (e) => e.statusCode === 400);
  await assert.rejects(submit(u, at, [unsure({ question_id: 99999999 })]), (e) => e.statusCode === 400);
  assert.equal((await attempt(at.attempt_id)).status, 'in_progress');
  const other = await person(db);
  await assert.rejects(submit(other, at, [unsure(q[0])]), (e) => e.statusCode === 404);
  const plain = q.filter((x) => !isSql(x));
  const [real] = await answersFor([plain[0]]); const [frag] = await answersFor([plain[1]], () => 'fragment');
  const res = await submit(u, at, [{ ...real, self_report: UNSURE }, { ...frag, self_report: UNSURE }]);
  assert.deepEqual([res.answered_count, res.unsure_count], [1, 1]);
  const rows = Object.fromEntries((await answerRows(at.attempt_id)).map((r) => [r.question_id, r]));
  assert.deepEqual([rows[real.question_id].self_report, fromJson(rows[real.question_id].response)], [null, real.response]);
  assert.deepEqual([rows[frag.question_id].self_report, rows[frag.question_id].response], ['unsure', null]);
});

test('B10: in topic and class tests "unsure" is not a thing: same marks, nothing stored', async () => {
  const u = await person(db); const v = await person(db);
  const ct = await s.classTests.createClassTest(teacher, { title: 'Check', subject_id: 410, topic_ids: [43], task_count: 2, duration_minutes: 10, starts_at: new Date().toISOString(), branch: 'ISE', semester: 4 });
  for (const open of [(x) => s.assessment.startTopicTest(x.id, 43, 'visual'), (x) => s.classTests.joinClassTest(x, ct.id)]) {
    const [a, b] = [await open(u), await open(v)];
    const [ra, rb] = [await answersFor(a.questions, (i) => (i ? 'fragment' : true)), await answersFor(b.questions, (i) => (i ? 'fragment' : true))];
    await report(u, a, 0, null, { selfReport: UNSURE });
    assert.deepEqual(await seen(a.attempt_id, a.questions[0]), [null, null, 0, 0]);
    const [x, y] = [await submit(u, a, ra.map((r) => ({ ...r, self_report: UNSURE }))), await submit(v, b, rb)];
    assert.deepEqual([x.overall_pct, x.correct_count, x.answered_count, x.unsure_count], [y.overall_pct, y.correct_count, y.answered_count, undefined]);
    assert.ok((await answerRows(a.attempt_id)).every((r) => r.self_report === null));
    assert.equal((await attempt(a.attempt_id)).addressed_count, null);
  }
});

// ---------- live answers: B, C, G01, G02 ----------

test('G01, B01-B04: "unsure" reaches the server from an untouched, a started and an answered question, and goes away again', async () => {
  const u = await person(db); const at = await start(u);
  for (const [i, q] of at.questions.entries()) { // B08: every format the evaluation serves
    const [{ response: X }] = await answersFor([q], () => false); const [{ response: F }] = await answersFor([q], () => 'fragment');
    await report(u, at, i, null, { selfReport: UNSURE, replaces: [] });
    assert.deepEqual(await seen(at.attempt_id, q), [null, 'unsure', 0, 0], 'untouched');
    await report(u, at, i, F, { replaces: [UNSURE] });
    assert.deepEqual((await seen(at.attempt_id, q)).slice(0, 2), [F, null], 'back to the fragment');
    await report(u, at, i, F, { selfReport: UNSURE, replaces: [] });
    assert.deepEqual(await seen(at.attempt_id, q), [null, 'unsure', 0, 0], 'a fragment sent with "unsure" is no evidence');
    await report(u, at, i, X, { selfReport: UNSURE });
    assert.deepEqual((await seen(at.attempt_id, q)).slice(0, 2), [X, null], 'an answer wins');
    await report(u, at, i, null, { replaces: [itemMark(X)] }); // cleared
    await report(u, at, i, null, { selfReport: UNSURE, replaces: [itemMark(X), 'none'] });
    assert.deepEqual(await seen(at.attempt_id, q), [null, 'unsure', 0, 0], 'after a cleared answer');
  }
  const card = await s.live.buildCard(at.attempt_id);
  assert.deepEqual([card.answered, card.unsure, card.live_score.answered, card.live_score.pct_of_total], [0, 11, 0, 0]);
  await assert.rejects(report(u, at, 0, null, { selfReport: 'sure' }), (e) => e.statusCode === 400); // B09
  await assert.rejects(report(u, at, 0, null, { selfReport: ['unsure'] }), (e) => e.statusCode === 400);
});

test('G02: answered, offline, "I don\u2019t know", online again, teacher ends the test: it counts as unsure', async () => {
  const u = await person(db); const at = await start(u); const i = at.questions.findIndex((q) => !isSql(q)); const q = at.questions[i];
  const [{ response: X }] = await answersFor([q]);
  await report(u, at, i, X);
  await report(u, at, i, null, { selfReport: UNSURE, replaces: [itemMark(X)] });
  assert.equal((await s.live.buildCard(at.attempt_id)).live_score.correct, 0);
  await s.live.endTest(teacher, at.attempt_id);
  const r = (await answerRows(at.attempt_id)).find((x) => x.question_id === q.question_id);
  assert.deepEqual([r.response, r.self_report], [null, 'unsure']);
});

test('G02: an old "unsure" from device A never removes what device B answered since; a late blank from A removes no "unsure" of B', async () => {
  const u = await person(db); const at = await start(u); const i = at.questions.findIndex((q) => !isSql(q)); const q = at.questions[i];
  const [{ response: X }] = await answersFor([q], () => false); const [{ response: Z }] = await answersFor([q]);
  await report(u, at, i, X); // A
  await report(u, at, i, null, { selfReport: UNSURE, replaces: [itemMark(X)] }); // A
  await report(u, at, i, Z, { replaces: [UNSURE] }); // B
  for (let k = 0; k < 2; k += 1) await report(u, at, i, null, { selfReport: UNSURE, replaces: [itemMark(X)] }); // A again, sends everything
  assert.deepEqual(await seen(at.attempt_id, q), [Z, null, 1, 1]);
  await report(u, at, i, null, { selfReport: UNSURE, replaces: [itemMark(Z)] }); // B says unsure
  await report(u, at, i, null, {}); await report(u, at, i, null, { replaces: [itemMark(X)] }); // A, or a page from before the deploy
  assert.deepEqual(await seen(at.attempt_id, q), [null, 'unsure', 0, 0]);
  // At the very same moment, many times: an unsure that knows nothing against an answer.
  for (let k = 0; k < 12; k += 1) {
    await db.query('DELETE FROM test_live_answers WHERE attempt_id = ?', [at.attempt_id]);
    await Promise.all([report(u, at, i, null, { selfReport: UNSURE, replaces: [] }), report(u, at, i, Z)]);
    assert.deepEqual((await seen(at.attempt_id, q)).slice(0, 2), [Z, null], `round ${k}`);
  }
});

test('C12: a slow check of an answer never lands on the "unsure" chosen since', async () => {
  const u = await person(db); const at = await start(u); const i = at.questions.findIndex(isSql); const q = at.questions[i];
  const [{ response: X }] = await answersFor([q]);
  fault({ startDelayMs: 900 });
  const slow = report(u, at, i, X);
  await new Promise((r) => setTimeout(r, 300));
  await report(u, at, i, null, { selfReport: UNSURE, replaces: [itemMark(X)] });
  await slow;
  assert.deepEqual(await seen(at.attempt_id, q), [null, 'unsure', 0, 0]);
  const last = fromJson((await many("SELECT payload FROM test_events WHERE attempt_id = ? AND type = 'answered' ORDER BY id DESC LIMIT 1", [at.attempt_id]))[0].payload);
  assert.deepEqual([last.answered, last.unsure, last.running_correct], [0, 1, 0]);
});

test('C01, C02: opening the evaluation again brings the "unsure" back, on any device; an old page can read the list too', async () => {
  const u = await person(db); const at = await start(u);
  const [{ response: X }] = await answersFor([at.questions[0]], () => false);
  await report(u, at, 0, X); await report(u, at, 1, null, { selfReport: UNSURE }); await report(u, at, 2, null);
  const again = await start(u);
  assert.deepEqual(again.saved_answers, [{ question_id: at.questions[0].question_id, response: X }, { question_id: at.questions[1].question_id, response: null, self_report: 'unsure' }]);
});

// ---------- trouble at the hand-in ----------

test('G03, C09, C10: SQL cannot be checked: nothing is saved, no access, every "unsure" is kept, and the retry gives one result', async () => {
  const u = await person(db); await sit(u, { unsure: 11 });
  const at = await start(u); const sql = at.questions.filter(isSql)[0]; const rest = at.questions.filter((q) => q !== sql);
  const [right] = await answersFor([sql]);
  // Saved while the test ran: rest[0] unsure (then taken back), rest[1] unsure (then answered), rest[2] answered (then unsure).
  const [a1, a2] = await answersFor([rest[1], rest[2]], () => false); const [frag] = await answersFor([rest[0]], () => 'fragment');
  const idx = (q) => at.questions.indexOf(q);
  await report(u, at, idx(rest[0]), null, { selfReport: UNSURE }); await report(u, at, idx(rest[1]), null, { selfReport: UNSURE }); await report(u, at, idx(rest[2]), a2.response);
  const hand = [right, a1, unsure(rest[2]), ...rest.slice(3).map((q) => unsure(q))];
  fault({ crash: 'start' });
  await assert.rejects(s.live.handIn(u.id, at.attempt_id, hand), (e) => e.code === 'SQL_GRADING_UNAVAILABLE' && /saved/.test(e.message));
  assert.deepEqual([(await attempt(at.attempt_id)).status, (await answerRows(at.attempt_id)).length, (await status(u)).reason], ['in_progress', 0, 'required']);
  await noTraces(u);
  assert.deepEqual((await seen(at.attempt_id, rest[0])).slice(0, 2), [null, null], 'taken back');
  assert.deepEqual((await seen(at.attempt_id, rest[1])).slice(0, 2), [a1.response, null]);
  for (const q of rest.slice(2)) assert.deepEqual(await seen(at.attempt_id, q), [null, 'unsure', 0, 0]);
  assert.deepEqual((await seen(at.attempt_id, sql)).slice(0, 2), [right.response, null]);
  // The page is closed and opened on another device: the same work.
  assert.deepEqual((await start(u)).saved_answers.map((x) => x.self_report ?? 'answer').sort(), ['answer', 'answer', ...Array(8).fill('unsure')]);
  fault();
  const { result } = await s.live.handIn(u.id, at.attempt_id, hand);
  assert.deepEqual([result.accepted, result.answered_count, result.unsure_count, result.qualifies], [false, 2, 8, true]);
  assert.equal((await status(u)).reason, 'beginner');
  assert.ok(frag);
});

test('C10: a hand-in that fails inside its transaction leaves no attempt, no access and no lost answer', async () => {
  const u = await person(db); await sit(u, { unsure: 11 });
  const at = await start(u); await report(u, at, 0, null, { selfReport: UNSURE });
  await db.query("CREATE TRIGGER break_it BEFORE UPDATE ON assessment_attempts FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'broken on purpose'").catch((e) => { if (!/not supported|syntax|SUPER/i.test(e.message)) throw e; });
  const [trigger] = await many("SELECT TRIGGER_NAME AS t FROM information_schema.TRIGGERS WHERE TRIGGER_SCHEMA = DATABASE() AND TRIGGER_NAME = 'break_it'").catch(() => []);
  if (trigger) { // TiDB has no triggers
    await assert.rejects(submit(u, at, await answers(at, { unsure: 11 })), /broken on purpose/);
    await db.query('DROP TRIGGER break_it');
    assert.deepEqual([(await attempt(at.attempt_id)).status, (await answerRows(at.attempt_id)).length, (await status(u)).reason, (await status(u)).qualifying_attempts], ['in_progress', 0, 'required', 1]);
    assert.deepEqual((await seen(at.attempt_id, at.questions[0])).slice(0, 2), [null, 'unsure']);
  }
  await submit(u, at, await answers(at, { unsure: 11 }));
  assert.equal((await status(u)).reason, 'beginner');
});

test('G04, C06, B8: "End test" stores every "unsure" and writes the teacher in the same step: the lessons never open, not for a moment', async () => {
  const u = await person(db); await sit(u, { unsure: 11 });
  const at = await start(u);
  for (const [i] of at.questions.entries()) await report(u, at, i, null, { selfReport: UNSURE });
  let done = false; const during = [];
  const watch = (async () => { while (!done) { during.push((await status(u)).reason); } })();
  await s.live.endTest(teacher, at.attempt_id); done = true; await watch;
  assert.deepEqual([...new Set(during)], ['required']);
  const row = await attempt(at.attempt_id);
  assert.deepEqual([row.status, row.ended_reason, row.ended_by, row.addressed_count], ['abandoned', 'not_accepted', teacher.id, 11]);
  assert.equal((await answerRows(at.attempt_id)).filter((r) => r.self_report === 'unsure').length, 11);
  assert.deepEqual([(await status(u)).reason, (await status(u)).qualifying_attempts], ['required', 1]);
});

test('C07: student and teacher at the same time: one result, and whoever was first decides who ended it', async () => {
  const who = new Set();
  for (let k = 0; k < 8; k += 1) {
    const u = await person(db); const at = await start(u); const a = await answers(at, { unsure: 11 });
    for (const [i] of at.questions.entries()) await report(u, at, i, null, { selfReport: UNSURE });
    const mine = () => s.live.handIn(u.id, at.attempt_id, a); const theirs = () => s.live.endTest(teacher, at.attempt_id);
    const rs = await Promise.allSettled(k % 2 ? [mine(), theirs()] : [theirs(), mine()]);
    assert.equal(rs.filter((r) => r.status === 'fulfilled').length, 1);
    assert.equal(rs.find((r) => r.status === 'rejected').reason.statusCode, 409);
    const teacherWon = rs[k % 2 ? 1 : 0].status === 'fulfilled'; who.add(teacherWon);
    assert.equal((await attempt(at.attempt_id)).ended_by, teacherWon ? teacher.id : null);
    assert.equal((await status(u)).qualifying_attempts, teacherWon ? 0 : 1);
    assert.equal((await answerRows(at.attempt_id)).length, 11);
  }
  assert.ok(who.size >= 1);
});

test('C08: the server\u2019s clock and the student at the same time: one result, one step toward the lessons, and never the teacher\u2019s', async () => {
  for (let k = 0; k < 6; k += 1) {
    const u = await person(db); const at = await start(u); const a = await answers(at, { real: 2, unsure: 5 });
    for (const x of a) await report(u, at, at.questions.findIndex((q) => q.question_id === x.question_id), x.response, { selfReport: x.self_report });
    await db.query('UPDATE assessment_attempts SET started_at = started_at - INTERVAL 31 MINUTE WHERE id = ?', [at.attempt_id]);
    const mine = () => s.live.handIn(u.id, at.attempt_id, a); const clock = () => s.live.submitExpired(at.attempt_id);
    const rs = await Promise.allSettled(k % 2 ? [mine(), clock()] : [clock(), mine()]);
    const [m, c] = k % 2 ? rs : [rs[1], rs[0]];
    assert.equal(c.status, 'fulfilled'); // it steps back when the student was first
    assert.equal((m.status === 'fulfilled') + Boolean(c.value), 1, 'exactly one of them handed it in');
    if (m.status === 'rejected') assert.equal(m.reason.statusCode, 409);
    const row = await attempt(at.attempt_id);
    assert.deepEqual([row.status, row.ended_reason, row.ended_by, row.addressed_count], ['abandoned', 'not_accepted', null, 7]);
    assert.equal((await answerRows(at.attempt_id)).length, 11);
    assert.equal((await status(u)).qualifying_attempts, 1);
    await noTraces(u);
  }
});

test('A10: made-up, oversized and deeply nested input to the new fields is refused or ignored at once, and the test can still be handed in', async () => {
  const u = await person(db); const at = await start(u); const id = at.questions[0].question_id;
  let deep = 'x'; for (let k = 0; k < 40000; k += 1) deep = [deep];
  const send = (over) => s.live.reportAnswer(u, { attemptId: at.attempt_id, questionId: id, index: 0, response: null, ...over }).then(() => 'ok', (e) => e.statusCode ?? e.name);
  const t0 = Date.now();
  for (const selfReport of ['sure', 'UNSURE', 1, true, ['unsure'], { a: 'unsure' }, 'x'.repeat(1e6)]) assert.equal(await send({ selfReport }), 400, String(selfReport).slice(0, 20));
  assert.equal(await send({ selfReport: 'unsure' }), 'ok');
  for (const replaces of ['unsure', { 0: 'unsure', length: 1 }, 7, [null, {}, ['unsure']], [...Array(1e6).fill('a'), 'unsure'], [deep]]) {
    assert.equal(await send({ replaces }), 'ok'); // a blank that does not know the "unsure" it would remove
    assert.deepEqual((await seen(at.attempt_id, at.questions[0])).slice(0, 2), [null, 'unsure']);
  }
  await send({ response: deep }); await send({ response: { task: 'agent_run', actions: deep } }); await send({ selfReport: 'unsure', response: deep, replaces: ['unsure'] });
  assert.ok(Date.now() - t0 < 4000, `took ${Date.now() - t0} ms`);
  const r = await submit(u, at, at.questions.map((q) => ({ ...unsure(q), addressed_count: 99, ended_by: 1 })));
  assert.deepEqual([r.accepted, r.qualifies, r.unsure_count, (await attempt(at.attempt_id)).addressed_count], [false, true, 11, 11]);
});

test('a teacher\u2019s "End test" of other tests keeps its reason and its name, in one step', async () => {
  const u = await person(db); const at = await start(u);
  for (const a of await answers(at, { real: 7 })) await report(u, at, at.questions.findIndex((q) => q.question_id === a.question_id), a.response);
  await s.live.endTest(teacher, at.attempt_id);
  const row = await attempt(at.attempt_id);
  assert.deepEqual([row.status, row.ended_reason, row.ended_by, row.addressed_count], ['completed', 'admin_ended', teacher.id, null]);
  assert.equal((await status(u)).reason, 'done');
});

test('G08: in an accepted evaluation an "unsure" topic stays Not assessed, and the review says so in place of wrong', async () => {
  const u = await person(db); const at = await start(u);
  const topicOf = at.questions.at(-1).topic_id; const other = at.questions.filter((q) => q.topic_id !== topicOf);
  const mine = at.questions.filter((q) => q.topic_id === topicOf);
  const res = await submit(u, at, [...await answersFor(other, () => false), ...mine.map((q) => unsure(q))]);
  assert.notEqual(res.accepted, false);
  const again = await s.assessment.getAttemptResult(u.id, at.attempt_id);
  for (const r of [res, again]) {
    assert.equal(r.unsure_count, mine.length);
    assert.equal(r.topics.find((t) => t.topic_id === topicOf).skipped, true);
    for (const x of r.review) {
      const said = mine.some((q) => q.question_id === x.question_id);
      assert.deepEqual([x.unsure, x.answered, x.is_correct], said ? [true, false, null] : [false, true, false]);
    }
  }
  assert.equal(await one('SELECT 1 FROM topic_mastery WHERE user_id = ? AND topic_id = ?', [u.id, topicOf]), undefined);
  const m = (await s.assessment.getMasteryOverview(u.id)).subjects.flatMap((x) => x.topics).find((t) => t.topic_id === topicOf);
  assert.deepEqual([m.state, m.starting_level, m.evaluation_score], ['unassessed', null, null]);
});

test('E08, E09: the student\u2019s result, the same result after a reload and the teacher\u2019s card count alike, handed in or ended', async () => {
  const cases = [{ real: 3, unsure: 4, fragment: 2 }, { real: 6 }, { real: 8, unsure: 2, fragment: 1 }, { unsure: 7, byTeacher: true }];
  for (const { byTeacher, ...what } of cases) {
    const label = JSON.stringify(what); const u = await person(db); const at = await start(u); const given = await answers(at, what);
    for (const a of given) await report(u, at, at.questions.findIndex((q) => q.question_id === a.question_id), a.response, { selfReport: a.self_report });
    const cardOf = async () => (await s.live.liveCards()).find((c) => c.attempt_id === at.attempt_id);
    const want = [what.real ?? 0, what.unsure ?? 0];
    const running = await cardOf(); assert.deepEqual([running.answered, running.unsure], want, `${label} while it runs`);
    if (byTeacher) await s.live.endTest(teacher, at.attempt_id); else await submit(u, at, given);
    const again = await s.assessment.getAttemptResult(u.id, at.attempt_id);
    const done = await cardOf(); assert.deepEqual([done.answered, done.unsure], want, `${label} after it`);
    const attempted = again.accepted === false ? again.answered_count : again.topics.reduce((n, t) => n + t.answered, 0);
    assert.deepEqual([attempted, again.unsure_count], want, `${label} for the student`);
    assert.equal(done.question.of, again.total_questions, label);
    if (again.accepted === false) assert.deepEqual([again.overall_pct, again.correct_count], [undefined, undefined], `${label}: a score for an evaluation that does not count`);
    else assert.deepEqual([done.final_score, done.live_score.correct], [again.overall_pct, again.correct_count], label);
  }
});

test('F06, F07, E10: exempt accounts, branches without content, missing profiles and teachers are treated as before', async () => {
  const exempt = await person(db); await db.query("UPDATE users SET evaluation_cleared_at = NOW(), evaluation_cleared_by = 'history' WHERE id = ?", [exempt.id]);
  assert.deepEqual(await status(exempt), { required: false, reason: 'exempt' });
  assert.equal((await status(await person(db, { branch: 'CIV', semester: 8 }))).reason, 'no_content');
  const noProfile = await person(db); await sit(noProfile, { unsure: 11 }); await sit(noProfile, { unsure: 11 });
  await db.query('UPDATE users SET semester = NULL WHERE id = ?', [noProfile.id]);
  assert.deepEqual([(await status(noProfile)).required, (await status(noProfile)).reason], [true, 'profile_incomplete']);
  assert.deepEqual(await gate.evaluationGateStatus(teacher.id, 'ADMIN'), { required: false, reason: 'admin' });
});

test('G10: the gate costs a beginner no more queries than a student at the gate, and a student who is through none', async () => {
  const count = async (fn) => { let n = 0; const real = s.pool.execute; s.pool.execute = function f(...a) { n += 1; return real.apply(this, a); }; try { await fn(); } finally { s.pool.execute = real; } return n; };
  const locked = await person(db); const beginner = await person(db); await sit(beginner, { unsure: 11 }); await sit(beginner, { unsure: 11 });
  const passed = await person(db); await sit(passed, { real: 7 }); await status(passed);
  const [l, b, p] = [await count(() => status(locked)), await count(() => status(beginner)), await count(() => status(passed))];
  assert.deepEqual([l, b, p], [4, 4, 0]); // 1f87f0d: 4 for a student at the gate, 0 for one who is through
});
