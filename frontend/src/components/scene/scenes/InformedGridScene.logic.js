// Scene logic for InformedGridScene (Informed Search, all three chapters): grid pathfinding. The
// search re-runs on every change (goal dragged, wall drawn, heuristic switched), so A* repaths live.
// Cells are "x,y"; moves are up/down/left/right costing 1, or MUD_COST into a mud cell.
//   algo 'astar'  priority g + h      (h = Manhattan distance, or 3x Manhattan when h is 'over')
//   algo 'greedy' priority h only
//   h 'zero' turns A* into uniform-cost search.
// Ties break on lower h, then top-to-bottom, left-to-right, so every run is deterministic. No React.

export const W = 10;
export const H = 7;
export const MUD_COST = 5;
export const OVER = 3;
export const key = (x, y) => `${x},${y}`;
export const parse = (k) => k.split(',').map(Number);

const init = (config = {}) => ({
  start: config.start ?? '0,3',
  goal: config.goal ?? '9,3',
  walls: config.walls ?? [],
  mud: config.mud ?? [],
  flag: config.flag ?? null,       // a target cell some missions ask the goal to be dragged onto
  algo: 'astar',
  h: 'manhattan',
  tool: 'inspect',                 // inspect | wall
  inspected: null,
  inspectedCells: [],              // distinct cells inspected this mission
  tried: [],                       // heuristics / algorithms tried, e.g. 'h:zero', 'algo:greedy'
});

export function manhattan(a, b) {
  const [ax, ay] = parse(a);
  const [bx, by] = parse(b);
  return Math.abs(ax - bx) + Math.abs(ay - by);
}

export function hOf(s, cell) {
  if (s.h === 'zero') return 0;
  const d = manhattan(cell, s.goal);
  return s.h === 'over' ? d * OVER : d;
}

const stepCost = (s, cell) => (s.mud.includes(cell) ? MUD_COST : 1);

function neighbours(s, cell) {
  const [x, y] = parse(cell);
  return [[x, y - 1], [x - 1, y], [x + 1, y], [x, y + 1]]
    .filter(([a, b]) => a >= 0 && b >= 0 && a < W && b < H)
    .map(([a, b]) => key(a, b))
    .filter((k) => !s.walls.includes(k));
}

/** Best-first search from start to goal. Returns { path, cost, closed (expansion order), g }. */
export function search(s) {
  const g = { [s.start]: 0 };
  const parent = {};
  const open = new Set([s.start]);
  const closed = [];
  const closedSet = new Set();
  const prio = (c) => (s.algo === 'greedy' ? hOf(s, c) : g[c] + hOf(s, c));
  for (let guard = 0; open.size && guard < W * H * 4; guard += 1) {
    let best = null;
    for (const c of open) {
      if (best == null) { best = c; continue; }
      const [pc, pb] = [prio(c), prio(best)];
      const [hc, hb] = [hOf(s, c), hOf(s, best)];
      const [cx, cy] = parse(c);
      const [bx, by] = parse(best);
      if (pc < pb || (pc === pb && (hc < hb || (hc === hb && (cy < by || (cy === by && cx < bx)))))) best = c;
    }
    open.delete(best);
    closed.push(best);
    closedSet.add(best);
    if (best === s.goal) break;
    for (const n of neighbours(s, best)) {
      if (closedSet.has(n)) continue;
      const ng = g[best] + stepCost(s, n);
      if (g[n] === undefined || ng < g[n]) {
        g[n] = ng;
        parent[n] = best;
        open.add(n);
      }
    }
  }
  if (!closedSet.has(s.goal)) return { path: [], cost: null, closed, g };
  const path = [];
  for (let c = s.goal; c; c = parent[c]) path.unshift(c);
  return { path, cost: g[s.goal], closed, g };
}

/** The true cheapest cost (uniform-cost search), to judge whether a run was optimal. */
const optimalCost = (s) => search({ ...s, algo: 'astar', h: 'zero' }).cost;

const inBounds = (cell) => {
  const [x, y] = parse(cell);
  return Number.isInteger(x) && Number.isInteger(y) && x >= 0 && y >= 0 && x < W && y < H;
};

