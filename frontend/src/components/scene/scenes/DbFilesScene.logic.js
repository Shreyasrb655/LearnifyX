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

const init = () => ({ dupTapped: [], editedRow: null, deleted: null, view: 'file', dbFixed: false });

function reduce(state, action) {
  switch (action.type) {
    case 'tapPhone': {
      if (!RIYA_ROWS.includes(action.row)) {
        return { state, reject: { line: 'That phone is stored once. Riya\'s is the one the file repeats: find all her rows.', highlight: RIYA_ROWS.map((r) => `cell-phone-${r}`) } };
      }
      if (state.dupTapped.includes(action.row)) return { state };
      return { state: { ...state, dupTapped: [...state.dupTapped, action.row] }, ok: true };
    }
    case 'editPhone': {
      if (state.view === 'db') return { state: { ...state, dbFixed: true } };
      if (!RIYA_ROWS.includes(action.row)) {
        return { state, reject: { line: 'Riya is the one with the new number. Update one of her rows.', highlight: ['edit-O2'] } };
      }
      return { state: { ...state, editedRow: action.row }, ok: true };
    }
    case 'deleteRow': {
      if (action.row !== 'O5') {
        const who = FILE_ROWS.find((r) => r.id === action.row)?.student;
        return { state, reject: { line: `${who} has other rows, so nothing is lost yet. Delete Diya's row: it's her only one.`, highlight: ['delete-O5'] } };
      }
      return { state: { ...state, deleted: 'O5' }, ok: true };
    }
    case 'switchView':
      return { state: { ...state, view: action.view ?? (state.view === 'file' ? 'db' : 'file') } };
    default:
      return { state };
  }
}

function derive(s) {
  return {
    dupCount: s.dupTapped.length,
    inconsistent: s.editedRow != null,
    lostStudent: s.deleted === 'O5',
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
