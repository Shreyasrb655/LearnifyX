// "What to do next" (backend/src/services/personalise/conceptRules.js) with the real lessons, and the plan of "Check yourself".
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { ROOT } from '../lib/env.mjs';
import { TASKS } from '../../backend/src/tasks/bank.js';
import { ORDER_IDEA, TASK_IDEA, ideasOf, nextIdea, orderOf, stepIdeas } from '../../backend/src/services/personalise/conceptRules.js';
import { gradeResult } from '../../backend/src/tasks/logic/sqlTask.js';
import { APPROACH_ORDER, buildCheck, buildPlan, chapterOf } from '../../frontend/src/components/scene/approach/approachPlan.js';
import { stepLink } from '../../frontend/src/components/scene/approach/nextStep.js';

const dir = path.join(ROOT, 'backend/scripts/content');
const read = (f) => JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8')).topics[0];
const LESSONS = fs.readdirSync(dir).filter((f) => /^ise4_.*_scene\.json$/.test(f)).map((f) => {
  const s = read(f); return { name: s.name, scene: s.scene, approaches: read(f.replace('_scene', '_approaches')).approaches };
});
const of = (name) => LESSONS.find((l) => l.name === name);
const SQL = of('SQL and Relational Algebra'); const TXN = of('Transactions and Concurrency Control');
const day = (n) => new Date(Date.UTC(2026, 11, n));
const ask = (l, { answers = [], missions = [] } = {}) => { const ideas = ideasOf({ scene: l.scene, approaches: l.approaches.approaches, answers, missions }); return { ideas, next: nextIdea(ideas), state: Object.fromEntries(ideas.map((x) => [x.id, x.state])) }; };
const took = (at, marks, kind = 'topic') => Object.entries(marks).map(([task_key, m]) => ({ task_key, is_correct: m === 1 ? 1 : 0, partial_score: m, at, kind }));
const SCENES = new Proxy({}, { get: () => ({}) }); // every scene is drawn (registry.js needs a browser)
const did = (at, mission_id, over = {}) => ({ mission_id, wrong_moves: 0, at, ...over });

test('11 lessons, 37 ideas; every task of the bank checks an idea of its own topic, and every idea named is real', () => {
  assert.equal(LESSONS.length, 11);
  assert.equal(LESSONS.reduce((n, l) => n + l.scene.chapters.length, 0), 37); // Phase 4: Normalization has BCNF as its fourth idea
  for (const t of TASKS) assert.ok(of(t.topic).scene.chapters.some((c) => c.id === TASK_IDEA[t.id]), `${t.id} -> ${TASK_IDEA[t.id]}`);
  assert.deepEqual(Object.keys(TASK_IDEA).sort(), TASKS.map((t) => t.id).sort());
});

test('every lesson step of every approach belongs to the idea at the same place; every idea has drill questions to check it', () => {
  for (const l of LESSONS) {
    const steps = stepIdeas(l.scene, l.approaches.approaches);
    const kinds = l.scene.chapters.map((c) => c.scene.kind);
    for (const a of ['worked_example', 'problem_first', 'story']) {
      const chapters = l.approaches.approaches[a].chapters;
      assert.deepEqual(chapters.map((c) => c.scene.kind), kinds, `${l.name} ${a}: the same scenes in the same order`);
      chapters.forEach((c, i) => c.missions.filter((m) => !m.kind).forEach((m) => assert.equal(steps.get(m.id).idea, l.scene.chapters[i].id, m.id)));
    }
    const checks = [...steps.values()].filter((s) => s.check && s.idea).map((s) => s.idea);
    assert.deepEqual(checks, l.scene.chapters.map((c) => c.id), `${l.name}: one check for each idea`);
  }
});

test('two students with the same score but opposite mistakes get different next ideas', () => {
  const a = ask(SQL, { answers: took(day(1), { 'sql-1': 0, 'sql-2': 1, 'sql-3': 1 }) });
  const b = ask(SQL, { answers: took(day(1), { 'sql-1': 1, 'sql-2': 0, 'sql-3': 1 }) });
  assert.deepEqual([a.next.kind, a.next.idea], ['practise', 'ch-filter']);
  assert.deepEqual([b.next.kind, b.next.idea], ['practise', 'ch-join']);
  assert.match(b.next.reason, /your topic test, the task on "Joins" was not right yet/);
  assert.match(ask(SQL, { answers: took(day(1), { 'sql-2': 0.5 }) }).next.reason, /only partly right/);
});

