import { DEPARTMENTS, EMPLOYEES, EMP_COLUMNS, fmt, listNames, plural } from './sqlData.js';
// Scene logic for SqlFilterScene: state, moves, derived values and Steve's narration. No React.
const MIN = 40000;
const MAX = 75000;
const STEP = 1000;

const init = () => ({ threshold: MIN, folded: [] });

function reduce(state, action) {
  switch (action.type) {
    case 'setThreshold':
      return { state: { ...state, threshold: Math.min(MAX, Math.max(MIN, action.value)) } };
    case 'fold': {
      if (state.folded.includes(action.col)) return { state };
      if (EMP_COLUMNS.length - state.folded.length <= 1) {
        return { state, reject: { line: 'A SELECT list needs at least one column, so that last one has to stay.' } };
      }
      return { state: { ...state, folded: [...state.folded, action.col] } };
    }
    case 'unfold':
      return { state: { ...state, folded: state.folded.filter((c) => c !== action.col) } };
    default:
      return { state };
  }
}

const keptOf = (t) => EMPLOYEES.filter((e) => e.salary > t);

function derive(s) {
  const kept = keptOf(s.threshold);
  const keptIds = kept.map((e) => e.id);
  const goneDepts = DEPARTMENTS.filter((d) => !kept.some((e) => e.dept_id === d.id)).map((d) => d.name);
  return {
    kept: keptIds,
    keptCount: kept.length,
    visibleCols: EMP_COLUMNS.filter((c) => !s.folded.includes(c)),
    goneDepts,
    filtering: s.threshold > MIN,
  };
}

function narrate(action, prev, next) {
  if (action.type === 'setThreshold') {
    const gone = EMPLOYEES.filter((e) => prev.kept.includes(e.id) && !next.kept.includes(e.id)).map((e) => e.name);
    const back = EMPLOYEES.filter((e) => !prev.kept.includes(e.id) && next.kept.includes(e.id)).map((e) => e.name);
    const vanished = next.goneDepts.filter((d) => !prev.goneDepts.includes(d));
    if (gone.length) {
      const tail = vanished.length ? ` See ${listNames(vanished)} vanish?` : ` ${plural(next.keptCount, 'row')} left.`;
      return `You filtered out ${plural(gone.length, 'row')}: ${listNames(gone)} ${gone.length === 1 ? 'earns' : 'earn'} ${fmt(next.threshold)} or less.${tail}`;
    }
    if (back.length) return `${listNames(back)} ${back.length === 1 ? 'comes' : 'come'} back: the bar dropped below ${back.length === 1 ? 'that salary' : 'their salaries'}.`;
    return null;
  }
  if (action.type === 'fold') {
    return `${action.col} folds away. Still ${plural(next.keptCount, 'row')}: projection removes columns, never rows.`;
  }
  if (action.type === 'unfold') return `${action.col} is back in the SELECT list.`;
  return null;
}

// The bar and the folded columns are the query being built, not a selection: nothing to clear.
const clearSelection = (s) => s;

/**
 * The relational-algebra form of exactly the query shown: σ only when there is a WHERE, π only when
 * some columns are folded away; no filter and every column is just the relation.
 */
export function relAlgebra({ visibleCols, filtering, threshold }) {
  let e = 'employees';
  if (filtering) e = `σ salary > ${threshold} ( ${e} )`;
  if (visibleCols.length < EMP_COLUMNS.length) e = `π ${visibleCols.join(', ')} ( ${e} )`;
  return e;
}

export { init, clearSelection, reduce, derive, narrate, MIN, MAX, STEP };
