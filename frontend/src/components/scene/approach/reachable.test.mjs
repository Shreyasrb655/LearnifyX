// Run with: node --test src/components/scene/approach/reachable.test.mjs
// "Can every step still be finished, whatever the student presses first?" The other scene tests play the intended moves; this one tries the
// other ones. For every step of every lesson, in every way of teaching, it walks through the scene states a student can reach (up to a fixed
// number, in a fixed order, so a run always repeats) with the real reducers, the real success conditions and the real "too early" rule, and
// looks for a state from which the step can no longer be finished. A step starts in every state the step before it can end in.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { evaluate } from '../engine/conditions.js';
import { applyActions, buildPlan, specOf, stepKind } from './approachPlan.js';
import * as D from '../scene.solutions.mjs';
import * as A from './approach.solutions.mjs';

const CONTENT = new URL('../../../../../backend/scripts/content/', import.meta.url);
const SCENE_DIR = new URL('../scenes/', import.meta.url);
const LOGIC = {};
for (const f of fs.readdirSync(SCENE_DIR).filter((x) => x.endsWith('Scene.logic.js'))) {
  LOGIC[f.replace('Scene.logic.js', '').replace(/[A-Z]/g, (c, i) => (i ? '_' : '') + c.toLowerCase())] = await import(new URL(f, SCENE_DIR).href);
}
const APPROACHES = ['discovery', 'worked_example', 'problem_first', 'story', 'recap_drill'];
const MAX_STATES = 600; // per step
const MAX_STARTS = 60; // ends of one step that the next one starts from

// The moves to try: the ones the solutions, the wrong moves and the scripts of a scene use, and here the controls that none of them press.
const each = (type, key, values) => values.map((v) => ({ type, [key]: v }));
const MORE = {
  sql_filter: [...each('unfold', 'col', ['id', 'name', 'dept_id', 'salary']), ...each('fold', 'col', ['id', 'name', 'dept_id', 'salary'])],
  sql_aggregate: [{ type: 'group' }, { type: 'toggleLeftJoin' }, ...each('setAgg', 'agg', ['avg', 'sum', 'min', 'max']), ...each('toggleCount', 'which', ['star', 'col'])],
  sql_order: [...each('setSort', 'dir', ['asc', 'desc']), { type: 'toggleLimit' }],
  logic_world: [...each('setQuant', 'quant', ['forall', 'exists']), ...each('setTool', 'tool', ['color', 'shape', 'size'])],
  agent_world: each('setMoveCost', 'cost', [0, 1, 2, 3]),
  search_run: each('setMode', 'mode', ['bfs', 'dfs', 'ucs']),
  bayes_dots: [...each('setFpr', 'value', [1, 5, 12]), ...each('setPrev', 'value', [1, 3, 10, 15, 25, 30]), { type: 'setPop', pop: 1000, prev: 1 }, { type: 'setPop', pop: 100, prev: 1 }],
};
const solutionOf = (m) => A.SOLUTIONS[m.id] ?? D.SOLUTIONS[m.id] ?? (m.from ? A.SOLUTIONS[m.from] ?? D.SOLUTIONS[m.from] : null);
const wrongMoveOf = (m) => {
  const w = A.WRONG_MOVES?.[m.id] ?? D.WRONG_MOVES[m.id] ?? (m.from && D.WRONG_MOVES[m.from]);
  const list = Array.isArray(w) && Array.isArray(w[0]) ? w[0] : w;
  return Array.isArray(list) ? list : [];
};
const movesOf = (x, state) => { const r = typeof x === 'function' ? x(state) : x; return Array.isArray(r) ? r : []; };
const key = JSON.stringify;
const seen = (mod, s) => ({ ...s, ...mod.derive(s) });
/** One move, as the lesson makes it: a move that is too early for this step changes nothing. */
const press = (mod, mission, s, a) => (!a.auto && mod.tooEarly?.(mission, seen(mod, s), a) ? s : mod.reduce(s, a).state);

function chaptersOf(name) {
  const read = (f) => JSON.parse(fs.readFileSync(new URL(f, CONTENT), 'utf8')).topics[0];
  const lesson = { scene: read(`${name}_scene.json`).scene, approaches: read(`${name}_approaches.json`).approaches };
  const all = APPROACHES.flatMap((a) => buildPlan(lesson, a, LOGIC).chapters.map((c) => [a, c]));
  for (const [id, m] of Object.entries(lesson.approaches.misconceptions ?? {})) { const c = m.lesson ?? m.chapter; if (c?.missions) all.push([`mini-lesson ${id}`, c]); }
  return all;
}

