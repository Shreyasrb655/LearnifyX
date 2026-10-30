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
