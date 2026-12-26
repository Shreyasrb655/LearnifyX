// Scene logic for NfAtomicScene (Normalization ch1): a table whose phones cell holds LISTS.
// Flag the non-atomic cells, split to 1NF, rebuild the key, grow by rows not cells. No React.

export const RAW_ROWS = [
  { id: 'A1', student: 'Riya', phones: ['98401 22110', '99022 51000'], course: 'DBMS' },
  { id: 'A2', student: 'Arjun', phones: ['77215 90331'], course: 'DBMS' },
  { id: 'A3', student: 'Diya', phones: ['90112 48760', '80990 11235'], course: 'OS' },
];
export const NON_ATOMIC = ['A1', 'A3'];
export const EXTRA_PHONE = '97301 88442';
export const KEY_CHOICES = ['order_id', 'student', 'phone', 'course'];

// Phase 4, the changed example (config.case 'clubs'): students and the clubs they belong to. Kabir is in
// three clubs and Tara in two, so the split makes 3 + 1 + 2 = 6 rows.
export const CASES = {
  orders: { table: 'orders', cols: ['order_id', 'student', 'phones', 'course'], item: 'phone', rows: RAW_ROWS, nonAtomic: NON_ATOMIC },
  clubs: {
    table: 'members', cols: ['member_id', 'student', 'clubs', 'year'], item: 'club', nonAtomic: ['K1', 'K3'],
    rows: [
      { id: 'K1', student: 'Kabir', phones: ['Chess', 'Drama', 'Music'], course: '2nd' },
      { id: 'K2', student: 'Meera', phones: ['Chess'], course: '3rd' },
      { id: 'K3', student: 'Tara', phones: ['Music', 'Coding'], course: '2nd' },
    ],
  },
};
export const caseOf = (s) => CASES[s.case] ?? CASES.orders;

const init = (config = {}) => ({ case: CASES[config.case] ? config.case : 'orders', flagged: [], split: false, splitFlags: 0, keySet: [], phoneAdded: false });

function reduce(state, action) {
  switch (action.type) {
    case 'flagCell': {
      const { nonAtomic } = caseOf(state);
      if (!nonAtomic.includes(action.row)) {
        return { state, reject: { line: 'That cell holds exactly one value: it\'s already atomic. Find a cell holding a list.', highlight: nonAtomic.map((r) => `cell-phones-${r}`) } };
      }
      if (state.flagged.includes(action.row)) return { state };
      return { state: { ...state, flagged: [...state.flagged, action.row] }, ok: true };
    }
    case 'split': {
      // In the changed example the lists are found first; the original chapter splits whenever asked.
      const { nonAtomic } = caseOf(state);
      if (state.case !== 'orders' && !state.split && state.flagged.length < nonAtomic.length) {
        return { state, reject: { line: 'Flag every cell that holds a list first, then split.', highlight: nonAtomic.filter((r) => !state.flagged.includes(r)).map((r) => `cell-phones-${r}`) } };
      }
      return { state: { ...state, split: true, splitFlags: state.split ? state.splitFlags : state.flagged.length, flagged: [] } };
    }
    case 'toggleKeyCol': {
      if (!state.split) return { state, reject: { line: 'Split the lists into rows first, then worry about the key.', highlight: ['split-btn'] } };
      const has = state.keySet.includes(action.col);
      return { state: { ...state, keySet: has ? state.keySet.filter((c) => c !== action.col) : [...state.keySet, action.col] } };
    }
    case 'addPhone': {
      if (state.case !== 'orders') return { state };
      if (!state.split) return { state, reject: { line: 'Split first, then add the phone.', highlight: ['split-btn'] } };
      return { state: { ...state, phoneAdded: true } };
    }
    default:
      return { state };
  }
}

/** The 1NF rows: one phone per row (plus Riya's new phone once added). */
export function atomicRows(s) {
  const rows = caseOf(s).rows.flatMap((r) => r.phones.map((p, i) => ({ key: `${r.id}-${i}`, id: r.id, student: r.student, phone: p, course: r.course })));
  if (s.phoneAdded) rows.splice(2, 0, { key: 'A1-new', id: 'A1', student: 'Riya', phone: EXTRA_PHONE, course: 'DBMS' });
  return rows;
}

function derive(s) {
  const rows = s.split ? atomicRows(s) : [];
  // order_id alone repeats after the split; {order_id, phone} is unique.
  const keyOk = s.keySet.length === 2 && s.keySet.includes('order_id') && s.keySet.includes('phone');
  // Phase 4: every list was flagged before the split.
  return { flaggedCount: s.flagged.length, rowCount: rows.length, keyOk, listsFound: s.split && s.splitFlags === caseOf(s).nonAtomic.length };
}

function narrate(action, prev, next) {
  if (action.type === 'flagCell' && next.flaggedCount === 1 && prev.flaggedCount === 0) {
    return 'That cell holds two values at once. SQL can\'t ask "WHERE phone = ?" against a list.';
  }
  if (action.type === 'split') {
    if (next.case !== 'orders') return `${next.rowCount} rows now, one ${caseOf(next).item} each. Every cell is atomic: that's 1NF.`;
    return `Five rows now, one phone each. Same facts, but every cell is atomic: that's 1NF.`;
  }
  if (action.type === 'toggleKeyCol' && next.keySet.length && !next.keyOk) {
    if (next.keySet.length === 1 && next.keySet[0] === 'order_id') return 'order_id repeats now: A1 appears once per phone. It needs a partner.';
    return null;
  }
  if (action.type === 'addPhone') return null;
  return null;
}

// New mission: flagged cells were that mission's answer; the split and the key stay.
const clearSelection = (s) => ({ ...s, flagged: [] });

export { init, clearSelection, reduce, derive, narrate };
