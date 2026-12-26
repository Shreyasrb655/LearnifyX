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
  for (const k of ['dbms_sql', 'dbms_normalization', 'dbms_transactions', 'ai_search']) for (const f of ['scene', 'approaches']) { const r = await s.script('load_content.mjs', [path.join(dir, `ise4_${k}_${f}.json`)]); assert.equal(r.code, 0, r.out); }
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

/** A class test on SQL (its three tasks) that this student has handed in, with one task wrong; it is still running for the others. */
const classTest = async (u, wrong, sql1 = null) => {
  const teacher = await person(db, { role: 'ADMIN' });
  const ct = await s.classTests.createClassTest(teacher, { title: 'Joins', subject_id: 410, topic_ids: [SQL], task_count: 3, duration_minutes: 10, starts_at: new Date().toISOString(), branch: 'ISE', semester: 4, max_warnings: 2 });
  const at = await s.classTests.joinClassTest(u, ct.id); const key = await keys(at.questions);
  if (sql1) await sqlTest(u, { 'sql-1': sql1 }, at);
  else await s.assessment.submitAttempt(u.id, at.attempt_id, await answersFor(at.questions, (i) => key.get(at.questions[i].question_id) !== wrong));
  /** The test began so long ago that it has this many seconds left. */
  const left = (seconds) => db.query('UPDATE class_tests SET starts_at = ? WHERE id = ?', [new Date(Date.now() - 600000 + seconds * 1000), ct.id]);
  return { id: ct.id, left, result: () => s.classTests.myClassTestResult(u.id, ct.id) };
};

test('a class test says nothing until its results are open: handed in early, the next idea and every state stay as they were', async () => {
  const fresh = await person(db); const known = await person(db);
  await topicTest(known, { right: ['sql-1', 'sql-2', 'sql-3'] }); await later(known); await step(known, TXN, 'acid-1');
  for (const [u, was] of [[fresh, 'new'], [known, 'shown']]) {
    const before_ = await next(u); assert.equal(before_.state['ch-join'], was);
    const ct = await classTest(u, 'sql-2');
    assert.deepEqual(await next(u), before_, 'handed in, still running');
    await ct.left(20); assert.equal((await ct.result()).ready, false); assert.deepEqual(await next(u), before_, 'just before the end');
    await ct.left(-1); assert.equal((await ct.result()).ready, true); const r = await next(u);
    assert.deepEqual([r.next.kind, r.next.idea, r.state['ch-filter'], r.state['ch-join'], r.state['ch-agg']], ['practise', 'ch-join', 'shown', 'needs_work', 'shown']);
    assert.match(r.next.reason, /In your class test/);
    await db.query("UPDATE class_tests SET status = 'cancelled' WHERE id = ?", [ct.id]); assert.deepEqual(await next(u), before_, 'the results of a cancelled test never open');
  }
});

test('while a class test is running, an evaluation and a topic test count at once, as always', async () => {
  const u = await person(db); const ct = await classTest(u, 'sql-2');
  const at = await s.assessment.startEvaluation(u.id); await s.assessment.submitAttempt(u.id, at.attempt_id, await answersFor(at.questions, () => false));
  let r = await next(u); assert.deepEqual([r.state['ch-filter'], r.state['ch-join'], r.state['ch-agg'], r.next.idea], ['needs_work', 'new', 'needs_work', 'ch-filter']); assert.match(r.next.reason, /In your evaluation/);
  await later(u); await topicTest(u, { right: ['sql-1', 'sql-2'] });
  r = await next(u); assert.deepEqual([r.state['ch-filter'], r.state['ch-join'], r.state['ch-agg'], r.next.idea], ['shown', 'shown', 'needs_work', 'ch-agg']); assert.match(r.next.reason, /In your topic test/);
  await ct.left(-1); assert.deepEqual(await next(u), r, 'the topic test is newer than the hand-in of the class test');
});

/** A topic test on SQL with these queries; a task that is not named is answered right. */
const ASC = 'SELECT name, salary FROM employees WHERE salary > 45000 ORDER BY salary ASC;';
const sqlTest = async (u, sql = {}, at_ = null) => {
  const at = at_ ?? await s.assessment.startTopicTest(u.id, SQL, 'visual'); const key = await keys(at.questions); const good = await answersFor(at.questions, () => true);
  await s.assessment.submitAttempt(u.id, at.attempt_id, at.questions.map((q, i) => { const mine = sql[key.get(q.question_id)]; return mine == null ? good[i] : { question_id: q.question_id, response: { task: 'sql_query', sql: mine } }; }));
  const [rows] = await db.query('SELECT q.task_key, x.partial_score FROM assessment_answers x JOIN assessment_questions q ON q.id = x.question_id WHERE x.attempt_id = ?', [at.attempt_id]);
  return Object.fromEntries(rows.map((r) => [r.task_key, r.partial_score == null ? null : Number(r.partial_score)]));
};
const three = (r) => [r.state['ch-filter'], r.state['ch-join'], r.state['ch-agg'], r.state['ch-order']];

