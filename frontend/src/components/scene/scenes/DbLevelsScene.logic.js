// Scene logic for DbLevelsScene (Intro ch2): the ANSI-SPARC three-schema architecture. Drag three
// cards to their levels, add an index at the internal level and tap the one level that changed
// (physical data independence), then keep a view running through a conceptual change. No React.

export const LEVELS = [
  { id: 'external', name: 'External', sub: 'what each user sees' },
  { id: 'conceptual', name: 'Conceptual', sub: 'the whole database, logically' },
  { id: 'internal', name: 'Internal', sub: 'how it is stored' },
];
export const CARDS = [
  { id: 'card-view', label: 'Toppers view: name and GPA only', level: 'external' },
  { id: 'card-schema', label: 'Student(usn, name, phone, dept)', level: 'conceptual' },
  { id: 'card-index', label: 'B+ tree index on usn', level: 'internal' },
];
const LEVEL_NAME = Object.fromEntries(LEVELS.map((l) => [l.id, l.name]));
const HINT = {
  'card-view': 'That card shows only what one group of users needs: it describes a view.',
  'card-schema': 'That card lists every attribute of Student for the whole database: that\'s the logical picture.',
  'card-index': 'A B+ tree is a storage structure. Users never see it.',
  'card-doctor-view': 'Doctors see only the patients\' names and wards: that is one group\'s view.',
  'card-billing-view': 'The billing desk sees only bills: another group\'s view.',
  'card-patient': 'Patient with all its attributes is the logical picture of the whole database.',
  'card-hash': 'A hash index is a storage structure. Doctors and billing never see it.',
  'card-sorted': 'How the records lie on disk is storage. No user query mentions it.',
};

// Phase 4, the changed example (config.case 'hospital'): five cards, two of them views and two of them
// storage, so the levels do not hold one card each.
export const HOSPITAL_CARDS = [
  { id: 'card-doctor-view', label: 'Doctors\' view: patient name and ward', level: 'external' },
  { id: 'card-billing-view', label: 'Billing view: bills only', level: 'external' },
  { id: 'card-patient', label: 'Patient(pid, name, ward, blood_group)', level: 'conceptual' },
  { id: 'card-hash', label: 'Hash index on pid', level: 'internal' },
  { id: 'card-sorted', label: 'Records sorted by ward on disk', level: 'internal' },
];
export const cardsOf = (s) => (s.case === 'hospital' ? HOSPITAL_CARDS : CARDS);

const init = (config = {}) => ({ case: config.case === 'hospital' ? 'hospital' : 'school', placed: {}, indexAdded: false, checked: [], attrAdded: false, viewKept: false });

function reduce(state, action) {
  switch (action.type) {
    case 'place': {
      const card = cardsOf(state).find((c) => c.id === action.card);
      if (!card) return { state };
      if (card.level !== action.level) {
        const hint = HINT[card.id];
        return { state, reject: { line: `${hint} Which level is that?`, highlight: [`level-${card.level}`] } };
      }
      return { state: { ...state, placed: { ...state.placed, [card.id]: action.level } }, ok: true };
    }
    case 'addIndex':
      return { state: { ...state, indexAdded: true, checked: [] } };
    case 'tapLevel': {
      if (!state.indexAdded && !state.attrAdded) return { state };
      if (state.checked.includes(action.level)) return { state };
      if (state.indexAdded && !state.attrAdded && action.level !== 'internal') {
        return {
          state,
          reject: { line: `${LEVEL_NAME[action.level]} didn't change: the index only reorganises storage. That's physical data independence.`, highlight: ['level-internal'] },
        };
      }
      return { state: { ...state, checked: [...state.checked, action.level] }, ok: state.indexAdded && !state.attrAdded };
    }
    case 'addAttr':
      return { state: { ...state, attrAdded: true } };
    case 'keepView': {
      if (!state.attrAdded) return { state, reject: { line: 'Nothing changed yet. Add the email attribute first.', highlight: ['add-attr'] } };
      return { state: { ...state, viewKept: true } };
    }
    default:
      return { state };
  }
}

function derive(s) {
  const cards = cardsOf(s);
  return {
    cards,
    placedCount: Object.keys(s.placed).length,
    allPlaced: Object.keys(s.placed).length === cards.length,
    perLevel: Object.fromEntries(LEVELS.map((l) => [l.id, cards.filter((c) => s.placed[c.id] === l.id).length])),
    checkedInternalOnly: s.checked.length === 1 && s.checked[0] === 'internal',
  };
}

function narrate(action, prev, next) {
  if (action.type === 'place' && next.placedCount > prev.placedCount && !next.allPlaced) {
    const card = next.cards.find((c) => c.id === action.card);
    return `${LEVEL_NAME[card.level]} it is. ${next.placedCount} of ${next.cards.length} placed.`;
  }
  if (action.type === 'addIndex') return 'Index added at the internal level. Now, which of the three levels actually changed?';
  if (action.type === 'addAttr') return 'email joined the conceptual schema. The toppers view never asked for it.';
  return null;
}

// New mission: the checked levels are that mission's answer; placements and toggles stay.
const clearSelection = (s) => ({ ...s, checked: [] });

export { init, clearSelection, reduce, derive, narrate };
