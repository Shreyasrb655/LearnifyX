// The result of a test, topic by topic, worked out from the saved answers alone, and its comparison with what a reply says.
// The marks of the saved answers are checked against the known answers by the test that uses this (one-fact.test.mjs).
import assert from 'node:assert/strict';
import { db } from './users.mjs';

/** A percentage with two decimals, half up, as the marks are stored with three: counted in whole thousandths. */
const percent = (thousandths, count) => Math.floor((thousandths * 10 * 2 + count) / (2 * count)) / 100;

/** saved: rows { topic_id, given, partial_score, is_correct } of one attempt. Returns { topic_id, score, answered, count, correct } per topic, by id. */
export function topicsOf(saved) {
  const all = new Map();
  for (const x of saved) {
    const t = all.get(Number(x.topic_id)) ?? { marks: 0, answered: 0, count: 0, correct: 0 }; all.set(Number(x.topic_id), t);
    t.count += 1; if (x.given) t.answered += 1; if (x.given && x.is_correct) t.correct += 1; t.marks += Math.round(Number(x.partial_score) * 1000);
  }
  return [...all].sort((a, b) => a[0] - b[0]).map(([id, t]) => ({ topic_id: id, score: percent(t.marks, t.count), answered: t.answered, count: t.count, correct: t.correct }));
}
/** The saved answers of an attempt. */
export const savedAnswers = async (attemptId) => (await db().query('SELECT question_id, topic_id, response IS NOT NULL AS given, partial_score, is_correct FROM assessment_answers WHERE attempt_id = ? ORDER BY position', [attemptId]))[0]
  .map((r) => ({ question_id: r.question_id, topic_id: r.topic_id, given: Boolean(r.given), partial_score: Number(r.partial_score), is_correct: Boolean(r.is_correct) }));

/** Every topic of a reply, one by one: exactly these topics, each with its score, answered, count and correct. */
export function sameTopics(said, expected, what = 'the topics') {
  const plain = (list) => [...list].map(({ topic_id, score, answered, count, correct }) => ({ topic_id, score, answered, count, correct })).sort((a, b) => a.topic_id - b.topic_id);
  assert.ok(Array.isArray(said), `${what}: no list of topics`); assert.ok(expected.length > 0, `${what}: nothing to compare with`);
  assert.deepEqual(plain(said), plain(expected), what);
}
