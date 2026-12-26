// Scene logic for NfPartialScene (Normalization ch2): enrol(usn, course_id, student_name, fee, marks)
// with the composite key {usn, course_id}. Find the key, point each non-key column at what it really
// depends on, see the repeated fee, then split to 2NF. No React.

export const ENROL_ROWS = [
  { id: 'E1', usn: 'S1', course_id: 'C1', student_name: 'Riya', fee: 4500, marks: 88 },
  { id: 'E2', usn: 'S1', course_id: 'C2', student_name: 'Riya', fee: 5000, marks: 74 },
  { id: 'E3', usn: 'S2', course_id: 'C1', student_name: 'Arjun', fee: 4500, marks: 91 },
];
export const KEY_COLS = ['usn', 'course_id'];
export const DEP_TARGETS = { student_name: 'usn', fee: 'course_id', marks: 'both' };
export const DBMS_FEE_ROWS = ['E1', 'E3'];

const WHY = {
  student_name: 'Riya is Riya whichever course she takes: her name follows usn alone.',
  fee: 'DBMS costs 4,500 for everyone: the fee follows course_id alone.',
  marks: 'A mark belongs to one student in one course: it needs the whole key.',
};

// Phase 4, the changed example (config.case 'projects'): works_on(emp_id, proj_id, emp_name, budget, hours).
// The same shape of key, other data: P1's budget is written in three rows (W1, W3, W4), not two.
// The rows keep the field names of enrol; labels gives the column names shown.
export const CASES = {
  enrol: {
    table: 'enrol', rows: ENROL_ROWS, feeRows: DBMS_FEE_ROWS, tables: ['students', 'courses', 'enrol'], why: WHY,
    labels: { usn: 'usn', course_id: 'course_id', student_name: 'student_name', fee: 'fee', marks: 'marks' },
    feeLine: 'That row is for a different course. DBMS is C1: its fee is written once per C1 row.',
  },
  projects: {
    table: 'works_on', feeRows: ['W1', 'W3', 'W4'], tables: ['employees', 'projects', 'works_on'],
    rows: [
      { id: 'W1', usn: 'E1', course_id: 'P1', student_name: 'Asha', fee: 200000, marks: 10 },
      { id: 'W2', usn: 'E1', course_id: 'P2', student_name: 'Asha', fee: 500000, marks: 6 },
      { id: 'W3', usn: 'E2', course_id: 'P1', student_name: 'Ravi', fee: 200000, marks: 12 },
      { id: 'W4', usn: 'E3', course_id: 'P1', student_name: 'Neha', fee: 200000, marks: 8 },
    ],
    labels: { usn: 'emp_id', course_id: 'proj_id', student_name: 'emp_name', fee: 'budget', marks: 'hours' },
    why: {
      student_name: 'Asha is Asha on every project: her name follows emp_id alone.',
      fee: 'P1 has one budget whoever works on it: the budget follows proj_id alone.',
      marks: 'Hours belong to one employee on one project: they need the whole key.',
    },
    feeLine: 'That row is for project P2. Find every row that writes P1\'s budget.',
  },
};
export const caseOf = (s) => CASES[s.case] ?? CASES.enrol;

/** The three 2NF tables of a case: one row per first-key value, one per second-key value, and the full rows. */
export function splitTables(s) {
  const { rows, tables } = caseOf(s);
  const once = (key, val) => [...new Map(rows.map((r) => [r[key], `${r[key]} · ${val(r)}`])).values()];
  return [
    { name: tables[0], keys: ['usn', 'student_name'], rows: once('usn', (r) => r.student_name) },
    { name: tables[1], keys: ['course_id', 'fee'], rows: once('course_id', (r) => r.fee.toLocaleString('en-US')) },
    { name: tables[2], keys: ['usn', 'course_id', 'marks'], rows: rows.map((r) => `${r.usn} ${r.course_id} · ${r.marks}`) },
  ];
}

const init = (config = {}) => ({ case: CASES[config.case] ? config.case : 'enrol', keyTapped: [], deps: {}, feeRows: [], split: false });

function reduce(state, action) {
  switch (action.type) {
    case 'tapKeyCol': {
      if (!KEY_COLS.includes(action.col)) {
        return { state, reject: { line: `${caseOf(state).labels[action.col] ?? action.col} is a fact ABOUT an enrolment, not part of its name. Which two columns together name one enrolment?`, highlight: KEY_COLS.map((c) => `enrol-head-${c}`) } };
      }
      if (state.keyTapped.includes(action.col)) return { state };
      return { state: { ...state, keyTapped: [...state.keyTapped, action.col] }, ok: true };
    }
    case 'assignDep': {
      const want = DEP_TARGETS[action.attr];
      if (!want) return { state };
      if (action.target !== want) {
        const why = caseOf(state).why[action.attr];
        return { state, reject: { line: why, highlight: [`dep-${action.attr}-${want}`] } };
      }
      return { state: { ...state, deps: { ...state.deps, [action.attr]: action.target } }, ok: true };
    }
    case 'tapFeeRow': {
      const { feeRows, feeLine } = caseOf(state);
      if (!feeRows.includes(action.row)) {
        return { state, reject: { line: feeLine, highlight: feeRows.map((r) => `enrol-row-${r}`) } };
      }
      if (state.feeRows.includes(action.row)) return { state };
      return { state: { ...state, feeRows: [...state.feeRows, action.row] }, ok: true };
    }
    case 'split': {
      if (Object.keys(state.deps).length < 3) {
        return { state, reject: { line: 'Assign all three dependencies first: the split follows the arrows.', highlight: ['dep-board'] } };
      }
      return { state: { ...state, split: true } };
    }
    default:
      return { state };
  }
}

function derive(s) {
  return {
    keyDone: s.keyTapped.length === KEY_COLS.length,
    depsDone: Object.keys(DEP_TARGETS).every((a) => s.deps[a] === DEP_TARGETS[a]),
    feeDupCount: s.feeRows.length,
    feeAllFound: s.feeRows.length === caseOf(s).feeRows.length,
  };
}

function narrate(action, prev, next) {
  if (action.type === 'tapKeyCol' && !next.keyDone) return 'One half of the key. An enrolment is named by student AND course.';
  if (action.type === 'assignDep' && !next.depsDone) {
    const left = 3 - Object.keys(next.deps).length;
    return `Right. ${left} arrow${left === 1 ? '' : 's'} to go.`;
  }
  if (action.type === 'tapFeeRow' && next.feeDupCount === 1 && prev.feeDupCount === 0) {
    if (next.case !== 'enrol') return `Once. The same ${caseOf(next).labels.fee} is written ${caseOf(next).feeRows.length - 1} more times.`;
    return 'Once. And there\'s the same 4,500 again in another row.';
  }
  return null;
}

// New mission: tapped key columns and fee rows were answers; the dependency arrows and split stay.
const clearSelection = (s) => ({ ...s, keyTapped: [], feeRows: [] });

export { init, clearSelection, reduce, derive, narrate };
