// The pure rules behind the DBMS lesson widgets. Everything is computed here in JS over fixed data:
// no real database, no SQL engine, and no React, so the results can be checked on their own.

// ---------- SQL Explorer ----------
export const EMPLOYEES = [
  { id: 1, name: 'Asha', dept_id: 10, salary: 42000 },
  { id: 2, name: 'Ravi', dept_id: 10, salary: 46000 },
  { id: 3, name: 'Meena', dept_id: 20, salary: 62000 },
  { id: 4, name: 'John', dept_id: 20, salary: 51000 },
  { id: 5, name: 'Priya', dept_id: 30, salary: 47000 },
  { id: 6, name: 'Karan', dept_id: 30, salary: 72000 },
];
export const DEPARTMENTS = { 10: 'Sales', 20: 'Engineering', 30: 'Research' };
export const SALARY_MIN = 40000;
export const SALARY_MAX = 75000;
// Together these reproduce "departments whose average salary is over 50000".
export const SQL_DEFAULTS = { threshold: SALARY_MIN, join: true, groupBy: true, having: 50000 };

function buildSql({ threshold, join, groupBy, having }) {
  const groupCol = join ? 'd.dept_name' : 'e.dept_id';
  const select = groupBy
    ? `SELECT ${groupCol}, AVG(e.salary) AS avg_salary`
    : `SELECT e.name, e.salary${join ? ', d.dept_name' : ''}`;
  return [
    select,
    'FROM employees e',
    ...(join ? ['JOIN departments d ON e.dept_id = d.id'] : []),
    `WHERE e.salary > ${threshold}`,
    ...(groupBy ? [`GROUP BY ${groupCol}`, `HAVING AVG(e.salary) > ${having}`] : []),
  ].join('\n') + ';';
}

/** Runs the query: WHERE on rows, then JOIN columns, then GROUP BY over the rows that survived, then HAVING. */
export function runSql(params) {
  const { threshold, join, groupBy, having } = params;
  const rows = EMPLOYEES.map((e) => ({ ...e, dept_name: DEPARTMENTS[e.dept_id], passes: e.salary > threshold }));
  const kept = rows.filter((r) => r.passes);
  let groups = null;
  if (groupBy) {
    const ids = [...new Set(kept.map((r) => r.dept_id))];
    groups = ids.map((id) => {
      const members = kept.filter((r) => r.dept_id === id);
      const avg = members.reduce((sum, r) => sum + r.salary, 0) / members.length;
      return { dept_id: id, label: join ? DEPARTMENTS[id] : id, avg, size: members.length, passes: avg > having };
    });
  }
  return { rows, count: kept.length, groups, sql: buildSql(params) };
}

// ---------- Assembled queries (lesson flow token assembly) ----------
// A tiny interpreter for the handful of clauses the lesson's token chips can produce, run over the
// same EMPLOYEES / DEPARTMENTS data as the SQL Explorer. Anything outside that grammar is reported
// as invalid with a short reason; it never guesses.

const CLAUSE_ORDER = ['SELECT', 'FROM', 'JOIN', 'WHERE', 'GROUP BY', 'HAVING', 'ORDER BY'];
const CLAUSE_RE = /\b(SELECT|FROM|JOIN|WHERE|GROUP BY|HAVING|ORDER BY)\b/g;
const COLUMNS = {
  'e.id': { key: 'id', label: 'id', numeric: true },
  'e.name': { key: 'name', label: 'name' },
  'e.dept_id': { key: 'dept_id', label: 'dept_id', numeric: true },
  'e.salary': { key: 'salary', label: 'salary', numeric: true },
  'd.dept_name': { key: 'dept_name', label: 'dept_name', needsJoin: true },
};
const AVG = 'AVG(e.salary)';
const norm = (s) => s.trim().replace(/\s+/g, ' ');
const invalid = (reason) => ({ status: 'invalid', reason });

function splitClauses(sql) {
  const text = norm(sql.replace(/;\s*$/, ''));
  const marks = [...text.matchAll(CLAUSE_RE)];
  if (!marks.length || marks[0].index !== 0) return null;
  return marks.map((m, i) => ({ kw: m[1], body: text.slice(m.index + m[1].length, marks[i + 1]?.index ?? text.length).trim() }));
}

/**
 * Runs a query over the fixed employees data.
 * -> { status: 'ok', columns: [{key,label,numeric?}], rows: [...] } | { status: 'invalid', reason }
 */
