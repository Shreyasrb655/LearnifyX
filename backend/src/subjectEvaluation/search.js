// BFS and DFS as in the notes: BFS checks for the goal when a child is found, DFS when a node is taken from the stack.
export function search({ edges, goal, algo, start = 'A', stopAfter = 99 }) {
  const parent = { [start]: null }; let frontier = [start]; const explored = []; let found = false;
  while (frontier.length && !found && explored.length < stopAfter) {
    const k = algo === 'bfs' ? frontier[0] : frontier.at(-1); frontier = frontier.filter((x) => x !== k); explored.push(k);
    if (algo === 'dfs' && k === goal) { found = true; break; }
    const kids = edges.flatMap(([a, b]) => (a === k ? [b] : b === k ? [a] : [])).sort().filter((c) => !(c in parent));
    for (const c of algo === 'dfs' ? kids.reverse() : kids) { parent[c] = k; if (algo === 'bfs' && c === goal) { found = true; break; } frontier.push(c); }
  }
  return { explored, frontier, found };
}
