// Phase 7, step 3.6: the inventory. Every chapter of every lesson file, every registered scene and every mini-lesson
// must be reachable in at least one way of teaching, as the app builds its plans (approachPlan.buildPlan with the scene
// kinds the app registers). A chapter whose scene kind is not registered is dropped by the plan without a word, so it is
// listed here by name instead of disappearing.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const { buildPlan } = await import('../../frontend/src/components/scene/approach/approachPlan.js');
const root = (f) => new URL(`../../${f}`, import.meta.url);
const CONTENT = root('backend/scripts/content/');
const APPROACHES = ['discovery', 'worked_example', 'problem_first', 'story', 'recap_drill'];
const TOPICS = ['dbms_intro', 'dbms_er', 'dbms_sql', 'dbms_normalization', 'dbms_transactions', 'ai_agents', 'ai_search', 'ai_informed', 'ai_logic', 'ai_bayes', 'ai_ml'];

// The kinds the app draws: the keys of SCENES in registry.js (a JSX module, so read as text), and the validator's list.
const registry = fs.readFileSync(root('frontend/src/components/scene/scenes/registry.js'), 'utf8');
const REGISTERED = [...registry.slice(registry.indexOf('export const SCENES')).matchAll(/^\s+(\w+): \{ \.\.\./gm)].map((m) => m[1]);
const validation = fs.readFileSync(root('backend/scripts/lib/sceneValidation.mjs'), 'utf8');
const VALID = [...validation.slice(validation.indexOf('export const SCENE_KINDS'), validation.indexOf('];', validation.indexOf('export const SCENE_KINDS'))).matchAll(/'(\w+)'/g)].map((m) => m[1]);
const KINDS = new Set(REGISTERED);

const read = (f) => JSON.parse(fs.readFileSync(new URL(f, CONTENT), 'utf8')).topics[0];
const lessons = Object.fromEntries(TOPICS.map((t) => [t, { scene: read(`ise4_${t}_scene.json`).scene, approaches: read(`ise4_${t}_approaches.json`).approaches }]));
/** Every plan the app can build for a lesson: five approaches, and the guided variant of worked examples. */
const plansOf = (lesson) => [...APPROACHES.map((a) => buildPlan(lesson, a, KINDS)), buildPlan(lesson, 'worked_example', KINDS, { variant: 'guided' })];
const kindsIn = (c) => [c.scene?.kind, ...c.missions.map((m) => m.scene?.kind)].filter(Boolean);

test('the app registers every scene kind the content validator allows, and no other', () => {
  assert.ok(REGISTERED.length >= 27, `read ${REGISTERED.length} kinds from registry.js`);
  assert.deepEqual([...REGISTERED].sort(), [...VALID].sort());
});

test('every chapter of every lesson file is in a plan the app builds (by approach)', () => {
  const missing = [];
  for (const [topic, lesson] of Object.entries(lessons)) {
    const written = [['discovery', lesson.scene.chapters], ...Object.entries(lesson.approaches.approaches ?? {}).map(([a, x]) => [a, x.chapters])];
    const built = plansOf(lesson);
    for (const [approach, chapters] of written) {
      const plan = built.find((p) => p.approach === approach);
      assert.ok(plan, `${topic}: no plan for ${approach}`);
      for (const c of chapters) if (!plan.chapters.some((x) => x.id === c.id)) missing.push(`${topic} ${approach} ${c.id} (${kindsIn(c).filter((k) => !KINDS.has(k)).join(', ') || 'no missions'})`);
    }
  }
  assert.deepEqual(missing, [], `chapters no student can reach:\n${missing.join('\n')}`);
});

test('all five ways of teaching are written for all 11 topics, so no approach falls back to discovery', () => {
  const fallback = [];
  for (const [topic, lesson] of Object.entries(lessons)) for (const a of APPROACHES) if (buildPlan(lesson, a, KINDS).approach !== a) fallback.push(`${topic} ${a}`);
  assert.deepEqual(fallback, []);
});

test('every registered scene kind is used by at least one chapter a student can reach', () => {
  const used = new Set(Object.values(lessons).flatMap((l) => plansOf(l).flatMap((p) => p.chapters.flatMap(kindsIn))));
  assert.deepEqual(REGISTERED.filter((k) => !used.has(k)), [], 'registered but never shown');
});

test('every mini-lesson can be reached: a tagged wrong move or chip in a plan, or a discovery trigger, names it', () => {
  const unreachable = [];
  for (const [topic, lesson] of Object.entries(lessons)) {
    const plans = plansOf(lesson);
    const text = JSON.stringify(plans.map((p) => p.chapters));
    const triggered = new Set(plans.flatMap((p) => Object.values(p.triggers ?? {})));
    for (const id of Object.keys(lesson.approaches.misconceptions ?? {})) {
      const mini = plans[0].misconceptions[id];
      if (!mini) { unreachable.push(`${topic} ${id}: its scene kind is not registered`); continue; }
      if (!triggered.has(id) && !text.includes(`"mc":${JSON.stringify(id)}`)) unreachable.push(`${topic} ${id}: nothing fires it`);
    }
  }
  assert.deepEqual(unreachable, []);
});
