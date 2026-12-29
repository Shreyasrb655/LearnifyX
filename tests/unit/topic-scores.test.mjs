// The comparison behind P7-01 (tests/lib/topic-scores.mjs): it passes a right list and notices every way a list of topics can be wrong,
// also where the total of the test stays the same. Two topics: 45 with both tasks right, 46 with one right and one half right.
import '../lib/unit-env.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { sameTopics, topicsOf } from '../lib/topic-scores.mjs';

const answer = (topic, partial, given = true) => ({ topic_id: topic, partial_score: partial, is_correct: partial === 1, given });
const SAVED = [answer(46, 0.5), answer(45, 1), answer(46, 1), answer(45, 1)];
const WANT = [{ topic_id: 45, score: 100, answered: 2, count: 2, correct: 2 }, { topic_id: 46, score: 75, answered: 2, count: 2, correct: 1 }];
const reply = () => [{ ...WANT[1], name: 'Normalization', state: 'strong' }, { ...WANT[0], name: 'ER', state: 'strong' }]; // any order, with more in it
const fails = (list) => assert.throws(() => sameTopics(list, topicsOf(SAVED)), assert.AssertionError);
const changed = (id, over) => reply().map((t) => (t.topic_id === id ? { ...t, ...over } : t));

test('what is expected comes from the saved answers: marks added up per topic, half marks and answers left out included', () => {
  assert.deepEqual(topicsOf(SAVED), WANT);
  assert.deepEqual(topicsOf([answer(9, 0.333), answer(9, 0, false), answer(9, 1)]), [{ topic_id: 9, score: 44.43, answered: 2, count: 3, correct: 1 }]);
  assert.equal(topicsOf([answer(9, 0.143), answer(9, 1), answer(9, 1), answer(9, 1)])[0].score, 78.58); assert.equal(topicsOf([answer(9, 0.571), answer(9, 0), answer(9, 0), answer(9, 0)])[0].score, 14.28);
});
test('a right list passes, in any order', () => { sameTopics(reply(), topicsOf(SAVED)); sameTopics(reply().reverse(), topicsOf(SAVED)); });
for (const [what, list] of [
  ['1. a wrong score of one topic (45 at 0%, as reported)', () => changed(45, { score: 0 })],
  ['2. a topic is missing', () => reply().slice(1)],
  ['3. a topic too many', () => [...reply(), { topic_id: 47, score: 0, answered: 0, count: 0, correct: 0 }]],
  ['4. a wrong topic id', () => changed(45, { topic_id: 44 })],
  ['5. the scores of two topics swapped', () => reply().map((t) => ({ ...t, score: t.topic_id === 45 ? 75 : 100 }))],
  ['6. a wrong number of answers', () => changed(46, { answered: 1 })],
  ['7. a wrong number of questions', () => changed(46, { count: 3 })],
  ['8. a wrong number of right answers', () => changed(46, { correct: 2 })],
  ['9. the half mark is lost', () => changed(46, { score: 50 })],
  ['10. wrong scores that leave the total of the test as it is', () => reply().map((t) => ({ ...t, score: t.topic_id === 45 ? 90 : 85 }))],
  ['the same topic twice', () => [...reply(), reply()[0]]], ['a score that is text', () => changed(45, { score: '100' })], ['no list at all', () => undefined],
]) test(`the comparison fails: ${what}`, () => fails(list()));
test('nothing to compare with is a failure, not a pass', () => { assert.throws(() => sameTopics([], []), assert.AssertionError); });
