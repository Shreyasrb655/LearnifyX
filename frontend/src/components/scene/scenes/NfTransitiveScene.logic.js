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

const init = () => ({ dupRows: [], arrows: [], hodUpdated: false, split: false });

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
    default:
      return { state };
  }
}

/**
 * The steps in the order the lesson takes them. A move that belongs to a later step than the one on the screen is held back: it would use up
 * what that step asks for (once the table is split, the HOD change can no longer be shown and the step could not be finished). It is no
 * mistake and changes nothing. A step whose goal is the split itself may go straight to it.
 */
const STAGE = { tapDupRow: 1, drawArrow: 2, updateHod: 3, split: 4 };
const ASKS = { dupCount: 1, dupAllFound: 1, chainDone: 2, hodUpdated: 3, split: 4 };
function tooEarly(mission, _state, action) {
  const asks = ASKS[mission.success?.path];
  if (!asks || !(STAGE[action.type] > asks)) return null;
  return {
    1: { line: 'Not yet: first tap the rows that repeat the same facts.', highlight: [] },
    2: { line: 'Not yet: draw the two arrows first. They show where the table has to be cut.', highlight: CHAIN.map((x) => x.id) },
    3: { line: 'Not yet: change the HOD first. Watch how one fact rewrites every ISE row, then split the table.', highlight: ['update-hod'] },
  }[asks] ?? null;
}

function derive(s) {
  return {
    dupCount: s.dupRows.length,
    chainDone: s.arrows.length === CHAIN.length,
    hodOf: (row) => (s.hodUpdated && ISE_ROWS.includes(row) ? NEW_HOD : STUDENT_ROWS.find((r) => r.id === row)?.hod),
  };
}

function narrate(action, prev, next) {
  if (action.type === 'tapDupRow' && next.dupCount === 1 && prev.dupCount === 0) return 'ISE and Dr. Rao, written out in full. Now find the other row saying exactly the same thing.';
  if (action.type === 'drawArrow' && !next.chainDone) return 'One arrow. The chain needs its second hop.';
  if (action.type === 'split') return null;
  return null;
}

// New mission: tapped rows were that mission's answer; arrows, the HOD change and the split stay.
const clearSelection = (s) => ({ ...s, dupRows: [] });

export { init, clearSelection, reduce, derive, narrate, tooEarly };