function reduce(state, action) {
  switch (action.type) {
    case 'inspect': {
      if (!inBounds(action.cell)) return { state };
      const cells = state.inspectedCells.includes(action.cell) ? state.inspectedCells : [...state.inspectedCells, action.cell];
      return { state: { ...state, inspected: action.cell, inspectedCells: cells } };
    }
    case 'moveGoal': {
      const c = action.cell;
      if (!inBounds(c) || c === state.goal) return { state };
      if (state.walls.includes(c) || c === state.start) {
        return { state, reject: { line: c === state.start ? 'The goal can\'t sit on the start.' : 'That cell is a wall. Drop the goal on an open cell.', highlight: ['cell-goal'] } };
      }
      return { state: { ...state, goal: c } };
    }
    case 'toggleWall': {
      const c = action.cell;
      if (!inBounds(c) || c === state.start || c === state.goal) return { state };
      const on = action.on ?? !state.walls.includes(c);
      const walls = on ? (state.walls.includes(c) ? state.walls : [...state.walls, c]) : state.walls.filter((w) => w !== c);
      return { state: { ...state, walls } };
    }
    case 'clearWalls':
      return { state: { ...state, walls: [] } };
    case 'setTool':
      return { state: { ...state, tool: action.tool } };
    case 'setH':
      if (!['manhattan', 'zero', 'over'].includes(action.h)) return { state };
      return { state: { ...state, h: action.h, algo: 'astar', tried: [...new Set([...state.tried, `h:${action.h}`])] } };
    case 'setAlgo':
      if (!['astar', 'greedy'].includes(action.algo)) return { state };
      return { state: { ...state, algo: action.algo, h: action.algo === 'greedy' ? 'manhattan' : state.h, tried: [...new Set([...state.tried, `algo:${action.algo}`])] } };
    case 'setup':
      // A mission can lay out its own board: { walls?, mud?, goal?, flag? }.
      return {
        state: {
          ...init({ start: state.start, goal: action.goal ?? state.goal, walls: action.walls ?? state.walls, mud: action.mud ?? state.mud, flag: action.flag === undefined ? state.flag : action.flag }),
          algo: action.algo ?? state.algo,
          h: action.h ?? state.h,
          tried: state.tried,
        },
      };
    default:
      return { state };
  }
}

function derive(s) {
  const r = search(s);
  const best = optimalCost(s);
  const onPath = new Set(r.path);
  const insp = s.inspected;
  const info = (c) => {
    if (!c) return null;
    const h = hOf(s, c);
    const g = r.g[c];
    return { cell: c, g: g ?? null, h, f: g == null ? null : (s.algo === 'greedy' ? h : g + h), mud: s.mud.includes(c), wall: s.walls.includes(c) };
  };
  return {
    pathFound: r.path.length > 0,
    path: r.path,
    pathCost: r.cost,
    optimal: best,
    isOptimal: r.cost != null && r.cost === best,
    exploredCount: r.closed.length,
    explored: r.closed,
    detour: r.cost == null ? null : r.cost - manhattan(s.start, s.goal),
    pathMud: r.path.filter((c) => s.mud.includes(c)).length,
    pathInspected: s.inspectedCells.filter((c) => onPath.has(c)).length,
    inspectedInfo: info(insp),
    inspectedIsStart: insp === s.start,
    inspectedIsMud: Boolean(insp && s.mud.includes(insp)),
    goalOnFlag: Boolean(s.flag && s.goal === s.flag),
    gOf: r.g,
    hStart: hOf(s, s.start),
  };
}

function narrate(action, prev, next) {
  switch (action.type) {
    case 'moveGoal':
      return next.pathFound ? `Goal moved. A* repathed: cost ${next.pathCost}, ${next.exploredCount} cells explored.` : 'No path to that goal.';
    case 'toggleWall':
      if (!next.pathFound) return 'The goal is sealed off: A* explored everything it could reach and gave up.';
      if (next.pathCost !== prev.pathCost) return `Wall placed. The path now costs ${next.pathCost}.`;
      return null;
    case 'setH':
      return next.h === 'zero' ? `h = 0: no guessing at all. ${next.exploredCount} cells explored.`
        : next.h === 'over' ? `h now overestimates (3 × distance). Path cost ${next.pathCost}, ${next.exploredCount} cells explored.`
          : `Honest Manhattan h. Path cost ${next.pathCost}, ${next.exploredCount} cells explored.`;
    case 'setAlgo':
      return next.algo === 'greedy' ? `Greedy: f = h only. Path cost ${next.pathCost}, ${next.exploredCount} explored.` : `A*: f = g + h. Path cost ${next.pathCost}, ${next.exploredCount} explored.`;
    case 'inspect': {
      const i = next.inspectedInfo;
      if (!i || action.live) return null;
      if (i.wall) return 'A wall: no state here.';
      return i.g == null ? `h = ${i.h} here, but A* never reached this cell, so it has no g.` : `g = ${i.g}, h = ${i.h}, f = ${i.f}.`;
    }
    default:
      return null;
  }
}

// Inspections are per mission; the board (goal, walls, heuristic) carries on.
const clearSelection = (s) => ({ ...s, inspected: null, inspectedCells: [] });

export { init, clearSelection, reduce, derive, narrate };
