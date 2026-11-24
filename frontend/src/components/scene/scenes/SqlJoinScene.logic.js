import { DEPARTMENTS, EMPLOYEES, EMPTY_DEPT, NEW_HIRE, deptName, empById, plural } from './sqlData.js';
// Scene logic for SqlJoinScene: state, moves, derived values and Steve's narration. No React.
const init = () => ({ placed: {}, twist: false, mode: null, ran: false, devTried: false, wrongDrops: 0 });

const employeesOf = (s) => (s.twist ? [...EMPLOYEES, NEW_HIRE] : EMPLOYEES);
const departmentsOf = (s) => (s.twist ? [...DEPARTMENTS, EMPTY_DEPT] : DEPARTMENTS);

function reduce(state, action) {
  switch (action.type) {
    case 'drop': {
      const e = empById(action.emp);
      if (!e) return { state };
      if (e.dept_id === null) {
        return {
          state: { ...state, devTried: true, wrongDrops: state.wrongDrops + 1 },
          reject: { line: `${e.name}'s dept_id is NULL. NULL equals nothing, not even another NULL, so there's no department to match.`, highlight: [`emp-${e.id}`] },
        };
      }
      if (e.dept_id !== action.dept) {
        return {
          state: { ...state, wrongDrops: state.wrongDrops + 1 },
          reject: { line: `${e.name}'s dept_id is ${e.dept_id}, but ${deptName(action.dept)} has id ${action.dept}. Keys must match: try ${deptName(e.dept_id)}.`, highlight: [`dept-${e.dept_id}`] },
        };
      }
      return { state: { ...state, placed: { ...state.placed, [e.id]: e.dept_id } }, ok: true };
    }
    case 'addTwist':
      return { state: { ...state, twist: true, ran: false, mode: null } };
    case 'run':
      return { state: { ...state, mode: action.mode, ran: true } };
    default:
      return { state };
  }
}

function resultRows(s) {
  if (!s.ran) return [];
  const emps = employeesOf(s);
  const depts = departmentsOf(s);
  const rows = [];
  // Phase 11 (config.allowNoOn): a JOIN with no ON condition pairs every employee with every
  // department (a cross product), so each employee shows up once per department.
  if (s.mode === 'cross') {
    for (const e of emps) for (const d of depts) rows.push({ key: `${e.id}-${d.id}`, name: e.name, dept: d.name, dept_id: d.id, wrong: e.dept_id !== d.id });
    return rows;
  }
  for (const e of emps) {
    const d = depts.find((x) => x.id === e.dept_id);
    if (d) rows.push({ key: `${e.id}`, name: e.name, dept: d.name, dept_id: e.dept_id });
    else if (s.mode === 'left') rows.push({ key: `${e.id}`, name: e.name, dept: null, dept_id: null });
  }
  return rows;
}

function derive(s) {
  const placedCount = Object.keys(s.placed).length;
  const rows = resultRows(s);
  return { placedCount, resultCount: rows.length, resultRows: rows, falsePairs: rows.filter((r) => r.wrong).length };
}

function narrate(action, prev, next) {
  if (action.type === 'drop' && next.placedCount > prev.placedCount) {
    const e = empById(action.emp);
    if (next.placedCount === EMPLOYEES.length) return `All ${EMPLOYEES.length} matched: the join result has ${EMPLOYEES.length} rows, one per matching pair.`;
    return `${e.name} joins ${deptName(e.dept_id)}: ${e.dept_id} = ${e.dept_id}. That pair is one row of the result.`;
  }
  if (action.type === 'run') {
    if (action.mode === 'inner') {
      return next.twist
        ? `INNER JOIN: ${plural(next.resultCount, 'row')}. Dev has no match and Marketing has no one, so both are left out.`
        : `INNER JOIN: ${plural(next.resultCount, 'row')}, every employee paired with a department.`;
    }
    if (action.mode === 'cross') return `No ON: ${plural(next.resultCount, 'row')}. Every employee is paired with every department, so ${next.falsePairs} pairs are fake.`;
    return `LEFT JOIN: ${plural(next.resultCount, 'row')}. Dev is back, with NULL where the department would be. Marketing still isn't there.`;
  }
  if (action.type === 'addTwist') return null;
  return null;
}

// Placed pairs are the join being built; only the stale Dev rejection is a selection.
const clearSelection = (s) => (s.devTried ? { ...s, devTried: false } : s);

export { init, clearSelection, reduce, derive, narrate, employeesOf, departmentsOf, resultRows };
