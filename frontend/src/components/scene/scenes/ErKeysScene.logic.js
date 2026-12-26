// Scene logic for ErKeysScene (Relational model ch1): build key sets over a small student table and
// watch uniqueness and minimality. usn and email are the two candidate keys; name repeats. No React.

export const KEY_COLUMNS = ['usn', 'name', 'email', 'dept'];
export const KEY_ROWS = [
  { id: 'R1', usn: '1BY22IS041', name: 'Rahul', email: 'rahul.k@bmsit.in', dept: 'ISE' },
  { id: 'R2', usn: '1BY22IS087', name: 'Priya', email: 'priya.n@bmsit.in', dept: 'ISE' },
  { id: 'R3', usn: '1BY22CS110', name: 'Rahul', email: 'rahul.s@bmsit.in', dept: 'CSE' },
];

// Phase 4, the changed example (config.case 'timetable'): a class timetable where no single column and
// no pair is unique; the smallest keys take three columns.
export const CASES = {
  students: { table: 'students', columns: KEY_COLUMNS, rows: KEY_ROWS },
  timetable: {
    table: 'timetable', columns: ['day', 'slot', 'room', 'course'],
    rows: [
      { id: 'R1', day: 'Mon', slot: '9:00', room: 'Lab1', course: 'DBMS' },
      { id: 'R2', day: 'Mon', slot: '9:00', room: 'Lab2', course: 'AI' },
      { id: 'R3', day: 'Mon', slot: '11:00', room: 'Lab1', course: 'AI' },
      { id: 'R4', day: 'Tue', slot: '9:00', room: 'Lab1', course: 'DBMS' },
    ],
  },
};
export const caseOf = (s) => CASES[s.case] ?? CASES.students;

const init = (config = {}) => ({ case: CASES[config.case] ? config.case : 'students', keySet: [] });

function reduce(state, action) {
  switch (action.type) {
    case 'toggleCol': {
      if (!caseOf(state).columns.includes(action.col)) return { state };
      const has = state.keySet.includes(action.col);
      return { state: { ...state, keySet: has ? state.keySet.filter((c) => c !== action.col) : [...state.keySet, action.col] } };
    }
    case 'clearSet':
      return { state: { ...state, keySet: [] } };
    default:
      return { state };
  }
}

/** Row ids that share the key set's values with another row (the clashes a bad key allows). */
export function clashesOf(keySet, rows = KEY_ROWS) {
  if (!keySet.length) return [];
  const seen = new Map();
  for (const r of rows) {
    const v = keySet.map((c) => r[c]).join('|');
    seen.set(v, [...(seen.get(v) ?? []), r.id]);
  }
  return [...seen.values()].filter((ids) => ids.length > 1).flat();
}

const isUniqueSet = (set, rows) => set.length > 0 && clashesOf(set, rows).length === 0;

function derive(s) {
  const { rows } = caseOf(s);
  const clashes = clashesOf(s.keySet, rows);
  const unique = isUniqueSet(s.keySet, rows);
  // Minimal: unique, and no proper subset (one column removed) is still unique.
  const minimal = unique && !s.keySet.some((_, i) => isUniqueSet(s.keySet.filter((x, j) => j !== i), rows));
  return { clashes, unique, minimal, keySize: s.keySet.length };
}

function narrate(action, prev, next) {
  if (action.type !== 'toggleCol' && action.type !== 'clearSet') return null;
  if (!next.keySize) return null;
  const set = `{${next.keySet.join(', ')}}`;
  if (!next.unique) return `${set} repeats: two rows share the same values, so it can't name a row on its own.`;
  if (!next.minimal) return `${set} is unique, so it's a superkey. But part of it already does the job: it isn't minimal.`;
  return null;
}

const clearSelection = (s) => ({ ...s, keySet: [] });

export { init, clearSelection, reduce, derive, narrate };
