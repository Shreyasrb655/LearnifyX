// Run with: node --test src/components/evaluation/coachLines.test.mjs
// Phase 13 B2: Steve in the evaluation encourages from progress, time and effort only. These checks
// prove his line, pose and mood cannot depend on the learner's answer or on whether it is right.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { coachLine, CALM_POSES, CALM_MOODS, CTX_FIELDS } from './coachLines.js';

const EVENTS = ['start', 'resume', 'question', 'answered', 'idle'];

// Every combination of the context Steve can see, over a 22-question test.
function* contexts() {
  for (const total of [1, 5, 22])
    for (let index = 0; index < total; index++)
      for (let answered = 0; answered <= total; answered++)
        for (const secondsOnQuestion of [0, 10, 30])
          for (const newSubject of [false, true])
            for (const idleLevel of [1, 2])
              yield { index, total, answered, secondsOnQuestion, elapsedSeconds: 300, subject: 'DBMS', newSubject, idleLevel };
}

test('coach only reads progress, time and effort fields', () => {
  for (const f of CTX_FIELDS) assert.doesNotMatch(f, /answer[^e]|response|correct|right|wrong|score|grade/i, f);
});

test('poses and moods are calm; no result reactions', () => {
  for (const p of ['celebrate', 'oops', 'encourage', 'lean', 'point']) assert.ok(!CALM_POSES.includes(p), p);
  for (const m of ['celebrate', 'oops', 'cheerup']) assert.ok(!CALM_MOODS.includes(m), m);
  let n = 0;
  for (const ctx of contexts()) for (const e of EVENTS) {
    const l = coachLine(e, ctx);
    if (!l) continue;
    n++;
    assert.ok(CALM_POSES.includes(l.pose), `${e} pose ${l.pose}`);
    assert.ok(CALM_MOODS.includes(l.mood), `${e} mood ${l.mood}`);
    // Encouragement only: never judges, never hints.
    assert.doesNotMatch(l.text, /\b(correct|right|wrong|mistake|hint|answer is|try again|oops)\b/i, l.text);
  }
  assert.ok(n > 1000, `checked ${n} lines`);
});

test('a right and a wrong answer at the same moment get the same Steve', () => {
  const verdicts = [
    { response: 'A', correct: 'A', is_correct: true, partial_score: 1, score: 100 },
    { response: 'C', correct: 'A', is_correct: false, partial_score: 0, score: 0 },
  ];
  for (const ctx of contexts()) for (const e of EVENTS) {
    const base = JSON.stringify(coachLine(e, ctx));
    for (const v of verdicts) assert.equal(JSON.stringify(coachLine(e, { ...ctx, ...v })), base);
  }
});

test('progress milestones', () => {
  assert.equal(coachLine('answered', { total: 22, answered: 11 }).text, 'Halfway there!');
  assert.equal(coachLine('answered', { total: 22, answered: 1 }).text, 'Nice start.');
  assert.equal(coachLine('answered', { total: 22, answered: 19 }).text, 'Just three to go.');
  assert.match(coachLine('answered', { total: 22, answered: 22 }).text, /every question/);
  assert.match(coachLine('answered', { total: 22, answered: 5, secondsOnQuestion: 40 }).text, /Nice focus/);
  assert.equal(coachLine('answered', { total: 22, answered: 5, secondsOnQuestion: 5 }), null);
  assert.match(coachLine('idle', { index: 3, idleLevel: 1 }).text, /Take your time/);
  assert.equal(coachLine('question', { index: 21, total: 22 }).id, 'last');
  assert.equal(coachLine('question', { index: 4, total: 22, newSubject: true, subject: 'AI' }).text, 'On to AI now.');
  assert.equal(coachLine('question', { index: 4, total: 22 }), null);
});

test('the evaluation runner never hands the coach an answer', () => {
  const src = readFileSync(new URL('./EvaluationRunner.jsx', import.meta.url), 'utf8');
  const calls = [...src.matchAll(/coachLine\(([^)]*)\)/g)].map((m) => m[1]);
  assert.ok(calls.length >= 1, 'runner uses coachLine');
  for (const c of calls) assert.doesNotMatch(c, /answers|value|response|correct/, c);
  // The coach component gets the line only.
  assert.match(src, /<EvalCoach line=\{coach\}/);
});