function moveTable(chapters) {
  const table = {};
  const add = (k, moves) => { const set = table[k] ??= new Map(); for (const a of moves) if (a?.type && !a.type.startsWith('@')) set.set(key(a), a); };
  for (const [, c] of chapters) c.missions.forEach((m, i) => {
    const spec = specOf(c, i); if (!spec) return;
    add(`${spec.kind}|${key(spec.config ?? {})}`, [...movesOf(solutionOf(m), LOGIC[spec.kind].init(spec.config ?? {})), ...wrongMoveOf(m), ...(m.script ?? []).flatMap((b) => [b.action].flat()), ...(MORE[spec.kind] ?? [])]);
  });
  return table;
}

/** Every state of this step reachable from the starts: { stuck: the shortest way to a state it cannot be finished from, or null; ends }. */
function explore(mod, mission, starts, moves) {
  const nodes = new Map(); const queue = [];
  const visit = (s, path, fresh) => { const solved = evaluate(mission.success, seen(mod, s)); nodes.set(key(s), { s, path, solved, fresh, next: [], open: true }); if (!solved || fresh) queue.push(key(s)); };
  for (const [s, path] of starts) if (!nodes.has(key(s))) visit(s, path, true);
  while (queue.length && nodes.size < MAX_STATES) {
    const n = nodes.get(queue.shift()); n.open = false;
    for (const a of moves) {
      const s = press(mod, mission, n.s, a); const k = key(s); n.next.push(k);
      if (!nodes.has(k)) visit(s, [...n.path, a], false);
    }
  }
  // Backwards from the finished states (and from those not looked into, at the limit): what is left over is stuck.
  const from = new Map(); for (const [k, n] of nodes) for (const to of n.next) { if (!from.has(to)) from.set(to, []); from.get(to).push(k); }
  const good = new Set([...nodes].filter(([, n]) => n.solved || n.open).map(([k]) => k)); const todo = [...good];
  while (todo.length) for (const k of from.get(todo.pop()) ?? []) if (!good.has(k)) { good.add(k); todo.push(k); }
  const stuck = [...nodes].filter(([k]) => !good.has(k)).map(([, n]) => n.path).sort((a, b) => a.length - b.length)[0] ?? null;
  return { stuck, ends: [...nodes.values()].filter((n) => n.solved && !n.fresh).map((n) => [n.s, n.path]).sort((a, b) => a[1].length - b[1].length).slice(0, MAX_STARTS) };
}

function stuckSteps(name) {
  const chapters = chaptersOf(name); const table = moveTable(chapters); const stuck = []; let steps = 0;
  for (const [approach, c] of chapters) {
    let spec = null; let ends = [];
    c.missions.forEach((m, i) => {
      const now = specOf(c, i); if (!now) return;
      const mod = LOGIC[now.kind]; const cfg = now.config ?? {};
      const before = now === spec && ends.length ? ends : [[mod.init(cfg), []]]; const same = now === spec; spec = now;
      const starts = before.map(([s, path]) => {
        let x = same && mod.clearSelection ? mod.clearSelection(s) : s;
        for (const setup of [m.on_start, m.setup]) if (setup) x = applyActions(mod, x, setup, cfg);
        return [x, path];
      });
      if (stepKind(m) !== 'mission') { // Steve plays this one: its end is the one start of the next step
        let x = starts[0][0];
        for (const b of [...(m.script ?? []).map((y) => y.action), m.rest?.flat(), ...(m.panels ?? []).map((p) => p.setup)]) if (b) x = applyActions(mod, x, b, cfg);
        ends = [[x, []]]; return;
      }
      steps += 1; const r = explore(mod, m, starts, [...(table[`${now.kind}|${key(cfg)}`] ?? new Map()).values()]);
      if (r.stuck) stuck.push(`${approach} ${m.id} "${m.goal}": cannot be finished any more after ${key(r.stuck)}`);
      ends = r.ends;
    });
  }
  return { steps, stuck };
}

const NAMES = fs.readdirSync(CONTENT).filter((f) => /^ise4_.*_scene\.json$/.test(f)).map((f) => f.replace('_scene.json', ''));
for (const name of NAMES) {
  test(`whatever is pressed first, every step can still be finished: ${name}`, () => {
    const { steps, stuck } = stuckSteps(name);
    assert.ok(steps > 30, `${steps} steps looked at`); assert.deepEqual(stuck, []);
  });
}
