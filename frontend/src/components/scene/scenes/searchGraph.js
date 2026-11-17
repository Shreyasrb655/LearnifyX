// The map shared by the Problem Solving & Search scenes: 9 states, 10 two-way roads with costs.
// Neighbours are always visited in alphabetical order, so every algorithm's run is deterministic.
//   BFS  expands S A B C D E G        -> path S-B-G        (2 roads, cost 11)
//   DFS  expands S A C F D G          -> path S-A-D-G      (3 roads, cost 9)
//   UCS  expands S A B C E F H G      -> path S-B-E-H-G    (4 roads, cost 6); G first enters at 11, then drops to 6.

export const START = 'S';
export const GOAL = 'G';

export const NODES = {
  S: { x: 60, y: 180 },
  A: { x: 190, y: 90 },
  B: { x: 190, y: 270 },
  C: { x: 330, y: 45 },
  D: { x: 330, y: 160 },
  E: { x: 330, y: 300 },
  F: { x: 480, y: 40 },
  H: { x: 480, y: 300 },
  G: { x: 590, y: 190 },
};

export const EDGES = [
  ['S', 'A', 1], ['S', 'B', 2], ['A', 'C', 1], ['A', 'D', 7], ['B', 'E', 1],
  ['B', 'G', 9], ['C', 'F', 1], ['D', 'G', 1], ['E', 'H', 1], ['H', 'G', 2],
];

export const ADJ = Object.fromEntries(Object.keys(NODES).map((n) => [n, []]));
EDGES.forEach(([a, b, w]) => {
  ADJ[a].push({ to: b, w });
  ADJ[b].push({ to: a, w });
});
Object.values(ADJ).forEach((list) => list.sort((p, q) => p.to.localeCompare(q.to)));

export const edgeKey = (a, b) => [a, b].sort().join('-');
export const weight = (a, b) => ADJ[a]?.find((e) => e.to === b)?.w;
export const isNeighbour = (a, b) => weight(a, b) !== undefined;
export const pathCost = (path) => path.slice(1).reduce((sum, n, i) => sum + (weight(path[i], n) ?? 0), 0);
