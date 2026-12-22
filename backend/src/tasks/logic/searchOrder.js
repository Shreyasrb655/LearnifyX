// Task kind "search_order": a tree/graph on screen; the student taps nodes in the order the named
// algorithm expands them (the frontier panel updates from THEIR taps), then taps the final path.
// Pure, shared (see agentRun.js).
//
// spec: { algo: 'bfs'|'dfs'|'ucs', nodes: [{id,x,y}], edges: [[from,to,cost]], start, goal }
// Children of a node are tried in the order their edges are listed. DFS expands the first-listed child first.
// A node is "expanded" when it is taken off the frontier. The expansion phase ends when the goal is expanded.
export const ALGOS = { bfs: 'Breadth-first search', dfs: 'Depth-first search', ucs: 'Uniform-cost search' };

const children = (spec, id) => spec.edges.filter((e) => e[0] === id).map((e) => ({ id: e[1], cost: e[2] ?? 1 }));

export function initState(spec) {
  return { expanded: [], frontier: [{ id: spec.start, cost: 0, parent: null, seq: 0 }], seq: 1, parent: { [spec.start]: null }, done: false };
}

/** The node the algorithm would expand next from this frontier. */
export function nextNode(spec, state) {
  const f = state.frontier;
  if (!f.length) return null;
  if (spec.algo === 'bfs') return f.reduce((a, b) => (b.seq < a.seq ? b : a)).id;
  if (spec.algo === 'dfs') return f.reduce((a, b) => (b.seq > a.seq ? b : a)).id;
  return f.reduce((a, b) => (b.cost < a.cost || (b.cost === a.cost && b.seq < a.seq) ? b : a)).id;
}

/** Expands `id` (must be on the frontier). Returns { state } or { error } if it is not on the frontier. */
export function expand(spec, state, id) {
  const entry = state.frontier.find((n) => n.id === id);
  if (!entry || state.done) return { error: 'not_on_frontier' };
  const frontier = state.frontier.filter((n) => n.id !== id);
  const parent = { ...state.parent };
  let seq = state.seq;
  const kids = children(spec, id);
  // DFS pushes children so the first-listed ends up expanded first: give later children lower seq.
  const ordered = spec.algo === 'dfs' ? [...kids].reverse() : kids;
  const closed = new Set([...state.expanded, id]);
  for (const c of ordered) {
    if (closed.has(c.id)) continue;
    const dup = frontier.find((n) => n.id === c.id);
    const cost = entry.cost + c.cost;
    if (dup) {
      if (spec.algo === 'ucs' && cost < dup.cost) { dup.cost = cost; dup.parent = id; parent[c.id] = id; }
      else if (spec.algo === 'dfs') { frontier.splice(frontier.indexOf(dup), 1); frontier.push({ id: c.id, cost, parent: id, seq: seq++ }); parent[c.id] = id; }
      continue;
    }
    frontier.push({ id: c.id, cost, parent: id, seq: seq++ });
    parent[c.id] = id;
  }
  const expanded = [...state.expanded, id];
  return { state: { expanded, frontier, seq, parent, done: id === spec.goal } };
}

export function pathTo(parent, goal) {
  const path = [];
  for (let n = goal; n != null; n = parent[n]) path.unshift(n);
  return path;
}

export function solve(spec) {
  let state = initState(spec);
  let guard = 0;
  while (!state.done && guard++ < 200) {
    const id = nextNode(spec, state);
    if (id == null) throw new Error('search_order: goal unreachable');
    state = expand(spec, state, id).state;
  }
  if (!state.done) throw new Error('search_order: did not reach the goal');
  return { expand: state.expanded, path: pathTo(state.parent, spec.goal) };
}

/** Grades { task:'search_order', expand:[ids], path:[ids] }: the expansions then the path form one run of steps. */
export function grade(spec, key, response) {
  const gotE = Array.isArray(response?.expand) ? response.expand : [];
  const gotP = Array.isArray(response?.path) ? response.path : [];
  const steps = [
    ...key.expand.map((want, i) => ({ label: `Expand #${i + 1}: ${want}`, ok: gotE[i] === want, got: gotE[i] ?? null })),
    ...key.path.map((want, i) => ({ label: `Path node ${i + 1}: ${want}`, ok: gotP[i] === want, got: gotP[i] ?? null })),
  ];
  const expandOk = steps.slice(0, key.expand.length);
  let good = 0;
  while (good < steps.length && steps[good].ok) good++;
  // The path only counts if every expansion before it was right.
  const exact = good === steps.length && gotE.length === key.expand.length && gotP.length === key.path.length;
  return {
    is_correct: exact, partial_score: exact ? 1 : good / steps.length,
    rubric: { steps, first_mistake: good < steps.length ? good + 1 : null, counted: good, of: steps.length, expansions_right: expandOk.every((s) => s.ok) },
  };
}

export const answered = (response) => (Array.isArray(response?.expand) && response.expand.length > 0) || (Array.isArray(response?.path) && response.path.length > 0);

/**
 * Phase 1A: a serious attempt for the onboarding evaluation (not correctness): at least two expansion
 * entries, every id a node of this graph, and at least one of them beyond the start. A wrong order counts;
 * only the start (or the start repeated), an unknown node or a path without expansions does not.
 */
export function meaningful(response, spec) {
  const ids = new Set((spec?.nodes ?? []).map((n) => n.id));
  const e = response?.expand; const p = response?.path ?? [];
  if (!Array.isArray(e) || !Array.isArray(p) || e.length < 2) return false;
  if (![...e, ...p].every((id) => ids.has(id))) return false;
  return e.some((id) => id !== spec.start);
}
