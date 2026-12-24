// Phase 1C: what an honest beginner learns with, and what stays a matter of evidence. Services inside this process on
// their own database. Numbers in names: PHASE1C_PROMPT.md B14, A9.
import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { openServices, person } from '../lib/in-process.mjs';
import { answersFor, useDb } from '../lib/users.mjs';

let s; let db; let personalise; let gate; let users; let monitor; let teacher;
const TOPIC = 43;
before(async () => {
  s = await openServices('learning'); db = s.db; useDb(db);
  // This small database has no lesson texts: say which approaches are written, as on the real one. Topic 44 has none.
  await db.query('INSERT INTO lessons (topic_id, title, is_published) SELECT t.id, t.name, 1 FROM topics t WHERE NOT EXISTS (SELECT 1 FROM lessons l WHERE l.topic_id = t.id)');
  await db.query('UPDATE lessons SET approaches = ? WHERE topic_id <> 44', [JSON.stringify({ approaches: { worked_example: {}, problem_first: {}, story: {}, recap_drill: {} } })]);
  await db.query('UPDATE lessons SET approaches = NULL WHERE topic_id = 44');
  personalise = await import('../../backend/src/services/personalise/personaliseService.js');
  gate = await import('../../backend/src/services/evaluationGate.js');
  users = (await import('../../backend/src/services/userService.js'));
  monitor = await import('../../backend/src/services/monitorService.js');
  teacher = await person(db, { role: 'ADMIN' });
});
after(() => s?.drop());
const honest = async (u) => { const at = await s.assessment.startEvaluation(u.id); await s.assessment.submitAttempt(u.id, at.attempt_id, at.questions.map((q) => ({ question_id: q.question_id, response: null, self_report: 'unsure' }))); return at; };
const beginner = async () => { const u = await person(db); await honest(u); await honest(u); assert.equal((await gate.evaluationGateStatus(u.id)).reason, 'beginner'); return u; };
const lesson = async (u, topic = TOPIC, over = {}) => (await personalise.startLesson(u.id, topic, { kt: null, ...over })).choice;
const topicTest = async (u, right) => { const at = await s.assessment.startTopicTest(u.id, TOPIC, 'visual'); return s.assessment.submitAttempt(u.id, at.attempt_id, await answersFor(at.questions, right)); };

test('D01, D02, G09: the lesson of a beginner starts with the full worked example, and no knowledge is made up', async () => {
  const u = await beginner();
  const { choice, profile } = await personalise.startLesson(u.id, TOPIC, { kt: null });
  assert.deepEqual([choice.approach, choice.variant ?? null, choice.rule], ['worked_example', null, 'beginner']);
  assert.deepEqual([profile.knowledge.band, profile.knowledge.score], ['unknown', null]);
  const [[saved]] = await db.query('SELECT knowledge, knowledge_score FROM learner_profiles WHERE user_id = ? AND topic_id = ?', [u.id, TOPIC]);
  assert.deepEqual({ ...saved }, { knowledge: 'unknown', knowledge_score: null });
  const [[n]] = await db.query('SELECT COUNT(*) AS n FROM topic_mastery WHERE user_id = ?', [u.id]); assert.equal(n.n, 0);
  assert.equal((await lesson(u)).approach, 'worked_example', 'the same on the next visit');
  assert.equal((await personalise.getProfile(u.id, TOPIC)).recommended.rule, 'beginner');
  assert.equal((await lesson(u, 44)).approach, 'discovery', 'no worked example written: the usual fallback');
  // Others whose topic is not assessed: as before Phase 1C.
  const exempt = await person(db); await db.query("UPDATE users SET evaluation_cleared_at = NOW(), evaluation_cleared_by = 'history' WHERE id = ?", [exempt.id]);
  assert.equal((await lesson(exempt)).approach, 'discovery');
});

test('D11: the student\u2019s own choice and exam-revision mode win', async () => {
  const u = await beginner();
  assert.equal((await lesson(u, TOPIC, { revision: true })).rule, 'revision');
  const v = await beginner(); await lesson(v);
  const sw = await personalise.switchApproach(v.id, TOPIC, 'discovery');
  assert.deepEqual([sw.choice.source, sw.recommended.rule], ['student', 'beginner']);
  assert.deepEqual([(await lesson(v)).approach, (await lesson(v)).source], ['discovery', 'student']);
});

test('D04, D06: a topic test takes the place of the beginner support on that topic only; a known zero is weak, not "not assessed"', async () => {
  const u = await beginner(); await lesson(u);
  await topicTest(u, () => false);
  const { choice, profile } = await personalise.startLesson(u.id, TOPIC, { kt: null });
  assert.deepEqual([profile.knowledge.band, profile.knowledge.score, choice.rule], ['weak', 0, 'weak']);
  const v = await beginner(); await lesson(v); await topicTest(v, () => true);
  assert.equal((await lesson(v)).rule, 'strong');
  assert.equal((await lesson(v, 42)).rule, 'beginner');
  assert.equal((await gate.evaluationGateStatus(v.id)).reason, 'beginner', 'a topic test is no evaluation');
  // Through the evaluation, with this topic still "I don't know": no beginner any more, so no beginner rule.
  const w = await beginner(); await lesson(w); const at = await s.assessment.startEvaluation(w.id);
  const real = await answersFor(at.questions.filter((q) => q.topic_id !== TOPIC));
  const r = await s.assessment.submitAttempt(w.id, at.attempt_id, [...real, ...at.questions.filter((q) => q.topic_id === TOPIC).map((q) => ({ question_id: q.question_id, response: null, self_report: 'unsure' }))]);
  assert.notEqual(r.accepted, false); assert.equal((await gate.evaluationGateStatus(w.id)).reason, 'done'); assert.notEqual((await lesson(w)).rule, 'beginner');
});

