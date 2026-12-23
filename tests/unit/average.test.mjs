// Averages on the teacher's pages: whole units are added and the result is rounded once. Adding decimals lost
// 0.01 at some boundaries (0 and 2.53 gave 1.26). Every check compares with whole-number arithmetic.
import '../lib/unit-env.mjs';
import test, { mock } from 'node:test';
import assert from 'node:assert/strict';
import { averageOf, meanOf } from '../../backend/src/utils/average.js';
import { overallKnowledge, fmtKnowledge, summarizeKnowledge } from '../../frontend/src/components/knowledge/knowledgeUtils.js';
import { finishState } from '../../backend/src/services/ktStateStore.js';
import { classKnowledge } from '../../backend/src/services/monitorService.js';
import { knowledgeToContext, onlyCurrentTopics } from '../../backend/src/services/steveService.js';
import { bandOf } from '../../backend/src/services/personalise/profileRules.js';
import { onePlace } from '../../frontend/src/components/admin/onePlace.js';

/** Repeatable random lists of 1 to 40 whole units from 0 to max. */
function* lists(max, count) {
  let s = 20261223;
  const next = () => { s = (s * 48271) % 2147483647; return s / 2147483647; };
  for (let i = 0; i < count; i += 1) yield Array.from({ length: 1 + Math.floor(next() * 40) }, () => Math.floor(next() * (max + 1)));
}
const total = (l) => l.reduce((a, b) => a + b, 0);
const halfUp = (t, n) => Math.floor((2 * t + n) / (2 * n));
const none = (wrong) => assert.deepEqual(wrong.slice(0, 3), [], `${wrong.length} wrong`);

test('class average: the reported case, one student, nobody, and database text', () => {
  assert.equal(averageOf([0, 2.53], 2), 1.27);
  assert.deepEqual([averageOf([78.58], 2), averageOf([], 2), averageOf(['0.00', '2.53'], 2), averageOf([100, 100, 100], 2)], [78.58, null, 1.27, 100]);
});

test('class average: every pair of hundredths up to 11.40, and long lists, match whole-number arithmetic', () => {
  const wrong = [];
  for (let a = 0; a <= 1140; a += 1) for (let b = a; b <= 1140; b += 1) if (averageOf([a / 100, b / 100], 2) !== halfUp(a + b, 2) / 100) wrong.push([a, b]);
  for (const l of lists(10000, 50000)) if (averageOf(l.map((x) => x / 100), 2) !== halfUp(total(l), l.length) / 100) wrong.push(l);
  none(wrong);
});

test('the class results use it', async () => {
  const { default: pool } = await import('../../backend/src/config/database.js');
  const row = (id, score) => ({ id, user_id: id, status: 'completed', score_pct: score, correct_count: 0, total_questions: 4, first_name: 'T', last_name: `${id}`, graded_answered: 1, live_answered: 1, focus_lost: 0 });
  const m = mock.method(pool, 'execute', async (sql) => {
    if (/FROM assessment_attempts a JOIN users/.test(sql)) return [[row(1, '0.00'), row(2, '2.53')]];
    if (/FROM class_tests/.test(sql)) return [[{ id: 7, title: 'T', question_ids: '[]', topic_ids: '[]', status: 'scheduled', starts_at: new Date(), duration_minutes: 10 }]];
    return [[]];
  });
  try {
    const { classTestResults } = await import('../../backend/src/services/classTestService.js');
    assert.equal((await classTestResults(7)).summary.average_pct, 1.27);
  } finally { m.mock.restore(); }
});

test('overall knowledge, from the topics and from a saved state: the whole number shown is the true average, rounded down once', () => {
  assert.equal(fmtKnowledge(overallKnowledge([65.2, 87.5, 20.7, 62.6].map((knowledge) => ({ knowledge, level: 'weak' })))), '59');
  const wrong = [];
  for (const l of lists(1000, 50000)) {
    const want = `${Math.floor(total(l) / (10 * l.length))}`;
    if (fmtKnowledge(overallKnowledge(l.map((x) => ({ knowledge: x / 10, level: 'weak' })))) !== want) wrong.push(['student', l]);
    if (fmtKnowledge(finishState({ topics: l.map((x) => ({ knowledge: x / 10, level: 'weak' })) }).overall.knowledge) !== want) wrong.push(['saved', l]);
  }
  none(wrong);
  assert.equal(meanOf([], 0), null); assert.equal(overallKnowledge([]), null);
});

