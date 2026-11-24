// Run with: node --test src/components/scene/approach/approach.test.mjs
// Phase 11 harness: plays every step of every approach (and every misconception mini-lesson) against
// the scene logic, in the order the engine runs them. Discovery is the scene itself and stays covered
// by scene.test.mjs; here its misconception triggers are checked.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { evaluate, getPath } from '../engine/conditions.js';
import { judgeMove } from '../engine/reactions.js';
import * as bayesDots from '../scenes/BayesDotsScene.logic.js';
import {
  APPROACH_ORDER, availableApproaches, buildPlan, chipMisconception, nextMissionIndex, openTheory, stepKind, trackMisconception, clearMisconception,
} from './approachPlan.js';

const SCENES = { bayes_dots: bayesDots };
const content = (file) => JSON.parse(readFileSync(new URL(`../../../../../backend/scripts/content/${file}`, import.meta.url), 'utf8')).topics[0];
const TOPICS = [
  { name: 'Bayes', scene: content('ise4_ai_bayes_scene.json').scene, approaches: content('ise4_ai_bayes_approaches.json').approaches },
];
const full = (mod, s) => ({ ...s, ...mod.derive(s) });

// Index of a dot in a group ('tp', 'fn', 'fp', 'tn') for the current state: wrong taps without magic numbers.
const dotOf = (s, kind) => bayesDots.groups(s).g.findIndex((k) => k === kind);
const tapNonFp = (s) => ({ type: 'tapDot', i: Math.max(dotOf(s, 'tp'), dotOf(s, 'tn')) });
const tapTp = (s) => ({ type: 'tapDot', i: dotOf(s, 'tp') });
const guess = (value) => [{ type: 'setGuess', value, live: true }, { type: 'checkGuess' }];

// The moves that solve each mission.
const SOLUTIONS = {
  'we-1-try': [{ type: 'showDisease' }, { type: 'applyTest' }, { type: 'group' }, ...guess(67)],
  'we-1-vary': [{ type: 'applyTest' }, { type: 'group' }, ...guess(50)],
  'we-2-try': [{ type: 'setPrev', value: 30, live: true }, ...guess(79)],
  'we-2-vary': [{ type: 'setPrev', value: 5, live: true }, ...guess(32)],
  'we-3-try': [{ type: 'applyTest' }, ...guess(67)],
  'we-3-vary': [{ type: 'setPop', pop: 1000, prev: 0.1 }, ...guess(9)],
  'pf-1': [{ type: 'showDisease' }, { type: 'applyTest' }, { type: 'group' }, ...guess(54)],
  'pf-1-t1': [{ type: 'group' }],
  'pf-1-t2': [{ type: 'pickGiven', pile: 'positives' }],
  'pf-1-x': [{ type: 'applyTest' }, ...guess(74)],
  'pf-2': [{ type: 'setPrev', value: 33, live: true }],
  'pf-2-t1': [{ type: 'setPrev', value: 10, live: true }],
  'pf-2-x': [{ type: 'setFpr', value: 8, live: true }],
  'pf-3': [{ type: 'applyTest' }, ...guess(9)],
  'pf-3-t1': [{ type: 'applyTest' }],
  'pf-3-t2': [{ type: 'tapDot', i: 65 }],
  'pf-3-x': [{ type: 'retest' }, ...guess(91)],
  'st-1a': [{ type: 'showDisease' }],
  'st-1b': [{ type: 'applyTest' }],
  'st-1c': [{ type: 'group' }],
  'st-1d': guess(69),
  'st-2a': [{ type: 'setPrev', value: 40, live: true }],
  'st-2b': [{ type: 'setPrev', value: 5, live: true }],
  'st-2c': guess(32),
  'st-3a': [{ type: 'applyTest' }],
  'st-3b': [{ type: 'group' }],
  'st-3c': guess(9),
  'mc-inv-1': [{ type: 'pickGiven', pile: 'positives' }],
  'mc-inv-2': guess(69),
  'mc-br-1': [{ type: 'setPrev', value: 1, live: true }],
  'mc-br-2': guess(8),
};

