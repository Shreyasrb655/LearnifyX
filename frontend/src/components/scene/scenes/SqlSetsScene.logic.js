import { EMPLOYEES, listNames, plural } from './sqlData.js';
// Scene logic for SqlSetsScene: state, moves, derived values and Steve's narration. No React.
const SET_A = EMPLOYEES.filter((e) => e.salary > 50000).map((e) => e.name);
const SET_B = EMPLOYEES.filter((e) => e.dept_id === 30).map((e) => e.name);
const OPS = {
  union: { sym: '∪', sql: 'UNION', label: 'UNION' },
  // Phase 4: UNION ALL keeps every row of both sides, so a name in both comes back twice.
  union_all: { sym: '∪+', sql: 'UNION ALL', label: 'UNION ALL' },
  intersect: { sym: '∩', sql: 'INTERSECT', label: 'INTERSECT' },
  except: { sym: '−', sql: 'EXCEPT', label: 'EXCEPT' },
};

const init = () => ({ op: null, flipped: false, compatTried: false });

function reduce(state, action) {
  switch (action.type) {
    case 'setOp': return { state: { ...state, op: action.op, compatTried: false } };
    case 'flip': return { state: { ...state, flipped: !state.flipped } };
    case 'tryCompat': return { state: { ...state, compatTried: true } };
    default: return { state };
  }
}

function resultOf({ op, flipped }) {
  const [L, R] = flipped ? [SET_B, SET_A] : [SET_A, SET_B];
  if (op === 'union') return [...new Set([...L, ...R])];
  if (op === 'union_all') return [...L, ...R];
  if (op === 'intersect') return L.filter((n) => R.includes(n));
  if (op === 'except') return L.filter((n) => !R.includes(n));
  return [];
}

function derive(s) {
  const result = resultOf(s);
  // Which Venn regions are lit: aOnly, both, bOnly.
  const unionLike = s.op === 'union' || s.op === 'union_all';
  const lit = {
    aOnly: unionLike || (s.op === 'except' && !s.flipped),
    both: unionLike || s.op === 'intersect',
    bOnly: unionLike || (s.op === 'except' && s.flipped),
  };
  // Names the result lists more than once (only UNION ALL can).
  const duplicates = [...new Set(result.filter((n, i) => result.indexOf(n) !== i))];
  return { result, resultCount: result.length, lit, duplicates, duplicateCount: result.length - new Set(result).size };
}

function narrate(action, prev, next) {
  if (action.type === 'setOp' || action.type === 'flip') {
    if (!next.op) return null;
    const names = listNames(next.result) || 'nobody';
    if (next.op === 'union') return `UNION: ${plural(next.resultCount, 'name')}. Karan is in both sets but is listed once.`;
    if (next.op === 'union_all') return `UNION ALL: ${plural(next.resultCount, 'row')}. ${listNames(next.duplicates)} ${next.duplicates.length === 1 ? 'is' : 'are'} in both sets, so ${next.duplicates.length === 1 ? 'comes' : 'come'} back twice: ALL keeps duplicates.`;
    if (next.op === 'intersect') return `INTERSECT keeps only the overlap: ${names}.`;
    return next.flipped
      ? `B EXCEPT A: Research people who aren't high earners. Just ${names}.`
      : `A EXCEPT B: high earners outside Research. That's ${names}.`;
  }
  if (action.type === 'tryCompat') return 'Error! UNION needs both sides to have the same columns. names has 1 column, departments has 2.';
  return null;
}

const NAME_POS = {
  Meena: { x: 120, y: 95 }, John: { x: 125, y: 150 }, Karan: { x: 230, y: 122 }, Priya: { x: 335, y: 122 },
};

// The chosen operation carries over (the swap mission flips EXCEPT); only the error demo clears.
const clearSelection = (s) => (s.compatTried ? { ...s, compatTried: false } : s);

export { init, clearSelection, reduce, derive, narrate, OPS, NAME_POS };
