// The answers a test page starts with: this device's draft wins for every question it knows (also a cleared one),
// the server's copy fills in the rest.
import test, { before } from 'node:test';
import assert from 'node:assert/strict';

let u;
before(async () => {
  const kept = new Map();
  globalThis.localStorage = { getItem: (k) => kept.get(k) ?? null, setItem: (k, v) => kept.set(k, String(v)), removeItem: (k) => kept.delete(k) };
  u = await import('../../frontend/src/components/assessment/assessmentUtils.js');
});
const saved_answers = [{ question_id: 1, response: 'A' }, { question_id: 2, response: ['B'] }, { question_id: 3, response: { task: 'sql_query', sql: 'SELECT 1' } }];

test('no draft: everything the server holds; a new test: nothing', () => {
  assert.deepEqual(u.startingAnswers({ saved_answers }, null), { 1: 'A', 2: ['B'], 3: { task: 'sql_query', sql: 'SELECT 1' } });
  assert.deepEqual(u.startingAnswers({}, null), {});
});

test('the draft wins where it has an answer, and a cleared answer stays cleared after a reload', () => {
  u.saveDraft(9, { index: 1, answers: { 1: 'C', 2: undefined, 4: 0 }, times: { 1: 3 } });
  const draft = u.readDraft(9);
  assert.deepEqual([draft.index, draft.times], [1, { 1: 3 }]);
  const start = u.startingAnswers({ saved_answers }, draft);
  assert.deepEqual(start, { 1: 'C', 2: undefined, 3: { task: 'sql_query', sql: 'SELECT 1' }, 4: 0 });
  assert.deepEqual(Object.values(start).map(u.isAnswered), [true, false, true, true]);
  u.clearDraft(9);
  assert.equal(u.readDraft(9), null);
});