test('P2-02: the right rows in the wrong order are a mistake in ordering, not in filtering; every other mistake stays where it was', async () => {
  const cases = [
    ['DESC, as asked', {}, 1, ['shown', 'shown', 'shown', 'new'], 'ch-tables'],
    ['ASC', { 'sql-1': ASC }, 0.5, ['shown', 'shown', 'shown', 'needs_work'], 'ch-order'],
    ['no ORDER BY', { 'sql-1': 'SELECT name, salary FROM employees WHERE salary > 45000' }, 0.5, ['shown', 'shown', 'shown', 'needs_work'], 'ch-order'],
    ['wrong WHERE', { 'sql-1': 'SELECT name, salary FROM employees WHERE salary > 60000 ORDER BY salary DESC' }, 0, ['needs_work', 'shown', 'shown', 'new'], 'ch-filter'],
    ['wrong columns', { 'sql-1': 'SELECT name FROM employees WHERE salary > 45000 ORDER BY salary DESC' }, 0, ['needs_work', 'shown', 'shown', 'new'], 'ch-filter'],
    ['wrong rows and wrong order', { 'sql-1': 'SELECT name, salary FROM employees ORDER BY salary ASC' }, 0, ['needs_work', 'shown', 'shown', 'new'], 'ch-filter'],
    ['no answer', { 'sql-1': '' }, 0, ['new', 'shown', 'shown', 'new'], 'ch-tables'],
    ['a query that does not run', { 'sql-1': 'SELECT nme FROM employees' }, 0, ['needs_work', 'shown', 'shown', 'new'], 'ch-filter'],
    ['wrong JOIN', { 'sql-2': 'SELECT e.name, d.dept_name FROM employees e CROSS JOIN departments d' }, 1, ['shown', 'needs_work', 'shown', 'new'], 'ch-join'],
    ['wrong aggregation', { 'sql-3': 'SELECT d.dept_name, SUM(e.salary) FROM employees e JOIN departments d ON e.dept_id = d.id GROUP BY d.dept_name' }, 1, ['shown', 'shown', 'needs_work', 'new'], 'ch-agg'],
  ];
  for (const [name, sql, score, states, idea] of cases) {
    const u = await person(db); const marks = await sqlTest(u, sql); const r = await next(u);
    assert.deepEqual([marks['sql-1'] ?? 0, three(r), r.next.idea], [score, states, idea], name);
    assert.deepEqual(Object.keys(r.ideas[0]).sort(), ['id', 'state', 'title'], 'only the state leaves the server'); assert.doesNotMatch(JSON.stringify(r), /select\b|45000|rubric|steps/i);
  }
  const u = await person(db); await sqlTest(u, { 'sql-1': ASC }); const r = await next(u);
  assert.deepEqual([r.next.kind, r.next.title], ['practise', 'Logical order & ORDER BY']); assert.match(r.next.reason, /In your topic test, your rows were right, but not in the order that was asked/);
});

test('P2-02: an ordering mistake ends with a right answer or a right check; practice leads to "Check yourself", never to the same test again', async () => {
  const u = await person(db); await sqlTest(u, { 'sql-1': ASC }); await later(u);
  for (const m of ['tables-1', 'sets-1', 'order-1']) await step(u, SQL, m);
  let r = await next(u); assert.deepEqual([r.state['ch-order'], r.next.kind, r.next.in_test], ['practised', 'check', false]);
  const { stepIdeas } = await import('../../backend/src/services/personalise/conceptRules.js'); const [[l]] = await db.query('SELECT scene, approaches FROM lessons WHERE topic_id = ?', [SQL]); const js = (v) => (typeof v === 'string' ? JSON.parse(v) : v);
  const drill = [...stepIdeas(js(l.scene), js(l.approaches).approaches)].find(([, x]) => x.check && x.idea === 'ch-order')[0];
  await step(u, SQL, drill, { approach: 'recap_drill' }); r = await next(u); assert.equal(r.state['ch-order'], 'shown', 'a right check without help');
  const v = await person(db); await sqlTest(v, { 'sql-1': ASC }); await later(v); await sqlTest(v); r = await next(v);
  assert.deepEqual([three(r), r.next.idea], [['shown', 'shown', 'shown', 'new'], 'ch-tables'], 'the mistake is gone; one right query does not show the whole idea');
});

test('the topic test on normalization with only the BCNF task wrong: 3NF was right and stays right', async () => {
  const NORM = 43; const [[t]] = await db.query('SELECT name FROM topics WHERE id = ?', [NORM]); assert.equal(t.name, 'Normalization');
  for (const [right, state] of [[['norm-1', 'norm-2'], 'shown'], [['norm-1', 'norm-3'], 'needs_work'], [['norm-1', 'norm-2', 'norm-3'], 'shown']]) {
    const u = await person(db); await topicTest(u, { right, topic: NORM }); const r = await next(u, NORM); assert.deepEqual([r.state['ch-2nf'], r.state['ch-3nf']], ['shown', state], right.join());
    if (right.length === 2) assert.equal(r.next.idea, state === 'shown' ? 'ch-1nf' : 'ch-3nf');
  }
});

test('P2-02: an old or broken record of the marking is read as before: the idea of the task', async () => {
  for (const rubric of [null, '{}', '{"steps":"x"}', '[1]', '{"steps":[null,{"label":"Right rows"}]}']) {
    const u = await person(db); await sqlTest(u, { 'sql-1': ASC });
    await db.query("UPDATE assessment_answers x JOIN assessment_attempts a ON a.id = x.attempt_id JOIN assessment_questions q ON q.id = x.question_id SET x.rubric = ? WHERE a.user_id = ? AND q.task_key = 'sql-1'", [rubric, u.id]);
    const r = await next(u); assert.deepEqual([r.state['ch-filter'], r.state['ch-order'], r.next.idea], ['needs_work', 'new', 'ch-filter'], String(rubric)); assert.match(r.next.reason, /only partly right/);
  }
});

test('P2-02: an ordering mistake in a class test says nothing before the results are open', async () => {
  const u = await person(db); const was = await next(u); const ct = await classTest(u, null, ASC);
  assert.deepEqual(await next(u), was); await ct.left(20); assert.deepEqual(await next(u), was);
  await ct.left(-1); const r = await next(u); assert.deepEqual([three(r), r.next.idea], [['shown', 'shown', 'shown', 'needs_work'], 'ch-order']); assert.match(r.next.reason, /In your class test, your rows were right/);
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
