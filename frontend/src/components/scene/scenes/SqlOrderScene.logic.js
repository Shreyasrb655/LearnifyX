import { DEPARTMENTS, EMPLOYEES, avg, deptName, fmt } from './sqlData.js';
// Scene logic for SqlOrderScene: state, moves, derived values and Steve's narration. No React.
const CLAUSES = [
  { key: 'SELECT', text: 'SELECT d.dept_name, AVG(e.salary) AS avg_salary' },
  { key: 'FROM', text: 'FROM employees e JOIN departments d ON e.dept_id = d.id' },
  { key: 'WHERE', text: 'WHERE e.salary > 45000' },
  { key: 'GROUP BY', text: 'GROUP BY d.dept_name' },
  { key: 'HAVING', text: 'HAVING AVG(e.salary) > 50000' },
  { key: 'ORDER BY', text: 'ORDER BY avg_salary' },
];
const RUN_ORDER = ['FROM', 'WHERE', 'GROUP BY', 'HAVING', 'SELECT', 'ORDER BY'];
const STAGE_MS = 1300;

const init = () => ({ playing: false, stage: -1, played: false, taps: [], sortDir: null, aliasOrder: false, aliasWhere: false });

function reduce(state, action) {
  switch (action.type) {
    case 'play':
      return { state: { ...state, playing: true, stage: 0 } };
    case 'tick': {
      if (!state.playing) return { state };
      const stage = state.stage + 1;
      if (stage >= RUN_ORDER.length) return { state: { ...state, playing: false, stage: RUN_ORDER.length - 1, played: true } };
      return { state: { ...state, stage } };
    }
    case 'tapClause': {
      if (state.playing) return { state };
      if (state.taps.length >= RUN_ORDER.length) return reduce({ ...state, taps: [] }, action);
      const want = RUN_ORDER[state.taps.length];
      if (action.clause !== want) {
        const hint = state.taps.length === 0
          ? `Not ${action.clause} yet. Before anything else, the database needs rows to work on. Where do they come from?`
          : `Not yet: ${action.clause} runs later. What needs to happen right after ${state.taps[state.taps.length - 1]}?`;
        return { state, reject: { line: hint, highlight: [`clause-${want.replace(' ', '-')}`] } };
      }
      return { state: { ...state, taps: [...state.taps, action.clause] }, ok: true };
    }
    case 'resetTaps':
      return { state: { ...state, taps: [] } };
    case 'setSort':
      return { state: { ...state, sortDir: state.sortDir === action.dir ? null : action.dir } };
    case 'tryAlias':
      return { state: { ...state, [action.where === 'order' ? 'aliasOrder' : 'aliasWhere']: true } };
    default:
      return { state };
  }
}

// Rows at each stage of the run, for the result panel.
function stageRows(stage, sortDir) {
  const joined = EMPLOYEES.map((e) => ({ ...e, dept: deptName(e.dept_id) }));
  const where = joined.filter((e) => e.salary > 45000);
  const groups = DEPARTMENTS.map((d) => ({ dept: d.name, members: where.filter((e) => e.dept_id === d.id) }))
    .filter((g) => g.members.length)
    .map((g) => ({ ...g, avg: avg(g.members.map((m) => m.salary)) }));
  const having = groups.filter((g) => g.avg > 50000);
  const sorted = [...having].sort((a, b) => (sortDir === 'desc' ? b.avg - a.avg : a.avg - b.avg)); // no direction written: SQL sorts ASC
  switch (RUN_ORDER[stage]) {
    case 'FROM': return { kind: 'rows', note: `${joined.length} joined rows`, rows: joined.map((e) => ({ k: e.id, a: e.name, b: `${e.dept} · ${fmt(e.salary)}` })) };
    case 'WHERE': return { kind: 'rows', note: `${where.length} rows earn over 45,000 (Asha is out)`, rows: where.map((e) => ({ k: e.id, a: e.name, b: `${e.dept} · ${fmt(e.salary)}` })) };
    case 'GROUP BY': return { kind: 'groups', note: `${groups.length} groups`, rows: groups.map((g) => ({ k: g.dept, a: g.dept, b: g.members.map((m) => m.name).join(', ') })) };
    case 'HAVING': return { kind: 'groups', note: `${having.length} groups have AVG over 50,000 (Sales is out at ${fmt(groups.find((g) => g.dept === 'Sales')?.avg)})`, rows: having.map((g) => ({ k: g.dept, a: g.dept, b: `AVG ${fmt(g.avg)}` })) };
    case 'SELECT': return { kind: 'result', note: '2 columns: dept_name, avg_salary', rows: having.map((g) => ({ k: g.dept, a: g.dept, b: fmt(g.avg) })) };
    case 'ORDER BY': return { kind: 'result', note: `sorted ${sortDir === 'desc' ? 'highest' : 'lowest'} first${sortDir ? '' : ' (no direction written means ASC)'}`, rows: sorted.map((g) => ({ k: g.dept, a: g.dept, b: fmt(g.avg) })) };
    default: return null;
  }
}

const derive = (s) => ({ tapsDone: s.taps.length === RUN_ORDER.length, finalOrder: stageRows(5, s.sortDir).rows.map((r) => r.a) });

function narrate(action, prev, next) {
  switch (action.type) {
    case 'play': return 'Watch which block lights up first. It isn\'t the one written first.';
    case 'tick': {
      if (next.played && !prev.played) return 'Done: FROM, WHERE, GROUP BY, HAVING, SELECT, then ORDER BY. SELECT runs fifth!';
      return null;
    }
    case 'tapClause': {
      if (next.taps.length === prev.taps.length) return null;
      const n = next.taps.length;
      if (n === RUN_ORDER.length) return 'All six, in run order. That\'s the logical order of a query.';
      return n === 1 ? 'FROM first: the rows come before anything else.' : `${next.taps[n - 1]} is step ${n}.`;
    }
    case 'setSort':
      if (!next.sortDir) return `No direction written: SQL then sorts ASC, lowest first: ${next.finalOrder.join(', then ')}.`;
      return next.sortDir === 'desc'
        ? `DESC: ${next.finalOrder.join(', then ')}. ORDER BY sorts the final rows, last of all.`
        : `ASC: ${next.finalOrder.join(', then ')}. Lowest average first.`;
    case 'tryAlias':
      return action.where === 'order'
        ? 'It works! ORDER BY runs after SELECT, so the name avg_salary already exists.'
        : 'Error! WHERE runs before SELECT, so avg_salary doesn\'t exist yet.';
    default: return null;
  }
}

// The tapped run order and the alias demos are per-mission; the played run and sort stay.
const clearSelection = (s) => ({ ...s, taps: [], aliasOrder: false, aliasWhere: false });

export { init, clearSelection, reduce, derive, narrate, CLAUSES, RUN_ORDER, STAGE_MS, stageRows };
