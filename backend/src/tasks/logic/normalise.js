// Task kind "normalise": given a table and its functional dependencies, the student builds new tables
// from its columns until every table is in the target normal form. Graded by closure-based checks:
// every column kept, join stays lossless (chase), every table in the target form. Pure, shared.
//
// spec: { attrs: ['a','b',...], fds: [[['a'],['b']], ...], target: '2NF'|'3NF'|'BCNF' }
const sorted = (xs) => [...new Set(xs)].sort();
const subsets = (arr) => { const out = []; for (let m = 1; m < (1 << arr.length); m++) out.push(arr.filter((_, i) => m & (1 << i))); return out; };

export function closure(attrs, fds) {
  const c = new Set(attrs);
  let grew = true;
  while (grew) {
    grew = false;
    for (const [l, r] of fds) if (l.every((a) => c.has(a)) && r.some((a) => !c.has(a))) { r.forEach((a) => c.add(a)); grew = true; }
  }
  return c;
}

/** The FDs that hold inside `table` (closure projection): X -> (closure(X) ∩ table) \ X for every subset X. */
export function project(table, fds) {
  const out = [];
  for (const x of subsets(table)) {
    const rhs = [...closure(x, fds)].filter((a) => table.includes(a) && !x.includes(a));
    if (rhs.length) out.push([x, sorted(rhs)]);
  }
  return out;
}

export function candidateKeys(table, fds) {
  const keys = [];
  for (const x of subsets(table).sort((a, b) => a.length - b.length)) {
    const cl = closure(x, fds);
    if (table.every((a) => cl.has(a)) && !keys.some((key) => key.every((a) => x.includes(a)))) keys.push(sorted(x));
  }
  return keys;
}

export function normalFormOf(table, fds) {
  const keys = candidateKeys(table, fds);
  const prime = new Set(keys.flat());
  const proj = project(table, fds);
  const isSuper = (x) => table.every((a) => closure(x, fds).has(a));
  const partial = proj.some(([l, r]) => r.some((a) => !prime.has(a) && !l.includes(a)) && keys.some((key) => l.every((a) => key.includes(a)) && l.length < key.length));
  const bcnf = proj.every(([l]) => isSuper(l));
  const threeNf = proj.every(([l, r]) => isSuper(l) || r.every((a) => prime.has(a) || l.includes(a)));
  if (bcnf) return 'BCNF';
  if (threeNf) return '3NF';
  if (!partial) return '2NF';
  return '1NF';
}
const RANK = { '1NF': 1, '2NF': 2, '3NF': 3, BCNF: 4 };
export const meets = (nf, target) => RANK[nf] >= RANK[target];

/** Chase test: is the decomposition of `attrs` into `tables` lossless under `fds`? */
export function isLossless(attrs, tables, fds) {
  const rows = tables.map((t, i) => attrs.map((a) => (t.includes(a) ? `a_${a}` : `b_${i}_${a}`)));
  let changed = true;
  while (changed) {
    changed = false;
    for (const [l, r] of fds) {
      const idx = (a) => attrs.indexOf(a);
      for (let i = 0; i < rows.length; i++) for (let j = i + 1; j < rows.length; j++) {
        if (!l.every((a) => rows[i][idx(a)] === rows[j][idx(a)])) continue;
        for (const a of r) {
          const x = rows[i][idx(a)]; const y = rows[j][idx(a)];
          if (x === y) continue;
          const keep = x.startsWith('a_') ? x : y; const drop = keep === x ? y : x;
          for (const row of rows) for (let c = 0; c < row.length; c++) if (row[c] === drop) row[c] = keep;
          changed = true;
        }
      }
    }
  }
  return rows.some((row) => row.every((v) => v.startsWith('a_')));
}

