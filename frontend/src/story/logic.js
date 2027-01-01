// What is right, with no drawing in it. Every answer in the story lessons is worked out here from the data on the screen,
// so there is no list of answers anywhere.

const same = (a, b) => a != null && b != null && a === b; // NULL is equal to nothing, not even to NULL
/** INNER JOIN: one pair for every employee and department where the ids are equal. */
export const innerPairs = ({ emp, dept }) => emp.flatMap((e, i) => dept.flatMap((d, j) => (same(e.id, d.id) ? [[i, j]] : [])));
/** LEFT JOIN from one side: the inner pairs, and every row of that side without a partner (with null). */
export function leftPairs(data, side = 'emp') {
  const inner = innerPairs(data);
  const lost = data[side].map((_, i) => i).filter((i) => !inner.some((p) => p[side === 'emp' ? 0 : 1] === i));
  return [...inner, ...lost.map((i) => (side === 'emp' ? [i, null] : [null, i]))];
}
const keyOf = (p) => p.map((x) => x ?? '-').join(':');
export const samePairs = (a, b) => a.length === b.length && new Set(a.map(keyOf)).size === a.length && a.every((p) => b.some((q) => keyOf(p) === keyOf(q)));

/** BFS and DFS as in the notes. BFS checks a house for the star when it is found (Figure 3.11), DFS when it is opened (Figure 3.16). */
export class Search {
  constructor({ edges, start, goal, algo }) { Object.assign(this, { edges, start, goal, algo }); this.frontier = [start]; this.explored = []; this.parent = { [start]: null }; this.peak = 1; this.found = algo === 'bfs' && start === goal; this.failed = false; }
  get next() { return this.algo === 'bfs' ? this.frontier[0] : this.frontier.at(-1); }
  near(k) { return this.edges.flatMap(([a, b]) => (a === k ? [b] : b === k ? [a] : [])).sort(); }
  /** Opens the next house. Returns what happens, one thing at a time, for the picture and the code to show. */
  open() {
    const k = this.next; if (k == null) { this.failed = true; return [{ t: 'empty' }]; }
    const out = [{ t: 'pop', k }]; this.frontier = this.frontier.filter((x) => x !== k);
    if (this.algo === 'dfs') { out.push({ t: 'goal', k, hit: k === this.goal }); if (k === this.goal) { this.explored.push(k); this.found = true; return out; } }
    this.explored.push(k); out.push({ t: 'explore', k }); const kids = this.near(k).filter((c) => c !== this.parent[k]);
    for (const c of this.algo === 'dfs' ? [...kids].reverse() : kids) {
      if (c in this.parent) { out.push({ t: 'seen', k: c }); continue; }
      this.parent[c] = k;
      if (this.algo === 'bfs') { out.push({ t: 'goal', k: c, hit: c === this.goal }); if (c === this.goal) { this.found = true; return out; } }
      this.frontier.push(c); out.push({ t: 'insert', k: c }); this.peak = Math.max(this.peak, this.frontier.length);
    }
    return out;
  }
  run() { for (let i = 0; !this.found && !this.failed && i < 99; i += 1) this.open(); return this; }
  get path() { const p = []; for (let k = this.goal; k != null && k in this.parent; k = this.parent[k]) p.unshift(k); return p; }
}

/** Bubble sort with fixed loops. Items are { v, id }, so that equal values keep their own person. */
export function bubble(items) {
  const a = [...items]; const passes = []; let swaps = 0; let comps = 0;
  for (let end = a.length - 1; end > 0; end -= 1) {
    let n = 0; for (let i = 0; i < end; i += 1) { comps += 1; if (a[i].v > a[i + 1].v) { [a[i], a[i + 1]] = [a[i + 1], a[i]]; n += 1; } }
    swaps += n; passes.push({ after: [...a], swaps: n });
  }
  return { passes, swaps, comps, sorted: a };
}
export const ids = (items) => items.map((x) => x.id).join(',');

/** The level a knowledge check gives. normal: 4 questions, complex: 6. */
export function levelOf(kind, right, reasoned) {
  const [top, mid] = kind === 'normal' ? [3, 2] : [5, 3];
  if (right >= top) return reasoned ? 'Understood' : 'Average';
  return right >= mid ? 'Average' : 'Needs support';
}