// A wrong move for each mission (a function of the opening state when it depends on the crowd), and
// the misconception it must fire (null = a wrong move with no misconception tag).
const WRONG_MOVES = {
  'we-1-try': [[{ type: 'showDisease' }, { type: 'applyTest' }, ...guess(80)], 'bayes.inverse'],
  'we-1-vary': [[{ type: 'applyTest' }, ...guess(90)], 'bayes.inverse'],
  'we-2-try': [guess(69), null],
  'we-2-vary': [[{ type: 'setPrev', value: 5, live: true }, ...guess(90)], 'bayes.inverse'],
  'we-3-try': [[{ type: 'applyTest' }, ...guess(99)], 'bayes.base_rate'],
  'we-3-vary': [[{ type: 'setPop', pop: 1000, prev: 0.1 }, ...guess(99)], 'bayes.base_rate'],
  'pf-1': [[{ type: 'applyTest' }, ...guess(80)], 'bayes.inverse'],
  'pf-1-t1': [(s) => [tapTp(s)], null],
  'pf-1-t2': [[{ type: 'pickGiven', pile: 'sick' }], 'bayes.inverse'],
  'pf-1-x': [[{ type: 'applyTest' }, ...guess(80)], 'bayes.inverse'],
  'pf-2': [[{ type: 'setPrev', value: 40, live: true }], null],
  'pf-2-t1': [(s) => [tapTp(s)], null],
  'pf-2-x': [[{ type: 'setSens', value: 100, live: true }], 'bayes.inverse'],
  'pf-3': [[{ type: 'applyTest' }, ...guess(99)], 'bayes.base_rate'],
  'pf-3-t1': [[{ type: 'tapDot', i: 0 }], null],
  'pf-3-t2': [(s) => [tapTp(s)], null],
  'pf-3-x': [guess(9), null],
  'st-1a': [[{ type: 'tapDot', i: 0 }], null],
  'st-1b': [[{ type: 'group' }], null],
  'st-1c': [(s) => [tapTp(s)], null],
  'st-1d': [guess(90), 'bayes.inverse'],
  'st-2a': [(s) => [tapTp(s)], null],
  'st-2b': [(s) => [tapTp(s)], null],
  'st-2c': [guess(90), 'bayes.inverse'],
  'st-3a': [[{ type: 'group' }], null],
  'st-3b': [(s) => [tapNonFp(s)], null],
  'st-3c': [guess(99), 'bayes.base_rate'],
  'mc-inv-1': [[{ type: 'pickGiven', pile: 'sick' }], null],
  'mc-inv-2': [guess(90), null],
  'mc-br-1': [(s) => [tapTp({ ...s, tested: true })].map((a) => a), null],
  'mc-br-2': [[{ type: 'setPrev', value: 1, live: true }, ...guess(90)], null],
};

/** Play moves through the judge like the engine: returns the last result and the misconceptions fired. */
function play(mod, mission, s0, moves) {
  let s = s0;
  const fired = [];
  let last = null;
  moves.forEach((a) => {
    const prev = s;
    const r = mod.reduce(s, a);
    s = r.state;
    last = judgeMove(mission, full(mod, s), { reject: r.reject, ok: r.ok, prev: full(mod, prev) });
    if (last.result === 'wrong' && last.why?.mc) fired.push(last.why.mc);
  });
  return { state: s, last, fired };
}

/** Run one mission: unsolved on open, the wrong move is caught (and fires its misconception), the solution lands. */
function runMission(mod, m, s0) {
  let s = s0;
  if (m.on_start) s = mod.reduce(s, m.on_start).state;
  assert.equal(evaluate(m.success, full(mod, s)), false, `${m.id} is already solved when it opens`);
  const w = WRONG_MOVES[m.id];
  assert.ok(w, `${m.id}: no scripted wrong move`);
  const moves = typeof w[0] === 'function' ? w[0](s) : w[0];
  const bad = play(mod, m, s, moves);
  assert.equal(bad.last.result, 'wrong', `${m.id}: the scripted wrong move isn't judged wrong`);
  assert.equal(bad.fired.at(-1) ?? null, w[1], `${m.id}: fired ${bad.fired.at(-1)} instead of ${w[1]}`);
  const sol = SOLUTIONS[m.id];
  assert.ok(sol, `${m.id}: no scripted solution`);
  const good = play(mod, m, s, sol);
  assert.equal(good.fired.length, 0, `${m.id}: the solution fired a misconception`);
  assert.equal(good.last.result, 'correct', `${m.id}: the solving move isn't judged correct`);
  assert.equal(good.last.success, true, `${m.id}: isn't solved by its moves`);
  const paths = JSON.stringify([m.success, ...(m.wrong ?? []).map((x) => x.when)]).match(/"path":"[^"]+"/g) ?? [];
  for (const p of paths) assert.notEqual(getPath(full(mod, good.state), p.slice(8, -1).split('.')[0]), undefined, `${m.id}: unknown path ${p}`);
  return good.state;
}

