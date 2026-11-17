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

const init = () => ({ keyTapped: [], deps: {}, feeRows: [], split: false });

function reduce(state, action) {
  switch (action.type) {
    case 'tapKeyCol': {
      if (!KEY_COLS.includes(action.col)) {
        return { state, reject: { line: `${action.col} is a fact ABOUT an enrolment, not part of its name. Which two columns together name one enrolment?`, highlight: KEY_COLS.map((c) => `enrol-head-${c}`) } };
      }
      if (state.keyTapped.includes(action.col)) return { state };
      return { state: { ...state, keyTapped: [...state.keyTapped, action.col] }, ok: true };
    }
    case 'assignDep': {
      const want = DEP_TARGETS[action.attr];
      if (!want) return { state };
      if (action.target !== want) {
        const why = {
          student_name: 'Riya is Riya whichever course she takes: her name follows usn alone.',
          fee: 'DBMS costs 4,500 for everyone: the fee follows course_id alone.',
          marks: 'A mark belongs to one student in one course: it needs the whole key.',
        }[action.attr];
        return { state, reject: { line: why, highlight: [`dep-${action.attr}-${want}`] } };
      }
      return { state: { ...state, deps: { ...state.deps, [action.attr]: action.target } }, ok: true };
    }
    case 'tapFeeRow': {
      if (!DBMS_FEE_ROWS.includes(action.row)) {
        return { state, reject: { line: 'That row is for a different course. DBMS is C1: its fee is written once per C1 row.', highlight: DBMS_FEE_ROWS.map((r) => `enrol-row-${r}`) } };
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
  };
}

function narrate(action, prev, next) {
  if (action.type === 'tapKeyCol' && !next.keyDone) return 'One half of the key. An enrolment is named by student AND course.';
  if (action.type === 'assignDep' && !next.depsDone) {
    const left = 3 - Object.keys(next.deps).length;
    return `Right. ${left} arrow${left === 1 ? '' : 's'} to go.`;
  }
  if (action.type === 'tapFeeRow' && next.feeDupCount === 1 && prev.feeDupCount === 0) return 'Once. And there\'s the same 4,500 again in another row.';
  return null;
}

// New mission: tapped key columns and fee rows were answers; the dependency arrows and split stay.
const clearSelection = (s) => ({ ...s, keyTapped: [], feeRows: [] });

export { init, clearSelection, reduce, derive, narrate };