/** Canonical answer: 3NF/2NF by synthesis from a minimal-ish cover, BCNF by repeated splitting. */
export function solve(spec) {
  const { attrs, fds, target } = spec;
  let tables;
  if (target === 'BCNF') {
    tables = [sorted(attrs)];
    let again = true;
    while (again) {
      again = false;
      for (let i = 0; i < tables.length && !again; i++) {
        const t = tables[i];
        const bad = project(t, fds).find(([l]) => !t.every((a) => closure(l, fds).has(a)));
        if (bad) {
          const [l] = bad;
          const x = sorted([...closure(l, fds)].filter((a) => t.includes(a)));
          tables.splice(i, 1, x, sorted([...l, ...t.filter((a) => !x.includes(a))]));
          again = true;
        }
      }
    }
  } else {
    // Synthesis: one table per FD left side (grouped), plus a key table if none holds a key.
    const byLeft = new Map();
    for (const [l, r] of fds) { const key = sorted(l).join(','); byLeft.set(key, sorted([...(byLeft.get(key) ?? sorted(l)), ...r])); }
    tables = [...byLeft.values()];
    const keys = candidateKeys(sorted(attrs), fds);
    if (!tables.some((t) => keys.some((key) => key.every((a) => t.includes(a))))) tables.push(keys[0]);
    tables = tables.filter((t, i) => !tables.some((u, j) => j !== i && t.every((a) => u.includes(a)) && (u.length > t.length || j < i)));
  }
  tables = tables.map(sorted).sort((a, b) => a.join().localeCompare(b.join()));
  return { tables, keys: candidateKeys(sorted(attrs), fds), original_nf: normalFormOf(sorted(attrs), fds) };
}

/**
 * Grades { task:'normalise', tables:[[cols]] }: checks in order, marks up to the first one that fails.
 * The normal form of a table looks at every subset of its columns, so the work doubles with each column. A
 * made-up column always fails the first check (0 marks): then no table is looked at. Only columns of the
 * question are left after that, each once per table, and a table that is there twice is checked once.
 */
export function grade(spec, key, response) {
  const attrs = sorted(spec.attrs);
  const given = (Array.isArray(response?.tables) ? response.tables : []).filter((t) => Array.isArray(t));
  const valid = given.every((t) => t.every((a) => attrs.includes(a)));
  const tables = valid ? given.map(sorted).filter((t) => t.length) : [];
  const distinct = [...new Map(tables.map((t) => [t.join('\u0001'), t])).values()];
  const covered = attrs.every((a) => distinct.some((t) => t.includes(a)));
  const allNf = distinct.length > 0 && distinct.every((t) => meets(normalFormOf(t, spec.fds), spec.target));
  const splits = tables.length >= 2 && !distinct.some((t) => attrs.every((a) => t.includes(a)));
  const lossless = covered && distinct.length > 0 && isLossless(attrs, distinct, spec.fds);
  const checks = [
    { label: 'Every column is kept in some table', ok: covered && valid, ...(valid ? {} : { got: 'a column that is not in this question' }) },
    { label: 'The table is split (not left as one table)', ok: splits },
    { label: 'Joining the tables back loses nothing (lossless join)', ok: lossless },
    { label: `Every table is in ${spec.target}`, ok: allNf },
  ];
  let good = 0;
  while (good < checks.length && checks[good].ok) good++;
  const exact = good === checks.length;
  // Keeping every column is only the entry condition (it is true of the untouched table too), so marks
  // start from the split: (checks passed in a row after the first) / (the rest).
  return { is_correct: exact, partial_score: exact ? 1 : Math.max(0, good - 1) / (checks.length - 1), rubric: { steps: checks, first_mistake: exact ? null : good + 1, counted: good, of: checks.length, tables } };
}

export const answered = (response) => Array.isArray(response?.tables) && response.tables.some((t) => Array.isArray(t) && t.length > 0);

/**
 * Phase 1A: a serious attempt for the onboarding evaluation (not correctness): every original column is
 * placed in some table and no column is made up. One table holding every column is a real "no split
 * needed" answer and counts; a stray column, empty tables or a column used twice to hide a gap do not.
 */
export function meaningful(response, spec) {
  const tables = response?.tables;
  if (!Array.isArray(tables) || !tables.every((t) => Array.isArray(t))) return false;
  const attrs = spec?.attrs ?? [];
  const placed = new Set(tables.flat());
  return attrs.length > 0 && [...placed].every((a) => attrs.includes(a)) && attrs.every((a) => placed.has(a));
}
