// Averages on the teacher's pages: whole units are added and the result is rounded once. Adding decimals lost
// 0.01 at some boundaries (0 and 2.53 gave 1.26). Every check compares with whole-number arithmetic.
import '../lib/unit-env.mjs';
import test, { mock } from 'node:test';
import assert from 'node:assert/strict';
import { averageOf, meanOf } from '../../backend/src/utils/average.js';
import { overallKnowledge, fmtKnowledge } from '../../frontend/src/components/knowledge/knowledgeUtils.js';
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

test('overall and cohort knowledge: the whole number shown is the true average, rounded down once', () => {
  assert.equal(fmtKnowledge(overallKnowledge([65.2, 87.5, 20.7, 62.6].map((knowledge) => ({ knowledge, level: 'weak' })))), '59');
  const wrong = [];
  for (const l of lists(1000, 50000)) {
    const want = `${Math.floor(total(l) / (10 * l.length))}`;
    if (fmtKnowledge(overallKnowledge(l.map((x) => ({ knowledge: x / 10, level: 'weak' })))) !== want) wrong.push(['student', l]);
    if (fmtKnowledge(meanOf(l.map((x) => x / 10), 1)) !== want) wrong.push(['cohort', l]);
  }
  none(wrong);
  assert.equal(meanOf([], 1), null); assert.equal(overallKnowledge([]), null);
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
