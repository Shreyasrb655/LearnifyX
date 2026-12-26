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
// Phase 4: LIMIT 1 is written last and also runs last, after ORDER BY has sorted the final rows.
const LIMIT_CLAUSE = { key: 'LIMIT', text: 'LIMIT 1' };
const runOrderOf = (s) => (s.limit ? [...RUN_ORDER, 'LIMIT'] : RUN_ORDER);
const clausesOf = (s) => (s.limit ? [...CLAUSES, LIMIT_CLAUSE] : CLAUSES);
const STAGE_MS = 1300;

const init = () => ({ playing: false, stage: -1, played: false, taps: [], sortDir: null, aliasOrder: false, aliasWhere: false, limit: null });

function reduce(state, action) {
  switch (action.type) {
    case 'play':
      return { state: { ...state, playing: true, stage: 0 } };
    case 'tick': {
      if (!state.playing) return { state };
      const stage = state.stage + 1;
      const order = runOrderOf(state);
      if (stage >= order.length) return { state: { ...state, playing: false, stage: order.length - 1, played: true } };
      return { state: { ...state, stage } };
    }
    case 'tapClause': {
      if (state.playing) return { state };
      const order = runOrderOf(state);
      if (state.taps.length >= order.length) return reduce({ ...state, taps: [] }, action);
      const want = order[state.taps.length];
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
    // With LIMIT on, the direction decides which row is kept, so the last run no longer answers for the changed query.
    case 'setSort': {
      const sortDir = state.sortDir === action.dir ? null : action.dir;
      return { state: state.limit ? { ...state, sortDir, played: false, playing: false, stage: -1 } : { ...state, sortDir } };
    }
    // A fresh start for the LIMIT step: sorted highest first, no LIMIT yet, not played.
    case 'startLimit':
      return { state: { ...init(), sortDir: 'desc' } };
    // Adding or removing LIMIT changes the query, so the last run and the tapped order no longer apply.
    case 'toggleLimit':
      return { state: { ...state, limit: state.limit ? null : 1, played: false, playing: false, stage: -1, taps: [] } };
    case 'tryAlias':
      return { state: { ...state, [action.where === 'order' ? 'aliasOrder' : 'aliasWhere']: true } };
    default:
      return { state };
  }
}

// Rows at each stage of the run, for the result panel.
function stageRows(stage, sortDir, limit = null) {
  const joined = EMPLOYEES.map((e) => ({ ...e, dept: deptName(e.dept_id) }));
  const where = joined.filter((e) => e.salary > 45000);
  const groups = DEPARTMENTS.map((d) => ({ dept: d.name, members: where.filter((e) => e.dept_id === d.id) }))
    .filter((g) => g.members.length)
    .map((g) => ({ ...g, avg: avg(g.members.map((m) => m.salary)) }));
  const having = groups.filter((g) => g.avg > 50000);
  const sorted = [...having].sort((a, b) => (sortDir === 'desc' ? b.avg - a.avg : a.avg - b.avg)); // no direction written: SQL sorts ASC
  const limited = limit ? sorted.slice(0, limit) : sorted;
  switch ((limit ? [...RUN_ORDER, 'LIMIT'] : RUN_ORDER)[stage]) {
    case 'FROM': return { kind: 'rows', note: `${joined.length} joined rows`, rows: joined.map((e) => ({ k: e.id, a: e.name, b: `${e.dept} · ${fmt(e.salary)}` })) };
    case 'WHERE': return { kind: 'rows', note: `${where.length} rows earn over 45,000 (Asha is out)`, rows: where.map((e) => ({ k: e.id, a: e.name, b: `${e.dept} · ${fmt(e.salary)}` })) };
    case 'GROUP BY': return { kind: 'groups', note: `${groups.length} groups`, rows: groups.map((g) => ({ k: g.dept, a: g.dept, b: g.members.map((m) => m.name).join(', ') })) };
    case 'HAVING': return { kind: 'groups', note: `${having.length} groups have AVG over 50,000 (Sales is out at ${fmt(groups.find((g) => g.dept === 'Sales')?.avg)})`, rows: having.map((g) => ({ k: g.dept, a: g.dept, b: `AVG ${fmt(g.avg)}` })) };
    case 'SELECT': return { kind: 'result', note: '2 columns: dept_name, avg_salary', rows: having.map((g) => ({ k: g.dept, a: g.dept, b: fmt(g.avg) })) };
    case 'ORDER BY': return { kind: 'result', note: `sorted ${sortDir === 'desc' ? 'highest' : 'lowest'} first${sortDir ? '' : ' (no direction written means ASC)'}`, rows: sorted.map((g) => ({ k: g.dept, a: g.dept, b: fmt(g.avg) })) };
    case 'LIMIT': return { kind: 'result', note: `LIMIT ${limit} keeps the first ${limit === 1 ? 'row' : `${limit} rows`} of the sorted result: the ${sortDir === 'desc' ? 'highest' : 'lowest'}${sortDir ? '' : ' (no direction written means ASC)'}`, rows: limited.map((g) => ({ k: g.dept, a: g.dept, b: fmt(g.avg) })) };
    default: return null;
  }
}

function derive(s) {
  const order = runOrderOf(s);
  return {
    tapsDone: s.taps.length === order.length,
    finalOrder: stageRows(5, s.sortDir).rows.map((r) => r.a),
    runOrder: order,
    // What the whole query returns: the sorted rows, cut by LIMIT when it is on.
    resultRows: stageRows(order.length - 1, s.sortDir, s.limit).rows.map((r) => r.a),
    limitRan: Boolean(s.limit && s.played),
  };
}

function narrate(action, prev, next) {
  switch (action.type) {
    case 'play': return 'Watch which block lights up first. It isn\'t the one written first.';
    case 'tick': {
      if (next.played && !prev.played && next.limit) return `Done: ORDER BY sorts, then LIMIT runs last and keeps the top row: ${next.resultRows.join(', ')}.`;
      if (next.played && !prev.played) return 'Done: FROM, WHERE, GROUP BY, HAVING, SELECT, then ORDER BY. SELECT runs fifth!';
      return null;
    }
    case 'tapClause': {
      if (next.taps.length === prev.taps.length) return null;
      const n = next.taps.length;
      if (n === next.runOrder.length) return next.limit ? 'All seven, in run order: LIMIT comes after ORDER BY.' : 'All six, in run order. That\'s the logical order of a query.';
      return n === 1 ? 'FROM first: the rows come before anything else.' : `${next.taps[n - 1]} is step ${n}.`;
    }
    case 'setSort':
      if (next.limit) return `${next.sortDir ? next.sortDir.toUpperCase() : 'No direction written, so ASC'}: ${next.finalOrder.join(', then ')}. LIMIT 1 will keep the first of them. Press play.`;
      if (!next.sortDir) return `No direction written: SQL then sorts ASC, lowest first: ${next.finalOrder.join(', then ')}.`;
      return next.sortDir === 'desc'
        ? `DESC: ${next.finalOrder.join(', then ')}. ORDER BY sorts the final rows, last of all.`
        : `ASC: ${next.finalOrder.join(', then ')}. Lowest average first.`;
    case 'toggleLimit':
      return next.limit ? 'LIMIT 1 is on. Press play and watch where it runs.' : 'LIMIT is off: every row comes back.';
    case 'tryAlias':
      return action.where === 'order'
        ? 'It works! ORDER BY runs after SELECT, so the name avg_salary already exists.'
        : 'Error! WHERE runs before SELECT, so avg_salary doesn\'t exist yet.';
    default: return null;
  }
}

/** Every step but the LIMIT step is about the six clauses (tap them in order, ORDER BY runs last): there LIMIT stays off. */
function tooEarly(mission, state, action) {
  if (action.type !== 'toggleLimit' || state.limit || JSON.stringify(mission.success ?? '').includes('limitRan')) return null;
  return { line: 'Leave LIMIT off for now: this step is about the six clauses you see.', highlight: [] };
}

// The tapped run order, the alias demos and LIMIT are per-mission; the played run and sort stay (a run with LIMIT was a run of
// another query, so it goes with it).
const clearSelection = (s) => ({ ...s, taps: [], aliasOrder: false, aliasWhere: false, ...(s.limit ? { limit: null, played: false, playing: false, stage: -1 } : {}) });

export { init, clearSelection, reduce, derive, narrate, tooEarly, CLAUSES, RUN_ORDER, STAGE_MS, stageRows, runOrderOf, clausesOf };
