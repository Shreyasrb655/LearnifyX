// Scene logic for ErBuildScene (Relational model ch2): read a small ER diagram. Tap shapes to name
// them, set the Enrols cardinality to M:N, mark the weak entity, add a second relationship. No React.

export const SHAPES = {
  'shape-student': { kind: 'entity', label: 'Student' },
  'shape-course': { kind: 'entity', label: 'Course' },
  'shape-enrols': { kind: 'relationship', label: 'Enrols' },
  'shape-name': { kind: 'attribute', label: 'name' },
  'shape-credits': { kind: 'attribute', label: 'credits' },
};

// Phase 4, the changed example (config.case 'hospital'): Department employs Doctor, a 1:N relationship.
// The shapes keep their ids; names gives the words drawn in them.
export const CASES = {
  enrols: { names: { left: 'Student', right: 'Course', rel: 'Enrols', leftAttr: 'name', rightAttr: 'credits' } },
  hospital: { names: { left: 'Department', right: 'Doctor', rel: 'Employs', leftAttr: 'dname', rightAttr: 'specialty' } },
};
export const caseOf = (s) => CASES[s.case] ?? CASES.enrols;

const init = (config = {}) => ({ case: CASES[config.case] ? config.case : 'enrols', tapped: null, cardLeft: null, cardRight: null, weakShown: false, weakMarked: false, likesAdded: false });

function reduce(state, action) {
  switch (action.type) {
    case 'tapShape':
      if (!SHAPES[action.shape]) return { state };
      return { state: { ...state, tapped: action.shape } };
    case 'setCard': {
      const key = action.side === 'left' ? 'cardLeft' : 'cardRight';
      return { state: { ...state, [key]: action.value } };
    }
    case 'showWeak':
      return { state: { ...state, weakShown: true } };
    case 'markWeak': {
      if (action.shape !== 'shape-installment') {
        return { state, reject: { line: 'Loan stands on its own: its loan_no identifies it. Installment is the one that can\'t exist alone.', highlight: ['shape-installment'] } };
      }
      return { state: { ...state, weakMarked: true }, ok: true };
    }
    case 'addLikes':
      return { state: { ...state, likesAdded: true } };
    default:
      return { state };
  }
}

function derive(s) {
  return {
    tappedKind: s.tapped ? SHAPES[s.tapped].kind : null,
    mn: s.cardLeft === 'M' && s.cardRight === 'N',
    oneToMany: s.cardLeft === '1' && s.cardRight === 'N',
  };
}

function narrate(action, prev, next) {
  if (action.type === 'tapShape') {
    const sh = SHAPES[action.shape];
    const names = caseOf(next).names;
    const label = { 'shape-student': names.left, 'shape-course': names.right, 'shape-enrols': names.rel, 'shape-name': names.leftAttr, 'shape-credits': names.rightAttr }[action.shape];
    if (sh.kind === 'entity') return `${label} is an entity: a rectangle, a real thing records are kept about.`;
    if (sh.kind === 'attribute') return `${label} is an attribute: an oval describing the shape it hangs off.`;
    return null;
  }
  if (action.type === 'setCard' && !next.mn) {
    return action.value === '1'
      ? 'A 1 on that end means each one on the other side connects to at most one here.'
      : null;
  }
  return null;
}

// New mission: the tapped shape was that mission's answer; cardinality and added shapes stay.
const clearSelection = (s) => ({ ...s, tapped: null });

export { init, clearSelection, reduce, derive, narrate };
