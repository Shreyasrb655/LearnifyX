// Run with: node --test src/components/scene/approach/teach.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { SUPPORT, UNSURE, hintAfterFor, isUnsure, lockedLine, pointerFor, predictChipsOf, revealLine, solvedClean, supportOf } from './teach.js';
import { buildCheck, buildPlan } from './approachPlan.js';
import { bandOf, knowledgeFrom, selectApproach } from '../../../../../backend/src/services/personalise/profileRules.js';

const KINDS = new Proxy({}, { get: () => true }); // every scene kind is drawable here
const content = (f) => JSON.parse(readFileSync(new URL(`../../../../../backend/scripts/content/${f}`, import.meta.url), 'utf8')).topics[0];
const lesson = { scene: content('ise4_dbms_normalization_scene.json').scene, approaches: content('ise4_dbms_normalization_approaches.json').approaches };

test('the three experiences come from the plan the existing rules chose', () => {
  assert.equal(supportOf(buildPlan(lesson, 'worked_example', KINDS)), SUPPORT.FULL);
  assert.equal(supportOf(buildPlan(lesson, 'worked_example', KINDS, { variant: 'guided' })), SUPPORT.GUIDED);
  assert.equal(supportOf(buildPlan(lesson, 'problem_first', KINDS)), SUPPORT.CHALLENGE);
  for (const a of ['discovery', 'story', 'recap_drill']) assert.equal(supportOf(buildPlan(lesson, a, KINDS)), SUPPORT.NONE, a);
  assert.equal(supportOf(buildCheck(lesson, KINDS)), SUPPORT.NONE, 'Check yourself is a check');
  assert.equal(supportOf(null), SUPPORT.NONE);
});

// The knowledge values around every boundary of profileRules.js, through the real rule, to the experience.
test('knowledge 30 / 55 / 85 and every boundary land on the right experience', () => {
  const at = (score, { beginner = false } = {}) => {
    const kt = score == null ? null : { knowledge: score, level: bandOf(score), answers: 6 };
    const knowledge = knowledgeFrom({ kt, mastery: null, topicName: 'Normalization' });
    const profile = { topicName: 'Normalization', knowledge, pace: { pace: 'normal' }, engagement: { disengaged: false }, effectiveness: {} };
    const c = selectApproach(profile, { beginner, available: ['worked_example', 'problem_first', 'story', 'recap_drill'] });
    return supportOf(buildPlan(lesson, c.approach, KINDS, { variant: c.variant ?? null }));
  };
  const want = [[0, 'full'], [30, 'full'], [44, 'full'], [44.9, 'full'], [45, 'guided'], [55, 'guided'], [61, 'guided'], [61.9, 'guided'], [62, 'none'], [79, 'none'], [79.9, 'none'], [80, 'challenge'], [85, 'challenge'], [100, 'challenge']];
  for (const [score, s] of want) assert.equal(at(score), s, `knowledge ${score}`);
  assert.equal(at(null), 'none', 'no evidence: discovery, as before');
  assert.equal(at(null, { beginner: true }), 'full', 'Phase 1C beginner access: the full worked example, never the guided variant');
});

test('hints: full after the first miss, guided after the second, others as the plan says', () => {
  assert.equal(hintAfterFor(buildPlan(lesson, 'worked_example', KINDS)), 1);
  assert.equal(hintAfterFor(buildPlan(lesson, 'worked_example', KINDS, { variant: 'guided' })), 2);
  assert.equal(hintAfterFor(buildPlan(lesson, 'problem_first', KINDS)), 2);
  assert.equal(hintAfterFor({ approach: 'story', hintAfter: 1 }), 1);
});

