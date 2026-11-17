// Scene logic for SearchMapScene (Problem Solving ch1 "A problem is a map"): the state space as a
// map. Two tasks, set by a mission's on_start: 'succ' (tap the states one move from a given state)
// and 'path' (build a route from S one road at a time, tapping the last state again to undo).
// No React.
import { ADJ, GOAL, START, isNeighbour, pathCost } from './searchGraph.js';

const init = (config = {}) => ({
  task: config.task ?? 'succ',
  of: config.of ?? START,
  tapped: [],
  path: [START],
});

function reduce(state, action) {
  switch (action.type) {
    case 'task':
      return { state: { ...state, task: action.task, of: action.of ?? START, tapped: [], path: [START] } };
    case 'tapNode': {
      const n = action.node;
      if (!ADJ[n]) return { state };
      if (state.task === 'succ') {
        if (n === state.of) {
          return { state, reject: { line: `${n} is where we're standing. Tap the states ONE road away from it.`, highlight: [`node-${n}`] } };
        }
        const tapped = state.tapped.includes(n) ? state.tapped.filter((x) => x !== n) : [...state.tapped, n];
        return { state: { ...state, tapped } };
      }
      // path task
      const last = state.path[state.path.length - 1];
      if (n === last && state.path.length > 1) return { state: { ...state, path: state.path.slice(0, -1) } };
      if (last === GOAL) return { state, reject: { line: 'You are already at G. Tap G again to step back if you want another route.', highlight: [`node-${GOAL}`] } };
      if (!isNeighbour(last, n)) {
        return { state, reject: { line: `No road joins ${last} and ${n}. From ${last} you can go to ${ADJ[last].map((e) => e.to).join(', ')}.`, highlight: ADJ[last].map((e) => `node-${e.to}`) } };
      }
      return { state: { ...state, path: [...state.path, n] } };
    }
    case 'clearPath':
      return { state: { ...state, path: [START] } };
    default:
      return { state };
  }
}

function derive(s) {
  const succ = ADJ[s.of].map((e) => e.to);
  return {
    successors: succ,
    wrongTaps: s.tapped.filter((n) => !succ.includes(n)).length,
    pathEnd: s.path[s.path.length - 1],
    pathCost: pathCost(s.path),
    pathRoads: s.path.length - 1,
  };
}

function narrate(action, prev, next) {
  if (action.type !== 'tapNode') return null;
  if (next.task === 'succ') {
    if (next.tapped.length > prev.tapped.length) {
      const n = next.tapped[next.tapped.length - 1];
      return next.successors.includes(n) ? `${n}: one road from ${next.of}. A successor.` : null;
    }
    return null;
  }
  if (next.path.length > prev.path.length) {
    if (next.pathEnd === GOAL) return null;
    return `${next.path.join(' → ')}. Cost so far ${next.pathCost}.`;
  }
  if (next.path.length < prev.path.length) return `Stepped back to ${next.pathEnd}.`;
  return null;
}

// A new mission sets its own task via on_start, which clears the taps and the route.
const clearSelection = (s) => ({ ...s, tapped: [] });

export { init, clearSelection, reduce, derive, narrate };
