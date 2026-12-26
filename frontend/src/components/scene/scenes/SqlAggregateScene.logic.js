import { DEPARTMENTS, EMPLOYEES, EMPTY_DEPT, avg, fmt, listNames, plural } from './sqlData.js';
// Scene logic for SqlAggregateScene: state, moves, derived values and Steve's narration. No React.

// Phase 4: what SQL's aggregates do with NULL, as plain functions over any rows, so a test can check them
// on data of its own. COUNT(*) counts rows; COUNT(col), SUM, AVG, MIN and MAX skip NULL, and the last
// four give NULL when nothing is left.
export const AGGREGATES = ['avg', 'sum', 'min', 'max'];
export function aggregate(rows, fn, col) {
  if (fn === 'count_star') return rows.length;
  const xs = rows.map((r) => r[col]).filter((v) => v != null);
  if (fn === 'count') return xs.length;
  if (!xs.length) return null;
  if (fn === 'sum') return xs.reduce((a, b) => a + b, 0);
  if (fn === 'avg') return xs.reduce((a, b) => a + b, 0) / xs.length;
  if (fn === 'min') return Math.min(...xs);
  if (fn === 'max') return Math.max(...xs);
  throw new Error(`unknown aggregate ${fn}`);
}
/** left LEFT JOIN right ON on(l, r): every left row once per match, or once with the right side all NULL. */
export function leftJoin(left, right, on, rightCols) {
  return left.flatMap((l) => {
    const hits = right.filter((r) => on(l, r));
    return hits.length ? hits.map((r) => ({ ...l, ...r })) : [{ ...l, ...Object.fromEntries(rightCols.map((c) => [c, null])) }];
  });
}
const H_MIN = 40000;
const H_MAX = 65000;
const H_STEP = 500;

// leftJoin: departments LEFT JOIN employees, so Marketing (nobody works there) is a group of one all-NULL row.
// countStar / countCol: COUNT(*) and COUNT(e.salary) shown beside each group.
const init = () => ({ grouped: false, agg: null, having: null, whereAvgTried: false, leftJoin: false, countStar: false, countCol: false });

function reduce(state, action) {
  switch (action.type) {
    case 'group':
      return { state: { ...state, grouped: !state.grouped, having: state.grouped ? null : state.having } };
    case 'setAgg': {
      const agg = state.agg === action.agg ? null : action.agg;
      // The HAVING bar tests AVG, so it stays only while AVG is the aggregate.
      return { state: { ...state, agg, having: agg === 'avg' ? state.having : null } };
    }
    case 'setHaving':
      if (!state.grouped || state.agg !== 'avg') {
        return { state, reject: { line: 'HAVING compares a value per group, so it needs GROUP BY and AVG turned on first.', highlight: [state.grouped ? 'agg-avg' : 'group-btn'] } };
      }
      return { state: { ...state, having: Math.min(H_MAX, Math.max(H_MIN, action.value)) } };
    case 'tryWhereAvg':
      return { state: { ...state, whereAvgTried: true } };
    case 'toggleLeftJoin':
      return { state: { ...state, leftJoin: !state.leftJoin } };
    case 'toggleCount':
      if (!state.grouped) return { state, reject: { line: 'Group first: COUNT gives one number per group.', highlight: ['group-btn'] } };
      return { state: action.which === 'star' ? { ...state, countStar: !state.countStar } : { ...state, countCol: !state.countCol } };
    // A fresh start for the counting step: grouped, no aggregate or HAVING yet, Marketing kept by the LEFT JOIN.
    case 'startCounts':
      return { state: { ...init(), grouped: true, leftJoin: true } };
    default:
      return { state };
  }
}

const EMP_COLS = ['emp_id', 'emp_name', 'salary'];
const asJoined = (e) => ({ emp_id: e.id, emp_name: e.name, salary: e.salary });
// The rows the query groups: the inner join, or with LEFT JOIN also Marketing's one row of NULLs.
function joinedRows(s) {
  const depts = s.leftJoin ? [...DEPARTMENTS, EMPTY_DEPT] : DEPARTMENTS;
  const rows = leftJoin(depts.map((d) => ({ dept_id: d.id, dept_name: d.name })), EMPLOYEES.map((e) => ({ ...asJoined(e), e_dept: e.dept_id })),
    (d, e) => d.dept_id === e.e_dept, [...EMP_COLS, 'e_dept']);
  return s.leftJoin ? rows : rows.filter((r) => r.emp_id != null);
}

function groupsOf(s) {
  const rows = joinedRows(s);
  const depts = s.leftJoin ? [...DEPARTMENTS, EMPTY_DEPT] : DEPARTMENTS;
  return depts.map((d) => {
    const mine = rows.filter((r) => r.dept_id === d.id);
    const members = EMPLOYEES.filter((e) => e.dept_id === d.id);
    const a = aggregate(mine, 'avg', 'salary');
    // HAVING AVG > x: an average of NULL is unknown, so that group never passes.
    return {
      id: d.id, name: d.name, members, avg: a, count: members.length, nullRows: mine.length - members.length,
      value: s.agg ? aggregate(mine, s.agg, 'salary') : null,
      countStar: aggregate(mine, 'count_star'), countCol: aggregate(mine, 'count', 'salary'),
      passes: s.having == null || (a != null && a > s.having),
    };
  });
}