test('the pointer: full points until a clean success, guided and challenge never point', () => {
  const m = { id: 'x', hint_target: 'split-3nf', demo: { tap: 'split-3nf' } };
  const lit = { id: 'y', highlight: ['nf3-row-T1'], hint_target: 'other' };
  assert.deepEqual(pointerFor(m, SUPPORT.FULL), ['split-3nf']);
  assert.deepEqual(pointerFor(lit, SUPPORT.FULL), ['nf3-row-T1']);
  assert.deepEqual(pointerFor(m, SUPPORT.FULL, { clean: true }), [], 'support fades after an independent success');
  assert.deepEqual(pointerFor(lit, SUPPORT.GUIDED), []);
  assert.deepEqual(pointerFor(lit, SUPPORT.CHALLENGE), []);
  assert.deepEqual(pointerFor(lit, SUPPORT.NONE), ['nf3-row-T1'], 'discovery and story: as written');
  assert.deepEqual(pointerFor({ id: 'z' }, SUPPORT.FULL), []);
});

test('a clean success is one with no miss, no hint and no demo', () => {
  assert.equal(solvedClean({ wrong: 0, hints: 0 }), true);
  assert.equal(solvedClean({ wrong: 1, hints: 0 }), false);
  assert.equal(solvedClean({ wrong: 0, hints: 1 }), false);
  assert.equal(solvedClean({ wrong: 0, hints: 0, demo: true }), false);
});

test('the 30 and the 55 student see different lessons in every chapter of every topic', () => {
  const files = ['dbms_intro', 'dbms_er', 'dbms_sql', 'dbms_normalization', 'dbms_transactions', 'ai_agents', 'ai_search', 'ai_informed', 'ai_logic', 'ai_bayes', 'ai_ml'];
  for (const f of files) {
    const l = { scene: content(`ise4_${f}_scene.json`).scene, approaches: content(`ise4_${f}_approaches.json`).approaches };
    const full = buildPlan(l, 'worked_example', KINDS);
    const guided = buildPlan(l, 'worked_example', KINDS, { variant: 'guided' });
    full.chapters.forEach((c, i) => {
      const g = guided.chapters[i];
      const beats = (ch) => ch.missions.filter((m) => m.kind === 'worked').reduce((n, m) => n + m.script.length, 0);
      assert.ok(beats(g) < beats(c), `${f} ${c.id}: the guided demo is not shorter`);
      const own = c.missions.filter((m) => !m.kind);
      assert.ok(own.length > 0, `${f} ${c.id}: no step of the student's own`);
      // Full: Steve points at the first own step; guided: nobody does.
      assert.ok(pointerFor(own[0], supportOf(full)).length > 0, `${f} ${c.id}: full support points nowhere`);
      assert.deepEqual(pointerFor(g.missions.find((m) => !m.kind), supportOf(guided)), []);
    });
    assert.notEqual(hintAfterFor(full), hintAfterFor(guided));
  }
});

test('"Not sure yet": added to every prediction, never wrong, never a misconception', () => {
  const p = { prompt: 'How many rows?', chips: [{ id: 'one', label: 'One', mc: 'nf.wrong_key' }, { id: 'two', label: 'Two' }], answer: 'two' };
  const chips = predictChipsOf(p);
  assert.deepEqual(chips.map((c) => c.id), ['one', 'two', 'unsure']);
  assert.equal(chips.at(-1).mc, undefined);
  assert.deepEqual(p.chips.map((c) => c.id), ['one', 'two'], 'the content is not changed');
  assert.deepEqual(predictChipsOf({ ...p, chips: chips }).map((c) => c.id), ['one', 'two', 'unsure'], 'never twice');
  assert.deepEqual(predictChipsOf(null), []);
  assert.equal(isUnsure(UNSURE.id), true);
  assert.equal(isUnsure('two'), false);
  assert.equal(revealLine(p, 'unsure'), "Now you know: it's Two. ");
  assert.equal(revealLine(p, 'two'), 'You called it: Two! ');
  assert.equal(revealLine(p, 'one'), "You guessed One, but it's Two. That's the surprise here. ");
  assert.equal(revealLine(p, null), '');
  assert.match(lockedLine(p, 'unsure'), /honest/);
  assert.equal(lockedLine(p, 'one'), 'One. Locked in!');
});