test('D03, D08: every topic of the student\u2019s own semester is there to start with, "not assessed", and nothing of another one', async () => {
  const u = await beginner();
  const m = await s.assessment.getMasteryOverview(u.id);
  const topics = m.subjects.flatMap((x) => x.topics);
  assert.ok(topics.length >= 11);
  for (const t of topics) assert.deepEqual([t.state, t.starting_level, t.starting_knowledge, t.evaluation_score, t.best_topic_test_score], ['unassessed', null, null, null, null]);
  assert.deepEqual(new Set(topics.map((t) => t.topic_id)), new Set(m.current_topic_ids));
  assert.equal(Number(m.tests_completed?.evaluation ?? 0), 0, 'evalDone stays false');
});

test('D10, B12: an accepted evaluation later keeps the topic test, the lesson and the history, and ends the beginner support', async () => {
  const u = await beginner(); await lesson(u); await topicTest(u, () => true);
  await db.query('UPDATE topic_mastery SET lesson_completed_at = NOW() WHERE user_id = ? AND topic_id = ?', [u.id, TOPIC]);
  const read = async () => (await db.query('SELECT mastery_score, state, best_topic_test_score, last_topic_test_score, lesson_completed_at FROM topic_mastery WHERE user_id = ? AND topic_id = ?', [u.id, TOPIC]))[0][0];
  const before_ = { ...await read() };
  const at = await s.assessment.startEvaluation(u.id);
  await s.assessment.submitAttempt(u.id, at.attempt_id, await answersFor(at.questions, () => false));
  assert.deepEqual({ ...await read() }, before_);
  assert.equal((await gate.evaluationGateStatus(u.id)).reason, 'done');
  assert.notEqual((await lesson(u, 42)).rule, 'beginner');
  const [[n]] = await db.query("SELECT SUM(status = 'abandoned') AS a, SUM(status = 'completed') AS c FROM assessment_attempts WHERE user_id = ?", [u.id]);
  assert.deepEqual([Number(n.a), Number(n.c)], [2, 2]);
});

test('B13: the teacher sees "Beginner access" for exactly these students, with one more query for the whole list', async () => {
  const yes = await beginner(); const once = await person(db); await honest(once);
  const passed = await beginner(); const at = await s.assessment.startEvaluation(passed.id); await s.assessment.submitAttempt(passed.id, at.attempt_id, await answersFor(at.questions));
  const list = users.userService ?? users.default;
  let n = 0; const real = { e: s.pool.execute, q: s.pool.query };
  s.pool.execute = function f(...a) { n += 1; return real.e.apply(this, a); }; s.pool.query = function f(...a) { n += 1; return real.q.apply(this, a); };
  let page; try { page = await list.getAllStudents(1, 100); } finally { s.pool.execute = real.e; s.pool.query = real.q; }
  assert.equal(n, 3); // 1f87f0d: 2
  const label = (u) => page.students.find((x) => Number(x.id) === u.id).beginner_access;
  assert.deepEqual([label(yes), label(once), label(passed)], [true, false, false]);
  assert.deepEqual([(await monitor.studentStats(yes.id)).beginner_access, (await monitor.studentStats(passed.id)).beginner_access, (await monitor.studentStats(yes.id)).evaluations], [true, false, 0]);
  assert.ok(teacher);
});

test('the video panel asks the gate only while it can matter: no extra query for a student who is through it', async () => {
  const { learnerFor } = await import('../../backend/src/services/videoService.js');
  const gateReads = async (id) => {
    const seen = []; const real = s.pool.execute;
    s.pool.execute = function f(sql, ...a) { if (/evaluation_cleared_at/.test(sql)) seen.push(sql); return real.call(this, sql, ...a); };
    try { return { approach: (await learnerFor(id, TOPIC)).approach, n: seen.length }; } finally { s.pool.execute = real; }
  };
  const u = await beginner();
  assert.deepEqual(await gateReads(u.id), { approach: 'worked_example', n: 1 });
  await personalise.switchApproach(u.id, TOPIC, 'story');
  assert.deepEqual(await gateReads(u.id), { approach: 'story', n: 0 }, 'an own choice needs no gate');
  const through = await person(db); await db.query("UPDATE users SET evaluation_cleared_at = NOW(), evaluation_cleared_by = 'evaluation' WHERE id = ?", [through.id]);
  await gate.evaluationGateStatus(through.id); // as requireEvaluation does before every learning request
  assert.deepEqual(await gateReads(through.id), { approach: 'discovery', n: 0 });
});