test('the student’s Subjects pages and dashboard: the same average as every other page', () => {
  const k = (tenths) => ({ byTopic: new Map(tenths.map((x, i) => [i, { knowledge: x / 10, level: bandOf(x / 10), answers: 2 }])) });
  const topics = (tenths) => [...tenths.map((x, id) => ({ id })), { id: 999 }]; // and one not started
  assert.equal(summarizeKnowledge(topics([652, 875, 207, 626]), k([652, 875, 207, 626])).avg, 59);
  const wrong = [];
  for (const l of lists(1000, 50000)) if (summarizeKnowledge(topics(l), k(l)).avg !== Math.floor(total(l) / (10 * l.length))) wrong.push(l);
  none(wrong);
  assert.deepEqual(summarizeKnowledge(topics([]), k([])), { topicCount: 1, started: 0, avg: null, weak: 0, developing: 0, strong: 0 });
});

test('58.95 is 58 and 61.95 is 61 and Weak: the saved state and what Steve is told', () => {
  for (const [topics, number, level] of [[[58.9, 59], 58, 'Weak'], [[61.9, 62], 61, 'Weak'], [[62, 62], 62, 'Developing'], [[79.9, 80], 79, 'Developing'], [[80, 80], 80, 'Strong']]) {
    const state = finishState({ answers: 4, topics: topics.map((knowledge, i) => ({ topic_id: i, topic_name: `T${i}`, knowledge, level: bandOf(knowledge) })) });
    assert.equal(state.overall.knowledge, (topics[0] * 10 + topics[1] * 10) / 20);
    assert.match(knowledgeToContext(onlyCurrentTopics(state, [0, 1])), new RegExp(`^Overall knowledge: ${number}/100\nOverall level: ${level}$`, 'm'));
  }
  assert.equal(finishState({ topics: [{ level: 'unassessed', knowledge: null }] }).overall.knowledge, null);
});

test('class knowledge: from students’ four-decimal figures, the whole number shown is the true average', () => {
  const student = (tenths) => ({ knowledge: averageOf(tenths.map((x) => x / 10), 4), knowledge_summary: { weak: tenths.length, developing: 0, strong: 0 } });
  // 58 1/3, 59 1/3 and 59 1/3 make exactly 59
  assert.equal(fmtKnowledge(classKnowledge([[583, 583, 584], [593, 593, 594], [593, 593, 594]].map(student))), '59');
  assert.equal(classKnowledge([]), null);
  let s = 20261224; const next = () => { s = (s * 48271) % 2147483647; return s / 2147483647; };
  const wrong = [];
  for (let i = 0; i < 100000; i += 1) {
    const all = Array.from({ length: 1 + Math.floor(next() * (i % 2 ? 6 : 60)) }, () => Array.from({ length: 1 + Math.floor(next() * 11) }, () => Math.floor(next() * 1001)));
    const parts = all.reduce((n, l) => n + total(l) * (27720 / l.length), 0); // 27720: divisible by 1 to 11
    if (fmtKnowledge(classKnowledge(all.map(student))) !== `${Math.floor(parts / (277200 * all.length))}`) wrong.push(all);
  }
  none(wrong);
});

test('average engagement is rounded once: 989 over 20 students is 49%, not 50%', () => {
  assert.equal(Math.round(meanOf([...Array(19).fill(49), 58], 0)), 49);
});

test('one decimal on the analytics page: the database average, halves up', () => {
  assert.deepEqual(['60.150000', '60.149999', 1.05, '99.950000', '0', 100].map(onePlace), ['60.2', '60.1', '1.1', '100.0', '0.0', '100.0']);
  const wrong = [];
  for (let t = 0; t <= 10000; t += 1) if (onePlace(`${(t / 100).toFixed(2)}0000`) !== (halfUp(t, 10) / 10).toFixed(1)) wrong.push(t);
  none(wrong);
});
