// Scene logic for DbFilesScene (topic: Intro to DBMS): a flat orders FILE whose rows repeat the
// student's phone number. Tap the copies, update just one (inconsistency), delete a student's only
// row (deletion anomaly), then switch to the database version where the fact lives once. No React.

export const FILE_COLUMNS = ['order_id', 'student', 'phone', 'course', 'fee'];
export const FILE_ROWS = [
  { id: 'O1', student: 'Riya', phone: '98401 22110', course: 'DBMS', fee: 4500 },
  { id: 'O2', student: 'Riya', phone: '98401 22110', course: 'AI', fee: 5000 },
  { id: 'O3', student: 'Riya', phone: '98401 22110', course: 'Networks', fee: 4000 },
  { id: 'O4', student: 'Arjun', phone: '77215 90331', course: 'DBMS', fee: 4500 },
  { id: 'O5', student: 'Diya', phone: '90112 48760', course: 'OS', fee: 3500 },
];
export const RIYA_ROWS = ['O1', 'O2', 'O3'];
export const NEW_PHONE = '98555 77001';

// Phase 4, the changed example (config.case 'library'): a library's loans file. Meera and Kabir have two
// loans each; Tara has one, in the middle (L2), so deleting L2 loses Tara. Only the file is shown.
// The rows keep the orders file's field names; cols gives the column names shown.
export const CASES = {
  orders: { file: 'orders_file', cols: FILE_COLUMNS, rows: FILE_ROWS, lonely: 'O5', contact: 'phone' },
  library: {
    file: 'loans_file', cols: ['loan_id', 'member', 'email', 'book', 'days'], lonely: 'L2', contact: 'email',
    rows: [
      { id: 'L1', student: 'Meera', phone: 'meera@mail.in', course: 'Dune', fee: 14 },
      { id: 'L2', student: 'Tara', phone: 'tara@mail.in', course: 'Emma', fee: 7 },
      { id: 'L3', student: 'Kabir', phone: 'kabir@mail.in', course: 'Odyssey', fee: 14 },
      { id: 'L4', student: 'Meera', phone: 'meera@mail.in', course: 'Emma', fee: 21 },
      { id: 'L5', student: 'Kabir', phone: 'kabir@mail.in', course: 'Dune', fee: 7 },
    ],
  },
};
export const caseOf = (s) => CASES[s.case] ?? CASES.orders;

const init = (config = {}) => ({ case: CASES[config.case] ? config.case : 'orders', dupTapped: [], editedRow: null, deleted: null, view: 'file', dbFixed: false });

function reduce(state, action) {
  switch (action.type) {
    case 'tapPhone': {
      if (state.case !== 'orders') return { state };
      if (!RIYA_ROWS.includes(action.row)) {
        return { state, reject: { line: 'That phone is stored once. Riya\'s is the one the file repeats: find all her rows.', highlight: RIYA_ROWS.map((r) => `cell-phone-${r}`) } };
      }
      if (state.dupTapped.includes(action.row)) return { state };
      return { state: { ...state, dupTapped: [...state.dupTapped, action.row] }, ok: true };
    }
    case 'editPhone': {
      if (state.case !== 'orders') return { state };
      if (state.view === 'db') return { state: { ...state, dbFixed: true } };
      if (!RIYA_ROWS.includes(action.row)) {
        return { state, reject: { line: 'Riya is the one with the new number. Update one of her rows.', highlight: ['edit-O2'] } };
      }
      return { state: { ...state, editedRow: action.row }, ok: true };
    }
    case 'deleteRow': {
      const { rows, lonely } = caseOf(state);
      if (state.case !== 'orders' && (state.deleted || !rows.some((r) => r.id === action.row))) return { state };
      if (action.row !== lonely) {
        const who = rows.find((r) => r.id === action.row)?.student;
        const last = rows.find((r) => r.id === lonely).student;
        if (state.case !== 'orders') return { state, reject: { line: `${who} has another row, so nothing is lost. Whose name appears only once?`, highlight: rows.map((r) => `delete-${r.id}`) } };
        return { state, reject: { line: `${who} has other rows, so nothing is lost yet. Delete ${last}'s row: it's her only one.`, highlight: [`delete-${lonely}`] } };
      }
      return { state: { ...state, deleted: lonely }, ok: true };
    }
    case 'switchView':
      if (state.case !== 'orders') return { state };
      return { state: { ...state, view: action.view ?? (state.view === 'file' ? 'db' : 'file') } };
    default:
      return { state };
  }
}

function derive(s) {
  return {
    dupCount: s.dupTapped.length,
    inconsistent: s.editedRow != null,
    lostStudent: s.deleted != null && s.deleted === caseOf(s).lonely,
    phoneOf: (row) => (s.view === 'db' ? null : s.editedRow === row.id ? NEW_PHONE : row.phone),
  };
}

function narrate(action, prev, next) {
  if (action.type === 'tapPhone') {
    if (next.dupCount > prev.dupCount && next.dupCount < RIYA_ROWS.length) {
      return `Copy ${next.dupCount} of ${RIYA_ROWS.length}. The same number, typed again.`;
    }
    return null;
  }
  if (action.type === 'editPhone' && !next.dbFixed && next.inconsistent && !prev.inconsistent) return null; // the success line covers it
  if (action.type === 'deleteRow') return null;
  if (action.type === 'switchView') {
    return next.view === 'db'
      ? 'Same data, reorganised: students holds each student once, and orders points at them by usn.'
      : 'Back to the flat file.';
  }
  return null;
}

// New mission: drop the tapped copies and the stale-edit marker; the deletion and view stay.
const clearSelection = (s) => ({ ...s, dupTapped: [], editedRow: null });

export { init, clearSelection, reduce, derive, narrate };