test('nothing known is not the same as wrong: no evidence at all gives no next idea, a new idea comes after a wrong one', () => {
  assert.deepEqual(ask(SQL).next, { kind: 'start', idea: null, title: null, reason: null });
  assert.ok(Object.values(ask(SQL).state).every((s) => s === 'new'));
  const x = ask(SQL, { answers: took(day(1), { 'sql-3': 0 }) });
  assert.equal(x.next.idea, 'ch-agg', 'not the first chapter, which is only new'); assert.equal(x.state['ch-tables'], 'new');
  const all = ask(SQL, { answers: took(day(1), { 'sql-1': 1, 'sql-2': 1, 'sql-3': 1 }) });
  assert.deepEqual([all.next.kind, all.next.idea], ['learn', 'ch-tables']);
});

test('a topic says nothing about another: SQL marks do not touch an AI topic', () => {
  const x = ask(of('Problem Solving and Search'), { answers: took(day(1), { 'sql-1': 0, 'sql-2': 0, 'norm-1': 0 }) });
  assert.equal(x.next.kind, 'start');
});

test('wrong, practised, checked again: needs work -> practised -> shown, and back when a later check goes wrong', () => {
  const wrong = took(day(1), { 'sql-2': 0 });
  assert.equal(ask(SQL, { answers: wrong }).state['ch-join'], 'needs_work');
  const practice = [did(day(2), 'join-1')];
  assert.equal(ask(SQL, { answers: wrong, missions: practice }).state['ch-join'], 'practised');
  assert.equal(ask(SQL, { answers: wrong, missions: [did(new Date(day(1) - 1000), 'join-1')] }).state['ch-join'], 'needs_work', 'practice from before the test does not count');
  const again = [...wrong, ...took(day(3), { 'sql-2': 1 })];
  assert.equal(ask(SQL, { answers: again, missions: practice }).state['ch-join'], 'shown');
  assert.equal(ask(SQL, { answers: [...again].reverse(), missions: practice }).state['ch-join'], 'shown', 'the order they are read in does not matter');
  assert.equal(ask(SQL, { answers: [...again, ...took(day(4), { 'sql-2': 0 })], missions: practice }).state['ch-join'], 'needs_work');
});

test('P2-02: the marking of an SQL answer tells an ordering mistake apart, for any task that asks for an order', () => {
  const key = { columns: 1, rows: [[3], [2], [1]], ordered: true }; const mark = (rows, k = key) => gradeResult(k, { columns: rows[0].length, rows }).rubric;
  const down = mark([[3], [2], [1]]); const up = mark([[1], [2], [3]]);
  assert.deepEqual([orderOf(down), orderOf(up), orderOf(JSON.stringify(up)), orderOf(mark([[1], [2]])), orderOf(mark([[1, 1]])), orderOf(gradeResult(key, { error: 'x' }).rubric), orderOf(mark([[1], [2], [3]], { ...key, ordered: false }))], ['right', 'wrong', 'wrong', null, null, null, null]);
  for (const bad of [null, undefined, '', '{', 7, [], {}, { steps: 'x' }, { steps: [null, 3] }]) assert.equal(orderOf(bad), null);
  assert.ok(SQL.scene.chapters.some((c) => c.id === ORDER_IDEA)); assert.ok(!Object.values(TASK_IDEA).includes(ORDER_IDEA), 'the topic test has no task about ordering alone');
  const sql = (n, task_key, rubric, at = {}) => ({ task_key, rubric, is_correct: rubric === down ? 1 : 0, partial_score: rubric === down ? 1 : 0.5, at: day(n), kind: 'topic', ...at });
  const states = (answers, missions = []) => { const s = ask(SQL, { answers, missions }).state; return [s['ch-filter'], s['ch-join'], s['ch-order']]; };
  assert.deepEqual(states([sql(1, 'sql-1', up)]), ['shown', 'new', 'needs_work']); assert.deepEqual(states([sql(1, 'sql-2', up)]), ['new', 'shown', 'needs_work'], 'not only sql-1');
  assert.deepEqual(states([sql(1, 'sql-1', up), sql(2, 'sql-1', down)]), ['shown', 'new', 'new']); assert.deepEqual(states([sql(1, 'sql-1', down), sql(2, 'sql-1', up)]), ['shown', 'new', 'needs_work']);
  assert.deepEqual(states([sql(1, 'sql-1', up), sql(1, 'sql-2', down)]), ['shown', 'shown', 'needs_work'], 'one test: both must be right');
  const drill = [...stepIdeas(SQL.scene, SQL.approaches.approaches)].find(([, s]) => s.check && s.idea === ORDER_IDEA)[0];
  assert.equal(states([sql(1, 'sql-1', up)], [did(day(2), drill)])[2], 'shown'); assert.equal(states([sql(2, 'sql-1', up)], [did(day(1), drill)])[2], 'needs_work');
  assert.equal(states([sql(2, 'sql-1', up), sql(3, 'sql-1', down)], [did(day(1), drill)])[2], 'shown', 'what was shown before the mistake is back');
});

