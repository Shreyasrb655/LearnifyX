import { DEPARTMENTS, EMPLOYEES, avg, fmt, listNames, plural } from './sqlData.js';
// Scene logic for SqlAggregateScene: state, moves, derived values and Steve's narration. No React.
const H_MIN = 40000;
const H_MAX = 65000;
const H_STEP = 500;

const init = () => ({ grouped: false, agg: null, having: null, whereAvgTried: false });

function reduce(state, action) {
  switch (action.type) {
    case 'group':
      return { state: { ...state, grouped: !state.grouped, having: state.grouped ? null : state.having } };
    case 'setAgg':
      return { state: { ...state, agg: state.agg === action.agg ? null : action.agg, having: state.agg === action.agg ? null : state.having } };
    case 'setHaving':
      if (!state.grouped || state.agg !== 'avg') {
        return { state, reject: { line: 'HAVING compares a value per group, so it needs GROUP BY and AVG turned on first.', highlight: [state.grouped ? 'agg-avg' : 'group-btn'] } };
      }
      return { state: { ...state, having: Math.min(H_MAX, Math.max(H_MIN, action.value)) } };
    case 'tryWhereAvg':
      return { state: { ...state, whereAvgTried: true } };
    default:
      return { state };
  }
}

function groupsOf(s) {
  return DEPARTMENTS.map((d) => {
    const members = EMPLOYEES.filter((e) => e.dept_id === d.id);
    const a = avg(members.map((e) => e.salary));
    return { id: d.id, name: d.name, members, avg: a, count: members.length, passes: s.having == null || a > s.having };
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
  };
}

function narrate(action, prev, next) {
  if (action.type === 'group') {
    return next.grouped
      ? `Six rows, three bins: ${next.groups.map((g) => `${g.name} ${g.count}`).join(', ')}. One output row per bin now.`
      : 'Back to six loose rows.';
  }
  if (action.type === 'setAgg' && next.agg === 'avg') {
    if (!next.grouped) return `Without GROUP BY, AVG squashes everyone into one number: ${fmt(next.overallAvg)}.`;
    return `Averages: ${next.groups.map((g) => `${g.name} ${fmt(g.avg)}`).join(', ')}.`;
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

export { init, clearSelection, reduce, derive, narrate, H_MIN, H_MAX, H_STEP };
