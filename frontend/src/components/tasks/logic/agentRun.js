// Task kind "agent_run": a cleaning robot follows a written rule. The student presses the action the
// agent takes at each step; the world updates from THEIR actions. Pure (no imports): shared by the
// browser (drawing) and the server (key + grading). This is the single source: the frontend copy is
// made by scripts/sync_task_logic.mjs and verify_task_keys.mjs fails if they differ.
//
// spec: { w, h, walls: [[x,y]], dirt: [[x,y]], start: [x,y,dir], program: 'reflex'|'reflex_bump'|'model' }
// actions: Forward, TurnRight, TurnLeft, Suck.   Done when no dirt is left.
export const ACTIONS = ['Forward', 'TurnLeft', 'TurnRight', 'Suck'];
const DIRS = { N: [0, -1], E: [1, 0], S: [0, 1], W: [-1, 0] };
const ORDER = ['N', 'E', 'S', 'W'];
const RIGHT = { N: 'E', E: 'S', S: 'W', W: 'N' };
const LEFT = { N: 'W', W: 'S', S: 'E', E: 'N' };
const k = (x, y) => `${x},${y}`;
export const MAX_STEPS = 40;

export const PROGRAM_TEXT = {
  reflex: ['If the square is dirty: Suck.', 'Otherwise: Forward.'],
  reflex_bump: ['If the square is dirty: Suck.', 'Otherwise, if its previous action was a Forward that bumped into a wall: TurnRight.', 'Otherwise: Forward.'],
  model: ['The robot remembers every square it has visited. Walls are known.',
    'If the square is dirty: Suck.', 'Otherwise go toward the nearest square it has not visited yet (shortest path, ties: North, East, South, West): TurnRight, TurnLeft or Forward as needed (to turn around, TurnRight twice).'],
};

export function initWorld(spec) {
  const [x, y, dir] = spec.start;
  return { x, y, dir, dirt: spec.dirt.map(([a, b]) => k(a, b)), bumped: false, visited: [k(x, y)], steps: 0 };
}

const blocked = (spec, x, y) => x < 0 || y < 0 || x >= spec.w || y >= spec.h || spec.walls.some(([a, b]) => a === x && b === y);

/** Applies one action. Returns a new world (the old one is untouched). */
export function stepWorld(spec, world, action) {
  const w = { ...world, dirt: [...world.dirt], visited: [...world.visited], steps: world.steps + 1 };
  w.bumped = false;
  if (action === 'Suck') w.dirt = w.dirt.filter((c) => c !== k(w.x, w.y));
  else if (action === 'TurnRight') w.dir = RIGHT[w.dir];
  else if (action === 'TurnLeft') w.dir = LEFT[w.dir];
  else if (action === 'Forward') {
    const [dx, dy] = DIRS[w.dir];
    if (blocked(spec, w.x + dx, w.y + dy)) w.bumped = true;
    else { w.x += dx; w.y += dy; if (!w.visited.includes(k(w.x, w.y))) w.visited.push(k(w.x, w.y)); }
  }
  return w;
}

export const isDone = (world) => world.dirt.length === 0;

/** The action the written program takes in this world. */
export function programAction(spec, world) {
  const here = k(world.x, world.y);
  if (world.dirt.includes(here)) return 'Suck';
  if (spec.program === 'reflex') return 'Forward';
  if (spec.program === 'reflex_bump') return world.bumped ? 'TurnRight' : 'Forward';
  // model: BFS over free squares to the nearest unvisited one.
  const seen = new Set(world.visited);
  const prev = { [here]: null };
  const q = [[world.x, world.y]];
  let target = null;
  while (q.length && !target) {
    const [cx, cy] = q.shift();
    for (const d of ORDER) {
      const [dx, dy] = DIRS[d];
      const nx = cx + dx; const ny = cy + dy; const nk = k(nx, ny);
      if (blocked(spec, nx, ny) || nk in prev) continue;
      prev[nk] = [cx, cy, d];
      if (!seen.has(nk)) { target = nk; break; }
      q.push([nx, ny]);
    }
  }
  if (!target) return 'Forward'; // nothing left to explore (cannot happen while dirt remains reachable)
  let cur = target; let first = null;
  while (prev[cur]) { first = prev[cur]; cur = k(first[0], first[1]); }
  const need = first[2];
  if (world.dir === need) return 'Forward';
  return LEFT[world.dir] === need ? 'TurnLeft' : 'TurnRight';
}

/** The key: the actions the program takes from the start until no dirt is left. */
export function solve(spec) {
  let world = initWorld(spec);
  const actions = [];
  while (!isDone(world) && actions.length < MAX_STEPS) {
    const a = programAction(spec, world);
    actions.push(a);
    world = stepWorld(spec, world, a);
  }
  if (!isDone(world)) throw new Error('agent_run: program does not finish within MAX_STEPS');
  return { actions };
}

/** Grades { task:'agent_run', actions } against the key: marks for the steps before the first mistake. */
export function grade(spec, key, response) {
  const got = Array.isArray(response?.actions) ? response.actions : [];
  const steps = key.actions.map((want, i) => ({ label: `Step ${i + 1}: ${want}`, ok: got[i] === want, got: got[i] ?? null }));
  let good = 0;
  while (good < steps.length && steps[good].ok) good++;
  const exact = good === key.actions.length && got.length === key.actions.length;
  return { is_correct: exact, partial_score: exact ? 1 : good / key.actions.length, rubric: { steps, first_mistake: good < steps.length ? good + 1 : (exact ? null : steps.length + 1), counted: good, of: steps.length } };
}

export const answered = (response) => Array.isArray(response?.actions) && response.actions.length > 0;

/**
 * Phase 1A: a serious attempt for the onboarding evaluation (not correctness): at least two steps, every
 * one a real action name. Repeating an action is fine. `answered` above stays the rule for other tests.
 */
export const meaningful = (response) => Array.isArray(response?.actions) && response.actions.length >= 2 && response.actions.every((a) => ACTIONS.includes(a));
