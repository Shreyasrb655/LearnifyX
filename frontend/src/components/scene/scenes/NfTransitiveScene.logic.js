// Scene logic for NfTransitiveScene (Normalization ch3): student(usn, name, dept_id, dept_name, hod)
// where usn -> dept_id -> dept_name, hod. Spot the repeated department facts, draw the chain,
// watch an HOD change ripple, then split to 3NF. No React.

export const STUDENT_ROWS = [
  { id: 'T1', usn: 'S1', name: 'Riya', dept_id: 'D1', dept_name: 'ISE', hod: 'Dr. Rao' },
  { id: 'T2', usn: 'S2', name: 'Arjun', dept_id: 'D1', dept_name: 'ISE', hod: 'Dr. Rao' },
  { id: 'T3', usn: 'S3', name: 'Diya', dept_id: 'D2', dept_name: 'CSE', hod: 'Dr. Iyer' },
];
export const ISE_ROWS = ['T1', 'T2'];
export const NEW_HOD = 'Dr. Menon';
// The two arrows of the transitive chain.
export const CHAIN = [
  { id: 'arrow-usn-dept', from: 'usn', to: 'dept_id' },
  { id: 'arrow-dept-name', from: 'dept_id', to: 'dept_name, hod' },
];

// Phase 4: after the split, "Join them again" puts students and depts back together on dept_id.
export const COLUMNS = ['usn', 'name', 'dept_id', 'dept_name', 'hod'];
/** Every pair of rows that agree on the key, merged: a join of left and right ON left.key = right.key. */
export function joinOn(left, right, key) {
  return left.flatMap((l) => right.filter((r) => r[key] === l[key]).map((r) => ({ ...l, ...r })));
}
/** How the rows of after differ from the rows of before, compared on cols: lost (missing) and extra (new or repeated). */
export function compareRows(before, after, cols) {
  const keyOf = (r) => cols.map((c) => r[c]).join('|');
  const left = after.map(keyOf);
  const lost = [];
  for (const r of before) {
    const i = left.indexOf(keyOf(r));
    if (i < 0) lost.push(r); else left.splice(i, 1);
  }
  return { lost, extra: left };
}

// Phase 4, the changed example (config.case 'staff'): employees and their branch. emp_id -> branch_id ->
// city, manager. Pune's facts ride along in three rows (X1, X3, X4), not two. The rows keep the field
// names of the students table; labels gives the column names shown.
export const CASES = {
  students: {
    table: 'students', rows: STUDENT_ROWS, repeatRows: ISE_ROWS, newHod: NEW_HOD,
    labels: { usn: 'usn', name: 'name', dept_id: 'dept_id', dept_name: 'dept_name', hod: 'hod' }, parts: ['students', 'depts'],
    update: 'ISE gets a new HOD', group: 'ISE and Dr. Rao',
    dupLine: 'Diya is the only CSE student, so nothing repeats in her row yet. Which rows carry the SAME department facts?',
  },
  staff: {
    table: 'employees', repeatRows: ['X1', 'X3', 'X4'], newHod: 'Mr. Shah',
    rows: [
      { id: 'X1', usn: 'E1', name: 'Asha', dept_id: 'B1', dept_name: 'Pune', hod: 'Ms. Kale' },
      { id: 'X2', usn: 'E2', name: 'Ravi', dept_id: 'B2', dept_name: 'Goa', hod: 'Mr. Dias' },
      { id: 'X3', usn: 'E3', name: 'Neha', dept_id: 'B1', dept_name: 'Pune', hod: 'Ms. Kale' },
      { id: 'X4', usn: 'E4', name: 'Om', dept_id: 'B1', dept_name: 'Pune', hod: 'Ms. Kale' },
    ],
    labels: { usn: 'emp_id', name: 'name', dept_id: 'branch_id', dept_name: 'city', hod: 'manager' }, parts: ['employees', 'branches'],
    update: 'Pune gets a new manager', group: 'Pune and Ms. Kale',
    dupLine: 'Ravi is the only one at the Goa branch, so nothing repeats in his row. Which rows carry the SAME branch facts?',
  },
};
export const caseOf = (s) => CASES[s.case] ?? CASES.students;

const init = (config = {}) => ({ case: CASES[config.case] ? config.case : 'students', dupRows: [], arrows: [], hodUpdated: false, split: false, rejoined: false });

