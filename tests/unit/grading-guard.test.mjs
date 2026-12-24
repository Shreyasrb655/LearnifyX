// The last line of defence: if a grader ever calls an answer "not correct" and still gives it full marks, the
// hand-in and the live monitor say so in the server log, keep the grader's score and carry on. The graders
// themselves no longer do that, so this file puts a broken one in the place of both (module hooks).
import '../lib/unit-env.mjs';
import test, { mock } from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';

registerHooks({
  load(url, context, next) {
    const r = next(url, context);
    if (/backend\/src\/services\/grading\.js$/.test(url)) return { ...r, source: String(r.source).replace('export function gradeAnswer(qtype, correct, response) {', '$&\n  if (response === "BROKEN") return { is_correct: false, partial_score: 0.9996 };') };
    if (/backend\/src\/tasks\/index\.js$/.test(url)) return { ...r, source: String(r.source).replace('export async function gradeTask(presentation, key, response, options = {}) {', '$&\n  if (response?.broken) return { is_correct: false, partial_score: 1, rubric: null };') };
    return r;
  },
});
const { default: pool } = await import('../../backend/src/config/database.js');
const { reportFullMarksWrong } = await import('../../backend/src/services/grading.js');
const { gradeAttempt } = await import('../../backend/src/services/assessmentService.js');
const { reportAnswer } = await import('../../backend/src/services/liveTestService.js');

const task = { task: 'agent_run', w: 2, h: 1, walls: [], dirt: [[1, 0]], start: [0, 0, 'E'], program: 'reflex' };
const QUESTIONS = [
  { id: 11, topic_id: 45, topic_name: 'T', subject_name: 'S', qtype: 'mcq', options: '[]', presentation: null, correct: '"A"' },
  { id: 12, topic_id: 45, topic_name: 'T', subject_name: 'S', qtype: 'task', options: null, presentation: JSON.stringify(task), correct: '{"actions":["Forward","Suck"]}' },
];
const attempt = { id: 7, user_id: 3, kind: 'topic', test_pool: 'visual', status: 'in_progress', served_question_ids: '[11,12]', total_questions: 2 };
const saved = [];
const live = new Map(); // test_live_answers: question id -> its row
const answer = async (sql, params = []) => {
  if (/^\s*INSERT INTO (assessment_answers|test_live_answers)/.test(sql)) saved.push(params);
  if (/^\s*INSERT INTO test_live_answers/.test(sql)) live.set(params[1], { question_id: params[1], response: params[3], is_correct: 0, partial_score: params[4] });
  if (/^\s*UPDATE test_live_answers/.test(sql)) { const r = live.get(params[3]); assert.equal(params[4], r.response); Object.assign(r, { is_correct: params[0], partial_score: params[1] }); }
  if (/FROM test_live_answers l JOIN/.test(sql)) return [[...live.values()].filter((r) => r.partial_score < 0).map((r) => ({ ...QUESTIONS.find((q) => q.id === r.question_id), ...r }))];
  if (/FROM assessment_attempts/.test(sql)) return [[attempt]];
  if (/FROM assessment_questions/.test(sql)) return [/WHERE id = \?/.test(sql) ? QUESTIONS.filter((q) => q.id === params[0]) : QUESTIONS];
  if (/COUNT\(\*\)/.test(sql)) return [[{ answered: 1, correct: 0, partly: 1 }]];
  return [[]];
};
const logged = async (fn) => {
  const spy = mock.method(console, 'error', () => {});
  try { const value = await fn(); return { value, lines: spy.mock.calls.map((c) => String(c.arguments[0])).filter((l) => l.startsWith('[grading]')) }; } finally { spy.mock.restore(); }
};

test('hand-in: a broken grader is logged, its score is kept and the hand-in goes through', async () => {
  saved.length = 0;
  const { value, lines } = await logged(() => gradeAttempt(7, [{ question_id: 11, response: 'BROKEN' }, { question_id: 12, response: { task: 'agent_run', actions: ['Suck'], broken: true } }], { execute: answer, query: answer }));
  assert.equal(lines.length, 2);
  assert.match(lines[0], /not correct: hand-in, attempt 7, question 11, kind mcq, partial_score 0\.9996$/);
  assert.match(lines[1], /not correct: hand-in, attempt 7, question 12, kind agent_run, partial_score 1$/);
  assert.equal(value.overallPct, 100); assert.equal(value.correctCount, 0);
  assert.deepEqual(saved.map((r) => [r[5], r[6]]), [[0, 1], [0, 1]]);
});

test('live monitor: the same, and the answer is still saved', async () => {
  live.clear();
  mock.method(pool, 'execute', answer); mock.method(pool, 'query', answer);
  const nothing = async () => {}; mock.method(pool, 'getConnection', async () => ({ execute: answer, query: answer, beginTransaction: nothing, commit: nothing, rollback: nothing, release() {} })); // an answer is saved in a transaction
  const { lines } = await logged(async () => {
    await reportAnswer({ id: 3 }, { attemptId: 7, questionId: 11, index: 0, response: 'BROKEN' });
    await reportAnswer({ id: 3 }, { attemptId: 7, questionId: 12, index: 1, response: { task: 'agent_run', actions: ['Suck'], broken: true } });
  });
  assert.equal(lines.length, 2);
  assert.match(lines[0], /live answer, attempt 7, question 11, kind mcq/); assert.match(lines[1], /live answer, attempt 7, question 12, kind agent_run/);
  assert.deepEqual([...live.values()].map((r) => [r.is_correct, r.partial_score]), [[0, 1], [0, 1]]);
});

test('nothing is logged for right answers, partial marks or no marks', async () => {
  const at = { where: 'x', attemptId: 1, questionId: 2, kind: 'mcq' };
  const { value, lines } = await logged(() => [{ is_correct: true, partial_score: 1 }, { is_correct: false, partial_score: 0.909 }, { is_correct: false, partial_score: 0 }, null, { is_correct: false }].map((g) => reportFullMarksWrong(g, at)));
  assert.deepEqual(value, [false, false, false, false, false]); assert.equal(lines.length, 0);
  const right = await logged(() => gradeAttempt(7, [{ question_id: 11, response: 'A' }, { question_id: 12, response: { task: 'agent_run', actions: ['Forward', 'Suck', 'Suck'] } }], { execute: answer, query: answer }));
  assert.equal(right.lines.length, 0); assert.equal(right.value.overallPct, 83.35); // 1 and 0.667, as stored
});
