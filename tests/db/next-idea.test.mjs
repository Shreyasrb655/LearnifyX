// "What to do next" from what the database really holds: tests that were handed in and graded, and lesson steps that were saved.
import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { openServices, person } from '../lib/in-process.mjs';
import { answersFor, useDb } from '../lib/users.mjs';
import { BACKEND } from '../lib/env.mjs';

let s; let db; let P;
const SQL = 42; const TXN = 44; const SEARCH = 46;
before(async () => {
  s = await openServices('nextidea'); db = s.db; useDb(db);
  const dir = path.join(BACKEND, 'scripts/content');
  for (const k of ['dbms', 'ai']) assert.equal((await s.script('load_content.mjs', [path.join(dir, `ise4_${k}.json`)])).code, 0);
  for (const k of ['dbms_sql', 'dbms_transactions', 'ai_search']) for (const f of ['scene', 'approaches']) { const r = await s.script('load_content.mjs', [path.join(dir, `ise4_${k}_${f}.json`)]); assert.equal(r.code, 0, r.out); }
  P = await import('../../backend/src/services/personalise/personaliseService.js');
});
after(() => s?.drop());
const next = async (u, t = SQL) => { const r = await P.nextStep(u.id, t); return { ...r, state: Object.fromEntries(r.ideas.map((x) => [x.id, x.state])) }; };
const keys = async (questions) => { const [rows] = await db.query('SELECT id, task_key FROM assessment_questions WHERE id IN (?)', [questions.map((q) => q.question_id)]); return new Map(rows.map((r) => [r.id, r.task_key])); };
/** A whole topic test. right: which task keys are answered correctly; skip: which are left empty. */
const topicTest = async (u, { right = [], skip = [], topic = SQL } = {}) => {
  const at = await s.assessment.startTopicTest(u.id, topic, 'visual'); const key = await keys(at.questions);
  const good = await answersFor(at.questions, () => true); const bad = await answersFor(at.questions, () => false);
  const list = at.questions.map((q, i) => (skip.includes(key.get(q.question_id)) ? { question_id: q.question_id, response: null } : right.includes(key.get(q.question_id)) ? good[i] : bad[i]));
  return s.assessment.submitAttempt(u.id, at.attempt_id, list);
};
const step = (u, t, mission_id, over = {}) => P.recordMission(u.id, t, { approach: 'discovery', chapter_id: 'c', mission_id, outcome: 'completed', duration_ms: 1000, wrong_moves: 0, hints: 0, ...over });
const later = (u) => db.query("UPDATE assessment_attempts SET completed_at = completed_at - INTERVAL 1 HOUR WHERE user_id = ? AND status = 'completed'", [u.id]);

test('the same score, opposite mistakes: one student practises filtering, the other joins', async () => {
  const a = await person(db); const b = await person(db);
  const [x, y] = [await topicTest(a, { right: ['sql-2', 'sql-3'] }), await topicTest(b, { right: ['sql-1', 'sql-3'] })];
  assert.equal(x.overall_pct, y.overall_pct);
  const [m, n] = [await next(a), await next(b)];
  assert.deepEqual([m.next.idea, n.next.idea, m.next.kind, n.next.kind, m.has_test], ['ch-filter', 'ch-join', 'practise', 'practise', true]);
  assert.equal((await next(b, SEARCH)).next.kind, 'start', 'an SQL result says nothing about an AI topic');
});

test('not answered is not wrong; nothing done yet: no next idea', async () => {
  const u = await person(db); assert.equal((await next(u)).next.kind, 'start');
  await topicTest(u, { right: ['sql-1'], skip: ['sql-2', 'sql-3'] });
  const r = await next(u); assert.deepEqual([r.state['ch-filter'], r.state['ch-join'], r.state['ch-agg'], r.next.kind], ['shown', 'new', 'new', 'learn']);
});

