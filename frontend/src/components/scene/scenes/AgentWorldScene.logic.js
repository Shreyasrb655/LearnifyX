// Scene logic for AgentWorldScene (Intelligent Agents ch2-3): a cleaning robot in a small room. It
// only perceives its own square (dirty?) and whether its last move bumped a wall: the room is
// partially observable. Three agent programs:
//   reflex  if dirty: Suck; else if bumped: turn right; else Forward      (no memory)
//   random  same, but it turns to a random heading after a bump and now and then without one
//           (seeded, so runs repeat exactly)
//   model   remembers every square it has visited and every wall it bumped, and walks to the
//           nearest square it hasn't seen; it stops (NoOp) once nothing reachable is unseen.
// No React.

export const W = 6;
export const H = 4;
export const DIRS = { N: [0, -1], E: [1, 0], S: [0, 1], W: [-1, 0] };
const RIGHT = { N: 'E', E: 'S', S: 'W', W: 'N' };
const LEFT = { N: 'W', W: 'S', S: 'E', E: 'N' };
const k = (x, y) => `${x},${y}`;
const MAX_RUN = 200;
// Phase 4: the performance measure with a price on moving. Both reflex robots run the same 40 steps in the same room;
// a cleaned square earns 10 points and every move forward (a bump too: the motor ran) costs moveCost points.
export const RACE_STEPS = 40;
export const POINTS_PER_DIRT = 10;
export const MOVE_COSTS = [0, 1, 2, 3];
export const RACE_AGENTS = ['reflex', 'random'];
export const scoreOf = (cleaned, moves, cost) => POINTS_PER_DIRT * cleaned - cost * moves;

const init = (config = {}) => fresh({
  agent: config.agent ?? 'reflex',
  walls: config.walls ?? [],
  dirt: config.dirt ?? [],
  start: config.start ?? [0, 0, 'E'],
});

function fresh({ agent, walls, dirt, start }) {
  const [x, y, dir] = start;
  return {
    agent, walls, dirtStart: dirt, start,
    robot: { x, y, dir },
    dirt: [...dirt],
    steps: 0,
    cleaned: [],
    visited: [k(x, y)],
    knownWalls: [],
    bumped: false,
    lastAction: null,
    lastPercept: null,
    stopped: false,
    moveCost: null,       // Phase 4: null = no price shown; else the points one move forward costs
    seed: 11,
    trail: [k(x, y)],
    runs: {},             // agent -> { steps, cleaned } of the last finished run, for comparing
  };
}

const blocked = (s, x, y) => x < 0 || y < 0 || x >= W || y >= H || s.walls.includes(k(x, y));

function rand(s) {
  const seed = (s.seed * 16807) % 2147483647;
  return { seed, r: seed / 2147483647 };
}

/** The model-based agent's next move: toward the nearest unvisited square it believes is free. */
function modelMove(s) {
  const { x, y } = s.robot;
  const known = new Set(s.knownWalls);
  const seen = new Set(s.visited);
  const prev = { [k(x, y)]: null };
  const q = [[x, y]];
  while (q.length) {
    const [cx, cy] = q.shift();
    for (const d of ['N', 'E', 'S', 'W']) {
      const nx = cx + DIRS[d][0];
      const ny = cy + DIRS[d][1];
      const nk = k(nx, ny);
      if (nx < 0 || ny < 0 || nx >= W || ny >= H || known.has(nk) || nk in prev) continue;
      prev[nk] = [k(cx, cy), d];
      if (!seen.has(nk)) {
        // Walk back to the first step from the robot.
        let cur = nk;
        let first = d;
        while (prev[cur] && prev[cur][0] !== k(x, y)) {
          [cur] = prev[cur];
          first = prev[cur][1];
        }
        return first;
      }
      q.push([nx, ny]);
    }
  }
  return null;
}

function step(s) {
  if (s.stopped) return s;
  const { x, y, dir } = s.robot;
  const here = k(x, y);
  const dirty = s.dirt.includes(here);
  const percept = { dirty, bump: s.bumped };
  const base = { ...s, steps: s.steps + 1, lastPercept: percept };
  if (dirty) {
    return { ...base, dirt: s.dirt.filter((d) => d !== here), cleaned: [...s.cleaned, here], bumped: false, lastAction: 'Suck' };
  }
  let move = null;
  let turnTo = dir;
  let seed = s.seed;
  if (s.agent === 'model') {
    move = modelMove(s);
    if (!move) return { ...base, stopped: true, lastAction: 'NoOp' };
  } else if (s.bumped) {
    if (s.agent === 'random') {
      const r = rand(s);
      seed = r.seed;
      // Any of the three other headings, so it can face back into the room.
      const options = [LEFT[dir], RIGHT[dir], RIGHT[RIGHT[dir]]];
      turnTo = options[Math.floor(r.r * 3)];
    } else turnTo = RIGHT[dir];
    return { ...base, seed, robot: { x, y, dir: turnTo }, bumped: false, lastAction: `Turn to ${turnTo}` };
  } else if (s.agent === 'random') {
    // Now and then it turns at random even without a bump: that's what lets it leave the walls.
    const r = rand(s);
    seed = r.seed;
    if (r.r < 0.3) {
      const r2 = rand({ seed });
      seed = r2.seed;
      const pick = ['N', 'E', 'S', 'W'].filter((d) => d !== dir)[Math.floor(r2.r * 3)];
      return { ...base, seed, robot: { x, y, dir: pick }, bumped: false, lastAction: `Turn to ${pick}` };
    }
    move = dir;
  } else move = dir;
  const nx = x + DIRS[move][0];
  const ny = y + DIRS[move][1];
  if (blocked(s, nx, ny)) {
    const wk = k(nx, ny);
    return { ...base, seed, robot: { x, y, dir: move }, bumped: true, knownWalls: s.knownWalls.includes(wk) ? s.knownWalls : [...s.knownWalls, wk], lastAction: 'Forward (bump!)' };
  }
  const nk = k(nx, ny);
  return {
    ...base, seed, robot: { x: nx, y: ny, dir: move }, bumped: false,
    visited: s.visited.includes(nk) ? s.visited : [...s.visited, nk],
    trail: [...s.trail.slice(-40), nk],
    lastAction: s.agent === 'model' ? `Move ${move}` : 'Forward',
  };
}