/** Run a player step and return the scene state it leaves behind. */
function runPlayer(mod, st, s0) {
  let s = s0;
  const apply = (a) => { if (a) s = mod.reduce(s, a).state; };
  switch (stepKind(st)) {
    case 'worked':
      apply(st.setup);
      st.script.forEach((b) => apply(b.action));
      if (st.expect) assert.equal(getPath(full(mod, s), st.expect.path), st.expect.value, `${st.id}: the worked example doesn't end where it says`);
      break;
    case 'panels':
      assert.ok(st.panels.length >= 2 && st.panels.length <= 3);
      st.panels.forEach((p) => apply(p.setup));
      break;
    case 'summary': {
      const total = st.slides.reduce((n, x) => n + x.ms, 0);
      assert.ok(total >= 90000 && total <= 150000, `${st.id}: ${total} ms is not about two minutes`);
      st.slides.forEach((x) => apply(x.setup));
      break;
    }
    case 'drill':
      assert.ok(st.questions.length >= 8 && st.questions.length <= 10);
      for (const q of st.questions) {
        apply(q.setup);
        const chip = q.chips.find((c) => c.id === q.answer);
        assert.ok(chip, `${q.id}: answer chip missing`);
        if (q.check) {
          const v = getPath(full(mod, s), q.check.path);
          assert.ok(Math.abs(v - q.check.near) <= 1.5, `${st.id}/${q.id}: the scene says ${v}, the answer says ${q.check.near}`);
          const shown = Number(String(chip.label).match(/\d+(\.\d+)?/)?.[0]);
          assert.ok(Math.abs(shown - q.check.near) <= 1.5, `${q.id}: chip "${chip.label}" doesn't match ${q.check.near}`);
        }
      }
      break;
    default:
      assert.fail(`unknown step kind ${stepKind(st)}`);
  }
  return s;
}

/** Walk a chapter in engine order (problem-first: the short path skips theory). Returns the step ids played. */
function walk(chapter, { failChallenge = false } = {}) {
  const mod = SCENES[chapter.scene.kind];
  let s = mod.init(chapter.scene.config ?? {});
  let i = 0;
  let ctx = {};
  const seen = [];
  let opened = false;
  for (let guard = 0; i >= 0 && guard < 30; guard += 1) {
    const st = chapter.missions[i];
    seen.push(st.id);
    if (i > 0 && mod.clearSelection) s = mod.clearSelection(s);
    if (failChallenge && st.challenge && !st.extra && !opened) {
      // Two wrong moves on the challenge open the theory missions; the flow comes back afterwards.
      const o = openTheory(chapter, i, ctx);
      assert.ok(o, `${chapter.id}: a failed challenge has no theory to open`);
      opened = true;
      ({ index: i, ctx } = o);
      continue;
    }
    // Back at the challenge after the theory: the engine starts its scene fresh.
    if (st.challenge && seen.indexOf(st.id) < seen.length - 1) s = mod.init(chapter.scene.config ?? {});
    s = stepKind(st) === 'mission' ? runMission(mod, st, s) : runPlayer(mod, st, s);
    if (st.why) assert.ok(st.why.chips.some((c) => c.id === st.why.answer), `${st.id}: why has no right chip`);
    ({ index: i, ctx } = nextMissionIndex(chapter, i, ctx));
  }
  return seen;
}