test('two tasks of one test on the same idea: shown only when both are right', () => {
  const run = (a, b) => ask(of('Problem Solving and Search'), { answers: took(day(1), { 'search-1': a, 'search-2': b }) }).state['ch-search-run'];
  assert.deepEqual([run(1, 1), run(0, 1), run(1, 0), run(0, 0)], ['shown', 'needs_work', 'needs_work', 'needs_work']);
});

test('the BCNF task asks for more than 3NF: right, it shows 3NF too; wrong, it says nothing about 3NF, and it never hides a mistake there', () => {
  const run = (...tests) => ask(of('Normalization'), { answers: tests.flatMap((m, i) => took(day(i + 1), m)) }).state['ch-3nf'];
  assert.deepEqual([run({ 'norm-2': 1, 'norm-3': 0 }), run({ 'norm-3': 0, 'norm-2': 1 }), run({ 'norm-2': 0, 'norm-3': 1 }), run({ 'norm-2': 0, 'norm-3': 0 }), run({ 'norm-3': 0 }), run({ 'norm-3': 1 })], ['shown', 'shown', 'needs_work', 'needs_work', 'new', 'shown']);
  assert.deepEqual([run({ 'norm-2': 1 }, { 'norm-3': 0.67 }), run({ 'norm-2': 0 }, { 'norm-3': 0 })], ['shown', 'needs_work']);
  assert.match(TASKS.find((t) => t.id === 'norm-3').prompt, /BCNF/); assert.deepEqual(TASKS.filter((t) => /BCNF/.test(t.prompt)).map((t) => t.id), ['norm-3']);
});

test('a drill without a miss shows the idea, one with a miss does not; the lesson before it is only practice', () => {
  const x = (wrong_moves, more = []) => ask(TXN, { missions: [did(day(1), 'rd-txn-drill-locks', { wrong_moves }), ...more] });
  assert.equal(x(0).state['ch-locks'], 'shown');
  const miss = x(1); assert.equal(miss.state['ch-locks'], 'needs_work');
  assert.deepEqual([miss.next.kind, miss.next.idea], ['practise', 'ch-locks']); assert.match(miss.next.reason, /You missed a question on "Locks and 2PL"/);
  assert.equal(x(1, [did(day(2), 'pf-txn-locks-x')]).state['ch-locks'], 'practised');
  assert.equal(ask(TXN, { missions: [did(day(1), 'pf-txn-locks-x')] }).state['ch-locks'], 'practised', 'a challenge of the lesson says what to press, so it is practice');
});

test('one drill over all ideas: without a miss it shows them all, a miss does not say which one', () => {
  const run = (wrong_moves) => Object.values(ask(of('Reasoning under Uncertainty'), { missions: [did(day(1), 'rd-drill', { wrong_moves })] }).state);
  assert.deepEqual([run(0), run(2)], [['shown', 'shown', 'shown'], ['practised', 'practised', 'practised']]);
});

test('all practised -> check; all shown -> done', () => {
  const steps = stepIdeas(TXN.scene, TXN.approaches.approaches);
  const lesson = TXN.scene.chapters.flatMap((c) => c.missions).map((m) => did(day(1), m.id));
  const x = ask(TXN, { missions: lesson }); assert.ok(x.ideas.every((i) => i.state === 'practised')); assert.deepEqual([x.next.kind, x.next.idea], ['check', TXN.scene.chapters[0].id]);
  const checks = [...steps].filter(([, s]) => s.check && s.idea).map(([id]) => did(day(2), id));
  assert.equal(x.next.in_test, false);
  const y = ask(TXN, { missions: [...lesson, ...checks] }); assert.ok(y.ideas.every((i) => i.state === 'shown')); assert.equal(y.next.kind, 'done');
  // A topic test checks some ideas only. Full marks there, and the rest needs "Check yourself", not the same test again.
  const tasks = ['sql-1', 'sql-2', 'sql-3']; const sql = SQL.scene.chapters.flatMap((c) => c.missions).map((m) => did(day(1), m.id));
  const before = nextIdea(ask(SQL, { missions: sql }).ideas, tasks); assert.deepEqual([before.kind, before.idea, before.in_test], ['check', 'ch-filter', true]);
  const after = nextIdea(ask(SQL, { missions: sql, answers: took(day(2), { 'sql-1': 1, 'sql-2': 1, 'sql-3': 1 }) }).ideas, tasks);
  assert.deepEqual([after.kind, after.idea, after.in_test], ['check', 'ch-tables', false]);
  assert.equal(stepLink({ topic_id: 42, has_test: true, next: after }).to, '/topics/42?check=1');
});