function reduce(state, action) {
  switch (action.type) {
    case 'step':
      return { state: step(state) };
    case 'run': {
      let s = state;
      const n = Math.min(action.n ?? 20, MAX_RUN);
      for (let i = 0; i < n && !s.stopped; i += 1) s = step(s);
      return { state: { ...s, runs: { ...s.runs, [s.agent]: { steps: s.steps, cleaned: s.cleaned.length } } } };
    }
    case 'setAgent':
      if (!['reflex', 'random', 'model'].includes(action.agent)) return { state };
      return { state: { ...fresh({ agent: action.agent, walls: state.walls, dirt: state.dirtStart, start: state.start }), runs: state.runs, moveCost: state.moveCost } };
    case 'reset':
      return { state: { ...fresh({ agent: state.agent, walls: state.walls, dirt: state.dirtStart, start: state.start }), runs: state.runs, moveCost: state.moveCost } };
    case 'setMoveCost':
      if (!MOVE_COSTS.includes(action.cost)) return { state };
      return { state: { ...state, moveCost: action.cost } };
    case 'setup':
      // A mission can bring in a new room: { walls?, dirt?, agent?, start? }.
      return { state: { ...fresh({ agent: action.agent ?? state.agent, walls: action.walls ?? state.walls, dirt: action.dirt ?? state.dirtStart, start: action.start ?? state.start }), runs: state.runs, moveCost: state.moveCost } };
    default:
      return { state };
  }
}

/** Each robot of RACE_AGENTS, RACE_STEPS steps from a fresh start in this room: dirt cleaned, moves forward, score at this cost. */
export function race(room, cost) {
  return RACE_AGENTS.map((agent) => {
    let s = fresh({ ...room, agent });
    let moves = 0;
    for (let i = 0; i < RACE_STEPS && !s.stopped; i += 1) {
      s = step(s);
      if (s.lastAction === 'Forward' || s.lastAction === 'Forward (bump!)' || s.lastAction?.startsWith('Move')) moves += 1;
    }
    return { agent, cleaned: s.cleaned.length, moves, score: scoreOf(s.cleaned.length, moves, cost) };
  });
}

function derive(s) {
  const free = W * H - s.walls.length;
  const scores = s.moveCost == null ? [] : race({ walls: s.walls, dirt: s.dirtStart, start: s.start }, s.moveCost);
  const [a, b] = scores;
  return {
    cleanedCount: s.cleaned.length,
    dirtLeft: s.dirt.length,
    allClean: s.dirt.length === 0,
    visitedCount: s.visited.length,
    freeCount: free,
    unvisited: free - s.visited.length,
    reflexCleaned: s.runs.reflex?.cleaned ?? null,
    randomCleaned: s.runs.random?.cleaned ?? null,
    modelCleaned: s.runs.model?.cleaned ?? null,
    scores,
    // The robot with the better score at this move cost ('tie' when equal, null when no cost is set).
    winner: !a ? null : a.score === b.score ? 'tie' : a.score > b.score ? a.agent : b.agent,
  };
}

function narrate(action, prev, next) {
  if (action.type === 'setAgent') return { reflex: 'Simple reflex robot loaded: rules only, no memory.', random: 'Reflex robot with random turns loaded.', model: 'Model-based robot loaded: it keeps a map.' }[next.agent];
  if (action.type === 'run') {
    if (next.stopped && !prev.stopped) return null;
    return `${next.steps} steps so far. Cleaned ${next.cleanedCount} of ${next.dirtStart.length}.`;
  }
  if (action.type === 'setMoveCost' && next.scores.length) {
    const [a, b] = next.scores;
    const name = { reflex: 'the simple reflex robot', random: 'the random-turn robot' };
    const lead = next.winner === 'tie' ? 'A tie' : `${name[next.winner][0].toUpperCase()}${name[next.winner].slice(1)} wins`;
    return `A move costs ${next.moveCost}. ${lead}: ${a.score} against ${b.score}.`;
  }
  if (action.type === 'step') {
    if (!next.lastPercept) return null;
    const p = next.lastPercept;
    return `Percept: ${p.dirty ? 'dirty' : 'clean'}${p.bump ? ', bumped' : ''}. Action: ${next.lastAction}.`;
  }
  return null;
}

// Each mission sets up its own run (on_start or the agent buttons).
const clearSelection = (s) => s;

export { init, clearSelection, reduce, derive, narrate };