test('"I do not know this yet" in the evaluation is not a wrong answer; a wrong answer there is', async () => {
  const u = await person(db); const at = await s.assessment.startEvaluation(u.id); const key = await keys(at.questions);
  const bad = await answersFor(at.questions, () => false);
  const list = at.questions.map((q, i) => (/^sql/.test(key.get(q.question_id) ?? '') ? { question_id: q.question_id, response: null, self_report: 'unsure' } : bad[i]));
  await s.assessment.submitAttempt(u.id, at.attempt_id, list);
  assert.equal((await next(u)).next.kind, 'start');
  const search = await next(u, SEARCH); assert.deepEqual([search.next.kind, search.next.idea], ['practise', 'ch-search-run']); assert.match(search.next.reason, /In your evaluation/);
});

test('an unfinished test says nothing yet; after it, practice counts; a better test shows the idea', async () => {
  const u = await person(db); const at = await s.assessment.startTopicTest(u.id, SQL, 'visual'); assert.equal((await next(u)).next.kind, 'start');
  await s.assessment.submitAttempt(u.id, at.attempt_id, await answersFor(at.questions, () => false)); await later(u);
  assert.equal((await next(u)).next.idea, 'ch-filter');
  await step(u, SQL, 'filter-1'); assert.deepEqual([(await next(u)).state['ch-filter'], (await next(u)).next.idea], ['practised', 'ch-join']);
  await db.query('UPDATE mission_events SET created_at = created_at - INTERVAL 30 MINUTE WHERE user_id = ?', [u.id]);
  await topicTest(u, { right: ['sql-1', 'sql-2', 'sql-3'] }); const r = await next(u);
  assert.deepEqual([r.state['ch-filter'], r.state['ch-join'], r.state['ch-agg']], ['shown', 'shown', 'shown']);
  for (const m of ['tables-1', 'sets-1', 'order-1']) await step(u, SQL, m); // the ideas the topic test has no task on
  const rest = await next(u); assert.deepEqual([rest.next.kind, rest.next.idea, rest.next.in_test], ['check', 'ch-tables', false]);
});

test('a topic without a topic test: the lesson, then "Check yourself", with and without a miss', async () => {
  const u = await person(db); const scene = (await db.query('SELECT scene FROM lessons WHERE topic_id = ?', [TXN]))[0][0].scene; const chapters = (typeof scene === 'string' ? JSON.parse(scene) : scene).chapters;
  await step(u, TXN, chapters[0].missions[0].id); let r = await next(u, TXN);
  assert.deepEqual([r.has_test, r.next.kind, r.next.idea], [false, 'learn', chapters[1].id]);
  for (const c of chapters.slice(1)) await step(u, TXN, c.missions[0].id);
  r = await next(u, TXN); assert.equal(r.next.kind, 'check');
  const check = (idea, id, over) => step(u, TXN, id, { approach: 'recap_drill', chapter_id: `check:${idea}`, ...over });
  await check('ch-acid', 'rd-txn-drill-acid'); await check('ch-interleave', 'rd-txn-drill-inter', { wrong_moves: 1 }); await check('ch-locks', 'rd-txn-drill-locks');
  r = await next(u, TXN); assert.deepEqual([r.ideas.map((x) => x.state), r.next.kind, r.next.idea], [['shown', 'needs_work', 'shown'], 'practise', chapters[1].id]);
});

test('reading it changes nothing: no score, mastery, profile or event; an unknown topic is 404', async () => {
  const u = await person(db); await topicTest(u, { right: ['sql-1'] });
  const all = async () => JSON.stringify(await Promise.all(['topic_mastery', 'mission_events', 'learner_profiles', 'approach_choices'].map(async (t) => (await db.query(`SELECT * FROM ${t} WHERE user_id = ?`, [u.id]))[0])));
  const before_ = await all(); await next(u); await next(u, TXN); assert.equal(await all(), before_);
  await assert.rejects(P.nextStep(u.id, 999999), { statusCode: 404 });
});