for (const topic of TOPICS) {
  const lesson = { scene: topic.scene, approaches: topic.approaches };

  test(`${topic.name}: all five approaches are available`, () => {
    assert.deepEqual(availableApproaches(lesson), APPROACH_ORDER);
  });

  test(`${topic.name}: discovery is the scene, unchanged, with its triggers mapped`, () => {
    const plan = buildPlan(lesson, 'discovery', SCENES);
    assert.deepEqual(plan.chapters.map((c) => c.id), topic.scene.chapters.map((c) => c.id));
    assert.strictEqual(plan.chapters[0], topic.scene.chapters[0]);
    for (const t of topic.approaches.triggers) {
      const m = topic.scene.chapters.flatMap((c) => c.missions).find((x) => x.id === t.mission);
      assert.equal(chipMisconception(plan, m, m.predict.chips.find((c) => c.id === t.chip)), t.misconception);
      assert.equal(chipMisconception(plan, m, m.predict.chips.find((c) => c.id === m.predict.answer)), null);
    }
  });

  for (const approach of APPROACH_ORDER.filter((a) => a !== 'discovery')) {
    const plan = buildPlan(lesson, approach, SCENES);
    test(`${topic.name} ${approach}: the plan has every chapter`, () => {
      assert.equal(plan.approach, approach);
      assert.equal(plan.chapters.length, topic.approaches.approaches[approach].chapters.length);
    });
    for (const ch of plan.chapters) {
      test(`${topic.name} ${approach} ${ch.id}: every step plays`, () => {
        const seen = walk(ch);
        if (approach === 'problem_first') {
          assert.ok(!seen.some((id) => ch.missions.find((m) => m.id === id).gate === 'theory'), 'theory ran without a failed challenge');
        } else {
          assert.deepEqual(seen, ch.missions.map((m) => m.id));
        }
      });
      if (approach === 'problem_first') {
        test(`${topic.name} ${approach} ${ch.id}: two misses open the theory, then the challenge again`, () => {
          const seen = walk(ch, { failChallenge: true });
          const theory = ch.missions.filter((m) => m.gate === 'theory').map((m) => m.id);
          const first = ch.missions[0].id;
          assert.deepEqual(seen.slice(0, 1 + theory.length + 1), [first, ...theory, first]);
          assert.equal(seen.at(-1), ch.missions.find((m) => m.extra).id);
        });
      }
    }
  }

  for (const [id, mc] of Object.entries(buildPlan(lesson, 'story', SCENES).misconceptions)) {
    test(`${topic.name} misconception ${id}: its mini-lesson plays`, () => {
      assert.ok(mc.chapter.missions.length >= 1 && mc.chapter.missions.length <= 2);
      walk(mc.chapter);
    });
  }

  test(`${topic.name}: every misconception is reachable from a tagged wrong move in every approach`, () => {
    const ids = Object.keys(topic.approaches.misconceptions);
    for (const approach of APPROACH_ORDER) {
      const plan = buildPlan(lesson, approach, SCENES);
      const tags = new Set();
      for (const ch of plan.chapters) {
        for (const m of ch.missions) {
          (m.wrong ?? []).forEach((w) => w.mc && tags.add(w.mc));
          (m.predict?.chips ?? []).forEach((c) => { const x = chipMisconception(plan, m, c); if (x) tags.add(x); });
          (m.why?.chips ?? []).forEach((c) => c.mc && tags.add(c.mc));
          (m.questions ?? []).forEach((q) => q.chips.forEach((c) => c.mc && tags.add(c.mc)));
        }
      }
      assert.deepEqual(ids.filter((x) => !tags.has(x)), [], `${approach} can never fire some misconceptions`);
    }
  });
}

test('remediation: the same misconception twice triggers its mini-lesson, then the count resets', () => {
  let counts = {};
  let r = trackMisconception(counts, 'bayes.inverse');
  assert.equal(r.remediate, false);
  ({ counts } = r);
  r = trackMisconception(counts, 'bayes.base_rate');
  assert.equal(r.remediate, false);
  ({ counts } = r);
  r = trackMisconception(counts, 'bayes.inverse');
  assert.equal(r.remediate, true);
  counts = clearMisconception(r.counts, 'bayes.inverse');
  assert.equal(trackMisconception(counts, 'bayes.inverse').remediate, false);
});

test('bayes answer bar: what each wrong answer means', () => {
  const at = (cfg, g) => bayesDots.guessKind({ ...bayesDots.init(cfg), tested: true }, g);
  assert.equal(at({ prev: 20, sens: 90, fpr: 10 }, 69), 'posterior');
  assert.equal(at({ prev: 20, sens: 90, fpr: 10 }, 90), 'sensitivity');
  assert.equal(at({ prev: 15, sens: 80, fpr: 12 }, 88), 'base_rate');
  assert.equal(at({ prev: 1, sens: 99, fpr: 1 }, 99), 'base_rate');
  assert.equal(at({ prev: 20, sens: 90, fpr: 10 }, 20), 'prior');
  // a check only counts on the move that made it
  let s = { ...bayesDots.init({ prev: 20, sens: 90, fpr: 10 }), tested: true, guess: 90 };
  s = bayesDots.reduce(s, { type: 'checkGuess' }).state;
  assert.equal(bayesDots.derive(s).guessKind, 'sensitivity');
  s = bayesDots.reduce(s, { type: 'group' }).state;
  assert.equal(bayesDots.derive(s).guessKind, null);
});
