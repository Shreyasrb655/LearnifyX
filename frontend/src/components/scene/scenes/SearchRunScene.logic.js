// Scene logic for SearchRunScene (Problem Solving ch2-3): BFS, DFS and uniform-cost search step by
// step on the shared map. The frontier and explored set are the state; 'step' expands the node the
// algorithm picks, 'expand' is the student tapping the node they think comes next (rejected with the
// reason when it isn't). The goal test runs when G is taken off the frontier, not when it is first seen.
// No React.
import { ADJ, GOAL, START, pathCost } from './searchGraph.js';

export const MODES = ['bfs', 'dfs', 'ucs'];
export const MODE_NAME = { bfs: 'BFS', dfs: 'DFS', ucs: 'UCS' };
const MAX_STEPS = 30;

function fresh(mode, remember = true) {
  return {
    mode,
    remember,
    frontier: [{ id: START, g: 0, parent: null }],
    explored: [],
    order: [],          // expansion order, repeats included (only possible with remember off)
    parent: {},
    found: false,
    loop: false,
    tapExpands: 0,
    goalImproved: false,
    goalFirstG: null,
    lastExpanded: null,
  };
}

const init = (config = {}) => fresh(config.mode ?? 'bfs');

/** Index in the frontier of the node the algorithm expands next. */
function nextIndex(s) {
  if (!s.frontier.length) return -1;
  if (s.mode === 'bfs') return 0;
  if (s.mode === 'dfs') return s.frontier.length - 1;
  let best = 0;
  s.frontier.forEach((f, i) => {
    const b = s.frontier[best];
    if (f.g < b.g || (f.g === b.g && f.id < b.id)) best = i;
  });
  return best;
}

function expandAt(s, idx) {
  if (s.found || s.loop || idx < 0) return s;
  const node = s.frontier[idx];
  const frontier = s.frontier.filter((_, i) => i !== idx);
  const parent = { ...s.parent, [node.id]: node.parent };
  const order = [...s.order, node.id];
  if (!s.remember && s.order.includes(node.id)) {
    return { ...s, frontier, order, loop: true, lastExpanded: node.id };
  }
  const explored = s.explored.includes(node.id) ? s.explored : [...s.explored, node.id];
  const base = { ...s, frontier, parent, order, explored, lastExpanded: node.id };
  if (node.id === GOAL) return { ...base, found: true, goalG: node.g };

  let next = frontier;
  let { goalImproved, goalFirstG } = s;
  const nbrs = ADJ[node.id];
  if (s.mode === 'bfs') {
    nbrs.forEach(({ to, w }) => {
      if (explored.includes(to) || next.some((f) => f.id === to)) return;
      next = [...next, { id: to, g: node.g + w, parent: node.id }];
    });
  } else if (s.mode === 'dfs') {
    // Push in reverse so the alphabetically first neighbour sits on top; a node already on the stack
    // moves to the top (it was reached again, more recently).
    [...nbrs].reverse().forEach(({ to, w }) => {
      if (s.remember && explored.includes(to)) return;
      next = [...next.filter((f) => f.id !== to), { id: to, g: node.g + w, parent: node.id }];
    });
  } else {
    nbrs.forEach(({ to, w }) => {
      if (explored.includes(to)) return;
      const g = node.g + w;
      const at = next.findIndex((f) => f.id === to);
      if (at < 0) {
        next = [...next, { id: to, g, parent: node.id }];
        if (to === GOAL && goalFirstG == null) goalFirstG = g;
      } else if (g < next[at].g) {
        next = next.map((f, i) => (i === at ? { id: to, g, parent: node.id } : f));
        if (to === GOAL) goalImproved = true;
      }
    });
  }
  return { ...base, frontier: next, goalImproved, goalFirstG };
}

function reduce(state, action) {
  switch (action.type) {
    case 'step':
      return { state: expandAt(state, nextIndex(state)) };
    case 'run': {
      let s = state;
      for (let i = 0; i < MAX_STEPS && !s.found && !s.loop && s.frontier.length; i += 1) s = expandAt(s, nextIndex(s));
      return { state: s };
    }
    case 'expand': {
      if (state.found || state.loop) return { state };
      const at = state.frontier.findIndex((f) => f.id === action.node);
      const want = state.frontier[nextIndex(state)];
      if (!want) return { state };
      const minG = Math.min(...state.frontier.map((f) => f.g));
      // UCS: any node tied for the lowest g is a fair pick.
      const ok = at >= 0 && (state.mode === 'ucs' ? state.frontier[at].g === minG : at === nextIndex(state));
      if (!ok) {
        const why = at < 0
          ? `${action.node} isn't on the frontier. Only the amber frontier nodes can be expanded.`
          : state.mode === 'bfs' ? `BFS takes the OLDEST frontier node. ${want.id} joined the queue first.`
            : state.mode === 'dfs' ? `DFS takes the NEWEST frontier node, the top of the stack: ${want.id}.`
              : `UCS takes the cheapest path so far. ${want.id} has g = ${want.g}, ${action.node} has g = ${state.frontier[at].g}.`;
        return { state, reject: { line: why, highlight: [`node-${want.id}`] } };
      }
      return { state: { ...expandAt(state, at), tapExpands: state.tapExpands + 1 }, ok: true };
    }
    case 'setMode':
      if (!MODES.includes(action.mode)) return { state };
      return { state: fresh(action.mode, true) };
    case 'toggleExplored':
      return { state: fresh(state.mode, !state.remember) };
    case 'reset': {
      // Optional mode and a few automatic expansions, so a mission can open mid-search.
      let s = fresh(action.mode ?? state.mode, action.remember ?? true);
      for (let i = 0; i < (action.pre ?? 0); i += 1) s = expandAt(s, nextIndex(s));
      return { state: s };
    }
    default:
      return { state };
  }
}

function pathTo(s, id) {
  const out = [];
  let cur = id;
  for (let guard = 0; cur && guard < 20; guard += 1) {
    out.unshift(cur);
    cur = s.parent[cur];
  }
  return out;
}

function derive(s) {
  const ni = nextIndex(s);
  const path = s.found ? pathTo(s, GOAL) : [];
  const goalOnFrontier = s.frontier.find((f) => f.id === GOAL);
  return {
    next: s.found || s.loop ? null : s.frontier[ni]?.id ?? null,
    frontierIds: s.frontier.map((f) => f.id),
    path,
    pathCost: s.found ? pathCost(path) : null,
    pathRoads: s.found ? path.length - 1 : null,
    expandedCount: s.order.length,
    goalFrontierG: goalOnFrontier ? goalOnFrontier.g : null,
  };
}

function narrate(action, prev, next) {
  if (!['step', 'expand'].includes(action.type)) {
    if (action.type === 'setMode') return `${MODE_NAME[next.mode]} ready. The frontier holds only S.`;
    if (action.type === 'toggleExplored') return next.remember ? 'Explored set back on: visited states are never expanded twice.' : 'Explored set OFF. The search forgets where it has been.';
    return null;
  }
  if (next.found || next.loop || next.order.length === prev.order.length) return null;
  const n = next.lastExpanded;
  const added = next.frontier.filter((f) => !prev.frontier.some((p) => p.id === f.id)).map((f) => f.id);
  if (next.goalImproved && !prev.goalImproved) return null;
  return added.length ? `Expanded ${n}: ${added.join(', ')} join${added.length === 1 ? 's' : ''} the frontier.` : `Expanded ${n}: nothing new to add.`;
}

// Every mission sets up its own search via on_start or the mode buttons.
const clearSelection = (s) => s;

export { init, clearSelection, reduce, derive, narrate };