function reduce(state, action) {
  switch (action.type) {
    case 'tapDupRow': {
      const { repeatRows, dupLine } = caseOf(state);
      if (!repeatRows.includes(action.row)) {
        return { state, reject: { line: dupLine, highlight: repeatRows.map((r) => `nf3-row-${r}`) } };
      }
      if (state.dupRows.includes(action.row)) return { state };
      return { state: { ...state, dupRows: [...state.dupRows, action.row] }, ok: true };
    }
    case 'drawArrow': {
      const a = CHAIN.find((x) => x.id === action.arrow);
      if (!a) {
        const L = caseOf(state).labels;
        return { state, reject: { line: `That arrow points the wrong way. Follow the data: ${L.usn} fixes ${L.dept_id}, and ${L.dept_id} fixes the ${state.case === 'staff' ? 'branch' : 'department'}'s facts.`, highlight: CHAIN.map((x) => x.id) } };
      }
      if (state.arrows.includes(a.id)) return { state };
      return { state: { ...state, arrows: [...state.arrows, a.id] }, ok: true };
    }
    case 'updateHod': {
      if (state.split) return { state };
      return { state: { ...state, hodUpdated: true } };
    }
    case 'split': {
      if (state.arrows.length < CHAIN.length) {
        return { state, reject: { line: `Draw both arrows first: the split cuts the chain at ${caseOf(state).labels.dept_id}.`, highlight: CHAIN.map((x) => x.id) } };
      }
      return { state: { ...state, split: true } };
    }
    case 'rejoin': {
      if (!state.split) return { state, reject: { line: 'Split the table first: there is nothing to join back yet.', highlight: ['split-3nf'] } };
      return { state: { ...state, rejoined: true } };
    }
    default:
      return { state };
  }
}

// The table as it stands (with the new HOD once it was changed), and the two tables the split makes of it.
function startRows(s) {
  const { rows, repeatRows, newHod } = caseOf(s);
  return rows.map((r) => ({ ...r, hod: s.hodUpdated && repeatRows.includes(r.id) ? newHod : r.hod }));
}
function splitTables(s) {
  const rows = startRows(s);
  const students = rows.map(({ usn, name, dept_id }) => ({ usn, name, dept_id }));
  const depts = [...new Map(rows.map((r) => [r.dept_id, { dept_id: r.dept_id, dept_name: r.dept_name, hod: r.hod }])).values()];
  return { students, depts };
}

/**
 * The steps in the order the lesson takes them. A move that belongs to a later step than the one on the screen is held back: it would use up
 * what that step asks for (once the table is split, the HOD change can no longer be shown and the step could not be finished). It is no
 * mistake and changes nothing. A step whose goal is the split itself may go straight to it.
 */
const STAGE = { tapDupRow: 1, drawArrow: 2, updateHod: 3, split: 4, rejoin: 5 };
const ASKS = { dupCount: 1, dupAllFound: 1, chainDone: 2, hodUpdated: 3, split: 4, lossless: 5 };
function tooEarly(mission, state, action) {
  const asks = ASKS[mission.success?.path];
  if (!asks || !(STAGE[action.type] > asks)) return null;
  const staff = state.case === 'staff';
  return {
    1: { line: 'Not yet: first tap the rows that repeat the same facts.', highlight: [] },
    2: { line: 'Not yet: draw the two arrows first. They show where the table has to be cut.', highlight: CHAIN.map((x) => x.id) },
    3: { line: `Not yet: change the ${staff ? 'manager' : 'HOD'} first. Watch how one fact rewrites every ${staff ? 'Pune' : 'ISE'} row, then split the table.`, highlight: ['update-hod'] },
    4: { line: 'Not yet: split the table first. There is nothing to join back yet.', highlight: ['split-3nf'] },
  }[asks] ?? null;
}

function derive(s) {
  const { students, depts } = splitTables(s);
  const joined = s.rejoined ? joinOn(students, depts, 'dept_id') : [];
  const diff = compareRows(startRows(s), joined, COLUMNS);
  const D = caseOf(s);
  return {
    dupCount: s.dupRows.length,
    dupAllFound: s.dupRows.length === D.repeatRows.length,
    chainDone: s.arrows.length === CHAIN.length,
    hodOf: (row) => (s.hodUpdated && D.repeatRows.includes(row) ? D.newHod : D.rows.find((r) => r.id === row)?.hod),
    students, depts,
    joinedRows: joined,
    joinedCount: joined.length,
    lostCount: s.rejoined ? diff.lost.length : null,
    extraCount: s.rejoined ? diff.extra.length : null,
    // Lossless: the join gives back exactly the rows we started with, none lost and none extra.
    lossless: s.rejoined && diff.lost.length === 0 && diff.extra.length === 0,
  };
}

function narrate(action, prev, next) {
  if (action.type === 'tapDupRow' && next.dupCount === 1 && prev.dupCount === 0) {
    const D = caseOf(next);
    if (next.case !== 'students') return `${D.group}, written out in full. ${D.repeatRows.length - 1} more rows say exactly the same thing.`;
    return 'ISE and Dr. Rao, written out in full. Now find the other row saying exactly the same thing.';
  }
  if (action.type === 'drawArrow' && !next.chainDone) return 'One arrow. The chain needs its second hop.';
  if (action.type === 'split') return null;
  if (action.type === 'rejoin' && next.rejoined) {
    return `Joined on ${caseOf(next).labels.dept_id}: ${next.joinedCount} rows, the same ${caseOf(next).rows.length} we started with. None lost, none extra: the split lost nothing.`;
  }
  return null;
}

// New mission: tapped rows were that mission's answer; arrows, the HOD change and the split stay.
const clearSelection = (s) => ({ ...s, dupRows: [] });

export { init, clearSelection, reduce, derive, narrate, tooEarly };