test('a lesson without scenes, unknown steps and unknown tasks change nothing', () => {
  assert.deepEqual(ideasOf({ scene: null, approaches: null, answers: took(day(1), { 'sql-1': 0 }), missions: [did(day(1), 'x')] }), []);
  assert.equal(nextIdea([]).kind, 'start');
  assert.equal(ask(SQL, { answers: took(day(1), { gone: 0 }), missions: [did(day(1), 'gone')] }).next.kind, 'start');
});

test('"Check yourself": every topic has questions on each idea, and the server knows every step of it', () => {
  for (const l of LESSONS) {
    const plan = buildCheck(l, SCENES); const steps = stepIdeas(l.scene, l.approaches.approaches);
    assert.ok(plan?.check, l.name); assert.deepEqual(plan.misconceptions, {});
    assert.deepEqual(plan.chapters.map((c) => c.title), l.scene.chapters.map((c) => c.title));
    plan.chapters.forEach((c, i) => {
      assert.equal(c.missions.length, 1); const [m] = c.missions;
      assert.ok(c.id.length <= 64 && m.id.length <= 64); assert.ok(m.questions.length >= 1);
      assert.deepEqual(steps.get(m.id), { idea: l.scene.chapters[i].id, check: true }, `${l.name} ${m.id}`);
    });
    const all = l.approaches.approaches.recap_drill.chapters.flatMap((c) => c.missions).filter((m) => m.kind === 'drill').flatMap((m) => m.questions.map((q) => q.id));
    assert.deepEqual(plan.chapters.flatMap((c) => c.missions[0].questions.map((q) => q.id)), all, `${l.name}: every question once, in order`);
  }
  assert.equal(buildCheck({ scene: SQL.scene, approaches: null }, SCENES), null);
});

test('a link to an idea opens its chapter in every approach but the recap, which has other chapters', () => {
  for (const l of LESSONS) for (const a of APPROACH_ORDER) {
    const plan = buildPlan(l, a, SCENES);
    l.scene.chapters.forEach((c, i) => assert.equal(chapterOf(l, plan, c.id), a === 'recap_drill' ? -1 : i, `${l.name} ${a} ${c.id}`));
    assert.equal(chapterOf(l, plan, 'no-such'), -1);
  }
  const to = (kind, has_test) => stepLink({ topic_id: 42, has_test, next: { kind, idea: 'ch-join', title: 'Joins' } });
  assert.deepEqual([to('practise', true).to, to('learn', true).to, to('check', true).to, to('check', false).to, to('done', true), to('start', true), stepLink()],
    ['/topics/42?chapter=ch-join', '/topics/42?chapter=ch-join', '/assessments/topic/42', '/topics/42?check=1', null, null, null]);
});

// Phase 4: BCNF, the fourth idea of Normalization. The server is not changed: what it says follows from the content alone.
test('BCNF: a new idea after the three shown ones; its steps and its drill question are BCNF evidence; the BCNF task still is not (known limitation)', () => {
  const l = of('Normalization'); assert.deepEqual(l.scene.chapters.map((c) => c.id), ['ch-1nf', 'ch-2nf', 'ch-3nf', 'ch-bcnf']);
  const steps = stepIdeas(l.scene, l.approaches.approaches);
  for (const id of ['bcnf-1', 'we-bcnf-3', 'pf-bcnf-4', 'pf-tr-bcnf', 'we-tr-bcnf', 'st-bcnf-5']) assert.equal(steps.get(id).idea, 'ch-bcnf', id);
  assert.deepEqual(steps.get('rd-ch-bcnf-drill'), { idea: 'ch-bcnf', check: true });
  const shown = ['rd-ch-1nf-drill', 'rd-ch-2nf-drill', 'rd-ch-3nf-drill'].map((id) => did(day(2), id));
  let r = ask(l, { missions: shown }); assert.deepEqual([r.state, r.next.kind, r.next.idea], [{ 'ch-1nf': 'shown', 'ch-2nf': 'shown', 'ch-3nf': 'shown', 'ch-bcnf': 'new' }, 'learn', 'ch-bcnf']);
  r = ask(l, { missions: [...shown, did(day(3), 'bcnf-4')] }); assert.deepEqual([r.state['ch-bcnf'], r.next.kind, r.next.idea], ['practised', 'check', 'ch-bcnf']);
  r = ask(l, { missions: [...shown, did(day(3), 'rd-ch-bcnf-drill')] }); assert.deepEqual([r.state['ch-bcnf'], r.next.kind], ['shown', 'done']);
  // Known limitation: the topic test's BCNF task (norm-3) is linked to 3NF in the server, which Phase 4 does not change.
  r = ask(l, { answers: took(day(4), { 'norm-3': 1 }), missions: shown }); assert.equal(r.state['ch-bcnf'], 'new');
});
