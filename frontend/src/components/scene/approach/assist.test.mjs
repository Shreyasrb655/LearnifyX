// Run with: node --test src/components/scene/approach/assist.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { LEVEL, choicesFor, countMistake, helpFor, mistakeKey } from './assist.js';

const MC = { id: 'sql.join_no_on', explain: 'Without ON, every row pairs with every row.', chapter: { id: 'mc:sql.join_no_on', missions: [{}] } };
const NO_LESSON = { id: 'x.y', explain: 'Why it goes wrong.' };

test('a mistake is known by its misconception, else by its step and line', () => {
  assert.equal(mistakeKey({ mc: 'sql.join_no_on', missionId: 'a', line: 'L' }), 'mc:sql.join_no_on');
  assert.equal(mistakeKey({ missionId: 'a', line: 'L' }), 'step:a:L');
  assert.notEqual(mistakeKey({ missionId: 'a', line: 'L' }), mistakeKey({ missionId: 'b', line: 'L' }));
  assert.notEqual(mistakeKey({ missionId: 'a', line: 'L' }), mistakeKey({ missionId: 'a', line: 'M' }));
});

test('counting keeps every key apart and never changes the old memo', () => {
  const m0 = {};
  const a = countMistake(m0, 'k1');
  const b = countMistake(a.memo, 'k2');
  const c = countMistake(b.memo, 'k1');
  assert.deepEqual([a.count, b.count, c.count], [1, 1, 2]);
  assert.deepEqual(m0, {});
  assert.deepEqual(c.memo, { k1: 2, k2: 1 });
  assert.equal(countMistake(undefined, 'k').count, 1);
});

test('first time: only the line written for the mistake', () => {
  const h = helpFor(1, { line: 'That row has no match.', mc: MC, hint: 'H' });
  assert.equal(h.level, LEVEL.LINE);
  assert.deepEqual(h.say, ['That row has no match.']);
  assert.equal(h.worked, null);
  assert.deepEqual(h.choices, []);
});

test('second time: the reason and one worked step, the mini-lesson when there is one', () => {
  const h = helpFor(2, { line: 'L', mc: MC, hint: 'H', hasDemo: true });
  assert.equal(h.level, LEVEL.REASON);
  assert.deepEqual(h.say, ['L', MC.explain]);
  assert.equal(h.worked, 'mini-lesson');
  const d = helpFor(2, { line: 'L', mc: NO_LESSON, hint: 'H', hasDemo: true });
  assert.equal(d.worked, 'demo', 'a misconception without a mini-lesson shows the move once');
  assert.deepEqual(d.say, ['L', NO_LESSON.explain]);
  const u = helpFor(2, { line: 'L', hint: 'Tap the key.', hasDemo: true });
  assert.deepEqual(u.say, ['L', 'Tap the key.'], 'an untagged mistake gives the hint as the reason');
  assert.equal(u.worked, 'demo');
  assert.equal(helpFor(2, { line: 'L', hint: 'H' }).worked, null, 'nothing to show: the reason alone');
});

test('third time and later: a choice, never a free pass', () => {
  for (const n of [3, 4, 9]) {
    const h = helpFor(n, { line: 'L', mc: MC, approach: 'discovery', available: ['worked_example', 'discovery', 'story'], idea: 'ch-join' });
    assert.equal(h.level, LEVEL.CHOICE);
    assert.equal(h.worked, null);
    const ids = h.choices.map((c) => c.id);
    assert.deepEqual(ids, ['simpler', 'other', 'topic', 'retry']);
    assert.equal(h.choices[0].approach, 'worked_example');
    assert.equal(h.choices[1].approach, 'story');
    assert.ok(h.choices.slice(0, 2).every((c) => c.idea === 'ch-join'), 'both open the idea the student is stuck in');
    assert.ok(!('correct' in h) && !('pass' in h), 'the help never marks the step right');
  }
});

test('a mini-lesson runs once a visit: the same misconception again goes to the choice', () => {
  const remediated = new Set([MC.id]);
  for (const n of [1, 2, 3]) {
    const h = helpFor(n, { line: 'L', mc: MC, remediated, approach: 'problem_first', available: ['worked_example', 'discovery', 'problem_first'] });
    assert.equal(h.level, LEVEL.CHOICE, `count ${n}`);
    assert.notEqual(h.worked, 'mini-lesson');
  }
  assert.equal(helpFor(2, { mc: { ...MC, id: 'other.mc' }, remediated }).worked, 'mini-lesson', 'another misconception still gets its own');
});

test('choices: the full worked example offers "show me again"; guided and others offer every step', () => {
  const I = 'ch-join';
  assert.equal(choicesFor({ approach: 'worked_example', available: ['worked_example'], idea: I })[0].id, 'again');
  assert.equal(choicesFor({ approach: 'worked_example', variant: 'guided', available: [], idea: I })[0].id, 'simpler');
  assert.equal(choicesFor({ approach: 'problem_first', available: [], idea: I })[0].approach, 'worked_example');
  // "another way" is only offered when the topic has it, and is never the current one.
  assert.ok(!choicesFor({ approach: 'discovery', available: ['discovery'], idea: I }).some((c) => c.id === 'other'));
  for (const a of ['discovery', 'story', 'recap_drill', 'problem_first', 'worked_example']) {
    const other = choicesFor({ approach: a, available: ['worked_example', 'discovery', 'problem_first', 'story', 'recap_drill'], idea: I }).find((c) => c.id === 'other');
    assert.ok(other && other.approach !== a && other.approach !== 'worked_example', a);
  }
  assert.ok(choicesFor({}).some((c) => c.id === 'topic') && choicesFor({}).some((c) => c.id === 'retry'), 'the student can always leave or try again');
});

test('P3-01: the help opens the same idea; "another way" is never the recap, and a recap offers only to try again or leave', () => {
  const all = ['worked_example', 'discovery', 'problem_first', 'story', 'recap_drill'];
  for (const a of all) {
    for (const c of choicesFor({ approach: a, available: all, idea: 'ch-agg' })) {
      assert.notEqual(c.approach, 'recap_drill', a);
      if (c.approach) assert.equal(c.idea, 'ch-agg', `${a} ${c.id}`);
    }
  }
  // Only the recap is left as another way: none is offered.
  assert.ok(!choicesFor({ approach: 'worked_example', variant: 'guided', available: ['worked_example', 'recap_drill'], idea: 'ch-agg' }).some((c) => c.id === 'other'));
  // In a recap (no idea) nothing opens another chapter.
  assert.deepEqual(choicesFor({ approach: 'recap_drill', available: all, idea: null }).map((c) => c.id), ['topic', 'retry']);
  assert.deepEqual(helpFor(3, { line: 'L', approach: 'recap_drill', available: all }).choices.map((c) => c.id), ['topic', 'retry']);
});

test('Check yourself gets no help at all: it is a check', () => {
  for (const n of [1, 2, 3]) assert.equal(helpFor(n, { line: 'L', mc: MC, check: true, hasDemo: true }), null);
});

test('odd counts are read safely', () => {
  assert.equal(helpFor(0).level, LEVEL.LINE);
  assert.equal(helpFor(undefined).level, LEVEL.LINE);
  assert.equal(helpFor(2.7, { hint: 'H' }).level, LEVEL.REASON);
});