function derive(s) {
  const groups = groupsOf(s);
  const kept = groups.filter((g) => g.passes);
  return {
    groups,
    keptGroups: kept.map((g) => g.name),
    keptCount: s.grouped ? kept.length : 0,
    overallAvg: avg(EMPLOYEES.map((e) => e.salary)),
    overall: s.agg ? aggregate(EMPLOYEES, s.agg, 'salary') : null,
    // Groups whose COUNT(*) and COUNT(e.salary) differ while both counts are on: the NULL rows.
    countsDiffer: s.grouped && s.countStar && s.countCol ? kept.filter((g) => g.countStar !== g.countCol).map((g) => g.name) : [],
    // The aggregate's top group (for SUM/MIN/MAX/AVG questions).
    topGroup: s.grouped && s.agg ? [...kept].filter((g) => g.value != null).sort((a, b) => b.value - a.value)[0]?.name ?? null : null,
  };
}

/** The SELECT line of the query as it stands. Without GROUP BY an aggregate makes one row for everyone, and a name beside it is not allowed. */
export function selectLine(s) {
  const parts = s.grouped ? ['d.dept_name'] : s.agg ? [] : ['e.name', 'e.salary'];
  if (s.agg) parts.push(`${s.agg.toUpperCase()}(e.salary)`);
  if (s.grouped && s.countStar) parts.push('COUNT(*)');
  if (s.grouped && s.countCol) parts.push('COUNT(e.salary)');
  return `SELECT ${parts.join(', ')}`;
}

function narrate(action, prev, next) {
  if (action.type === 'group') {
    return next.grouped
      ? (next.leftJoin
        ? `${joinedRows(next).length} rows, ${next.groups.length} bins: ${next.groups.map((g) => `${g.name} ${g.countStar}`).join(', ')}. One output row per bin now.`
        : `Six rows, three bins: ${next.groups.map((g) => `${g.name} ${g.count}`).join(', ')}. One output row per bin now.`)
      : `Back to ${next.leftJoin ? 'seven loose rows, Marketing\'s NULL row too' : 'six loose rows'}.`;
  }
  if (action.type === 'setAgg' && next.agg === 'avg') {
    if (!next.grouped) return `Without GROUP BY, AVG squashes everyone into one number: ${fmt(next.overallAvg)}.`;
    return `Averages: ${next.groups.map((g) => `${g.name} ${fmt(g.avg)}`).join(', ')}.`;
  }
  if (action.type === 'setAgg' && next.agg) {
    const word = next.agg.toUpperCase();
    if (!next.grouped) return `Without GROUP BY, ${word} gives one number for everyone: ${fmt(next.overall)}.`;
    return `${word}(salary): ${next.groups.map((g) => `${g.name} ${fmt(g.value)}`).join(', ')}.`;
  }
  if (action.type === 'toggleLeftJoin') {
    return next.leftJoin
      ? 'LEFT JOIN keeps every department. Marketing has nobody, so its one row has NULL for the employee and the salary.'
      : 'Back to the inner join: Marketing has no match, so it is gone.';
  }
  if (action.type === 'toggleCount') {
    if (next.countsDiffer.length) {
      const g = next.groups.find((x) => x.name === next.countsDiffer[0]);
      return `${g.name}: COUNT(*) is ${g.countStar}, COUNT(e.salary) is ${g.countCol}. COUNT(*) counts the row; COUNT(e.salary) skips the NULL.`;
    }
    return null;
  }
  if (action.type === 'setHaving') {
    const dropped = prev.keptGroups.filter((g) => !next.keptGroups.includes(g));
    const back = next.keptGroups.filter((g) => !prev.keptGroups.includes(g));
    if (dropped.length) {
      const g = next.groups.find((x) => x.name === dropped[0]);
      return `HAVING AVG > ${fmt(next.having)}: ${listNames(dropped)} drop${dropped.length === 1 ? 's' : ''} out. ${dropped.length === 1 ? `Its average is ${fmt(g.avg)}.` : ''} ${plural(next.keptCount, 'department')} left.`.trim();
    }
    if (back.length) return `${listNames(back)} ${back.length === 1 ? 'is' : 'are'} back above the bar.`;
    return null;
  }
  if (action.type === 'tryWhereAvg') return 'Error! WHERE runs on single rows before any groups exist, so there is no AVG for it to test.';
  return null;
}

// Groups, AVG and the HAVING bar are the query being built; the WHERE-AVG error demo clears.
const clearSelection = (s) => (s.whereAvgTried ? { ...s, whereAvgTried: false } : s);

export { init, clearSelection, reduce, derive, narrate, H_MIN, H_MAX, H_STEP, joinedRows };
