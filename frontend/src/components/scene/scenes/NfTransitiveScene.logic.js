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

const init = () => ({ dupRows: [], arrows: [], hodUpdated: false, split: false, rejoined: false });

function reduce(state, action) {
  switch (action.type) {
    case 'tapDupRow': {
      if (!ISE_ROWS.includes(action.row)) {
        return { state, reject: { line: 'Diya is the only CSE student, so nothing repeats in her row yet. Which rows carry the SAME department facts?', highlight: ISE_ROWS.map((r) => `nf3-row-${r}`) } };
      }
      if (state.dupRows.includes(action.row)) return { state };
      return { state: { ...state, dupRows: [...state.dupRows, action.row] }, ok: true };
    }
    case 'drawArrow': {
      const a = CHAIN.find((x) => x.id === action.arrow);
      if (!a) {
        return { state, reject: { line: 'That arrow points the wrong way. Follow the data: usn fixes dept_id, and dept_id fixes the department\'s facts.', highlight: CHAIN.map((x) => x.id) } };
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
        return { state, reject: { line: 'Draw both arrows first: the split cuts the chain at dept_id.', highlight: CHAIN.map((x) => x.id) } };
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
  return STUDENT_ROWS.map((r) => ({ ...r, hod: s.hodUpdated && ISE_ROWS.includes(r.id) ? NEW_HOD : r.hod }));
}
function splitTables(s) {
  const rows = startRows(s);
  const students = rows.map(({ usn, name, dept_id }) => ({ usn, name, dept_id }));
  const depts = [...new Map(rows.map((r) => [r.dept_id, { dept_id: r.dept_id, dept_name: r.dept_name, hod: r.hod }])).values()];
  return { students, depts };
}

function derive(s) {
  const { students, depts } = splitTables(s);
  const joined = s.rejoined ? joinOn(students, depts, 'dept_id') : [];
  const diff = compareRows(startRows(s), joined, COLUMNS);
  return {
    dupCount: s.dupRows.length,
    chainDone: s.arrows.length === CHAIN.length,
    hodOf: (row) => (s.hodUpdated && ISE_ROWS.includes(row) ? NEW_HOD : STUDENT_ROWS.find((r) => r.id === row)?.hod),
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
  if (action.type === 'tapDupRow' && next.dupCount === 1 && prev.dupCount === 0) return 'ISE and Dr. Rao, written out in full. Now find the other row saying exactly the same thing.';
  if (action.type === 'drawArrow' && !next.chainDone) return 'One arrow. The chain needs its second hop.';
  if (action.type === 'split') return null;
  if (action.type === 'rejoin' && next.rejoined) {
    return `Joined on dept_id: ${next.joinedCount} rows, the same ${STUDENT_ROWS.length} we started with. None lost, none extra: the split lost nothing.`;
  }
  return null;
}

// New mission: tapped rows were that mission's answer; arrows, the HOD change and the split stay.
const clearSelection = (s) => ({ ...s, dupRows: [] });

export { init, clearSelection, reduce, derive, narrate };