export function runQueryText(sql) {
  const clauses = splitClauses(String(sql ?? ''));
  if (!clauses) return invalid('A query starts with SELECT.');
  const seen = clauses.map((c) => c.kw);
  if (new Set(seen).size !== seen.length) return invalid('Each clause can appear only once here.');
  const order = seen.map((kw) => CLAUSE_ORDER.indexOf(kw));
  if (order.some((n, i) => i > 0 && n < order[i - 1])) return invalid(`The clauses are out of order: SQL is written ${CLAUSE_ORDER.join(', ')}.`);
  const c = Object.fromEntries(clauses.map((x) => [x.kw, x.body]));
  if (c.FROM !== 'employees e') return invalid('This data only has FROM employees e.');

  const join = 'JOIN' in c;
  if (join && c.JOIN !== 'departments d ON e.dept_id = d.id') return invalid('That JOIN isn\'t one this data supports.');

  let threshold = null;
  if ('WHERE' in c) {
    if (/AVG\s*\(/i.test(c.WHERE)) return invalid('WHERE runs before grouping, so it can\'t test AVG(). Group filters belong in HAVING.');
    const m = c.WHERE.match(/^e\.salary > (\d+)$/);
    if (!m) return invalid('That WHERE condition isn\'t supported here.');
    threshold = Number(m[1]);
  }

  const items = c.SELECT.split(',').map(norm);
  for (const it of items) {
    if (it !== AVG && !COLUMNS[it]) return invalid(`${it} isn't a column here.`);
    if (COLUMNS[it]?.needsJoin && !join) return invalid(`${it} comes from departments, so the query needs the JOIN.`);
  }
  const groupCol = 'GROUP BY' in c ? c['GROUP BY'] : null;
  if (groupCol !== null && !COLUMNS[groupCol]) return invalid(`Can't group by ${groupCol}.`);
  if (groupCol && COLUMNS[groupCol].needsJoin && !join) return invalid(`${groupCol} comes from departments, so the query needs the JOIN.`);
  const hasAgg = items.includes(AVG);

  let having = null;
  if ('HAVING' in c) {
    if (!groupCol) return invalid('HAVING filters groups, so it needs a GROUP BY.');
    const m = c.HAVING.match(/^AVG\(e\.salary\) > (\d+)$/);
    if (!m) return invalid('That HAVING condition isn\'t supported here.');
    having = Number(m[1]);
  }
  if (groupCol || hasAgg) {
    const loose = items.find((it) => it !== AVG && it !== groupCol);
    if (loose) return invalid(`${loose} isn't grouped, so it can't sit beside AVG() in the SELECT list.`);
  }

  let rows = EMPLOYEES
    .map((e) => ({ ...e, dept_name: DEPARTMENTS[e.dept_id] }))
    .filter((r) => threshold === null || r.salary > threshold);
  if (groupCol || hasAgg) {
    const keyOf = (r) => (groupCol ? r[COLUMNS[groupCol].key] : 'all');
    const keys = [...new Set(rows.map(keyOf))];
    rows = keys.map((k) => {
      const members = rows.filter((r) => keyOf(r) === k);
      const avg = members.reduce((s, r) => s + r.salary, 0) / members.length;
      return { ...(groupCol ? { [COLUMNS[groupCol].key]: k } : {}), avg, _key: k };
    }).filter((g) => having === null || g.avg > having);
  } else {
    rows = rows.map((r) => ({ ...r, _key: r.id }));
  }

  if ('ORDER BY' in c) {
    const m = c['ORDER BY'].match(/^(.+?)( ASC| DESC)?$/);
    const col = m[1] === AVG ? 'avg' : COLUMNS[m[1]]?.key;
    if (!col || !(col === 'avg' ? hasAgg || groupCol : !groupCol || m[1] === groupCol)) return invalid(`Can't ORDER BY ${m[1]} in this query.`);
    const dir = m[2] === ' DESC' ? -1 : 1;
    rows = [...rows].sort((a, b) => (a[col] > b[col] ? dir : a[col] < b[col] ? -dir : 0));
  }

  const columns = items.map((it) => (it === AVG ? { key: 'avg', label: AVG, numeric: true } : { key: COLUMNS[it].key, label: COLUMNS[it].label, numeric: COLUMNS[it].numeric }));
  return { status: 'ok', columns, rows };
}

// ---------- Atomicity simulator ----------
export const ATOMICITY_START = { a: 500, b: 300, stage: 0, outcome: null, log: [] };
const AMOUNT = 100;
export const STARTING_TOTAL = ATOMICITY_START.a + ATOMICITY_START.b;

/** One step of "transfer 100 from A to B". stage 0: debit A. stage 1: credit B, or crash. */
export function atomicityStep(state, { crash, atomicity }) {
  if (state.outcome) return state;
  if (state.stage === 0) {
    return { ...state, a: state.a - AMOUNT, stage: 1, log: [...state.log, `Step 1: debit A by ${AMOUNT}`] };
  }
  if (!crash) {
    return { ...state, b: state.b + AMOUNT, stage: 2, outcome: 'committed', log: [...state.log, `Step 2: credit B by ${AMOUNT}. Committed.`] };
  }
  if (atomicity) {
    return {
      ...state, a: ATOMICITY_START.a, b: ATOMICITY_START.b, stage: 2, outcome: 'rolledBack',
      log: [...state.log, 'Crash before step 2!', 'Rollback: the debit is undone.'],
    };
  }
  return { ...state, stage: 2, outcome: 'lost', log: [...state.log, 'Crash before step 2!', 'No rollback: the debit stays.'] };
}

// ---------- Normalization ----------
export const UNNORMALIZED = [
  { id: 1, student: 'Asha', dept: 'CSE', dept_head: 'Dr.Rao', course: 'DBMS' },
  { id: 2, student: 'Ravi', dept: 'CSE', dept_head: 'Dr.Rao', course: 'AI' },
  { id: 3, student: 'Meena', dept: 'ECE', dept_head: 'Dr.Nair', course: 'VLSI' },
];

/** Departments that now hold more than one dept_head: the update anomaly. */
export function inconsistentDepts(rows) {
  const heads = new Map();
  for (const r of rows) heads.set(r.dept, (heads.get(r.dept) ?? new Set()).add(r.dept_head));
  return [...heads].filter(([, set]) => set.size > 1).map(([dept]) => dept);
}

/**
 * Splits into Students(student, dept, course) and Departments(dept, dept_head). If the rows disagree,
 * the row edited last (preferRowId) decides that department's head.
 */
export function normalize(rows, preferRowId = null) {
  const departments = new Map();
  for (const r of rows) if (!departments.has(r.dept) || r.id === preferRowId) departments.set(r.dept, r.dept_head);
  return {
    students: rows.map(({ id, student, dept, course }) => ({ id, student, dept, course })),
    departments: [...departments].map(([dept, dept_head]) => ({ dept, dept_head })),
  };
}

export const joinStudents = ({ students, departments }) => students.map((s) => ({
  ...s, dept_head: departments.find((d) => d.dept === s.dept)?.dept_head,
}));

// ---------- Flat files vs DBMS ----------
export const VIEWS = ['Library', 'Exam', 'Hostel'];
export const PHONE = '99990';
export const flatStart = () => Object.fromEntries(VIEWS.map((v) => [v, PHONE]));

/** Copies that still differ from the one edited last. */
export const staleViews = (phones, edited) => (edited ? VIEWS.filter((v) => phones[v] !== phones[edited]) : []);

// ---------- Search Explorer ----------
export const SEARCH_EDGES = [['A', 'B'], ['A', 'C'], ['B', 'D'], ['B', 'E'], ['C', 'F'], ['E', 'G'], ['F', 'G']];
export const SEARCH_POSITIONS = {
  A: [240, 30], B: [140, 95], C: [340, 95], D: [60, 165], E: [200, 165], F: [340, 165], G: [270, 205],
};

const neighbours = (node) => SEARCH_EDGES.flatMap(([a, b]) => (a === node ? [b] : b === node ? [a] : [])).sort();

/** Every step of a graph search from A to G, the goal tested as a node is expanded. mode: 'bfs' | 'dfs'. */
export function searchTrace(mode, start = 'A', goal = 'G') {
  const parent = { [start]: null };
  let frontier = [start];
  const visited = [];
  const steps = [{ current: null, frontier: [...frontier], visited: [], path: [] }];
  while (frontier.length) {
    const current = mode === 'bfs' ? frontier[0] : frontier[frontier.length - 1];
    frontier = mode === 'bfs' ? frontier.slice(1) : frontier.slice(0, -1);
    visited.push(current);
    if (current === goal) {
      const path = [];
      for (let n = goal; n; n = parent[n]) path.unshift(n);
      steps.push({ current, frontier: [...frontier], visited: [...visited], path });
      break;
    }
    // DFS takes from the end of the frontier, so children go on reversed to explore in A-Z order.
    const fresh = neighbours(current).filter((n) => !(n in parent));
    for (const n of fresh) parent[n] = current;
    frontier = [...frontier, ...(mode === 'bfs' ? fresh : [...fresh].reverse())];
    steps.push({ current, frontier: [...frontier], visited: [...visited], path: [] });
  }
  return steps;
}

// ---------- Keys and referential integrity ----------
export const STUDENTS = [
  { sid: 1, name: 'Asha' },
  { sid: 2, name: 'Ravi' },
  { sid: 3, name: 'Meena' },
];
export const ENROLLMENTS = [
  { eid: 'E1', sid: 1, course: 'DBMS' },
  { eid: 'E2', sid: 1, course: 'AI' },
  { eid: 'E3', sid: 2, course: 'DBMS' },
  { eid: 'E4', sid: 3, course: 'AI' },
];

/** Enrollments whose sid no longer matches any student. */
export const orphans = (students, enrollments) => enrollments.filter((e) => !students.some((s) => s.sid === e.sid));
