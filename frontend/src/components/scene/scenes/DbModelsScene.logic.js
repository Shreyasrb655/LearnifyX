// Scene logic for DbModelsScene (Intro ch3): the same enrolment data as a hierarchical tree and as
// relational tables. Find the duplicated course in the tree, find the table that stores the pairs,
// try to give a tree node two parents, and tap the pairs that mention DBMS. No React.

export const TREE = [
  { student: 'Riya', courses: ['DBMS', 'AI'] },
  { student: 'Arjun', courses: ['DBMS'] },
  { student: 'Diya', courses: ['OS'] },
];
export const ENROLS = [
  { id: 'N1', usn: 'S1', course_id: 'C1' },
  { id: 'N2', usn: 'S1', course_id: 'C2' },
  { id: 'N3', usn: 'S2', course_id: 'C1' },
  { id: 'N4', usn: 'S3', course_id: 'C3' },
];
export const COURSES = [
  { id: 'C1', name: 'DBMS' },
  { id: 'C2', name: 'AI' },
  { id: 'C3', name: 'OS' },
];
export const DBMS_ENROLS = ['N1', 'N3'];
// The two copies of DBMS in the tree: one under Riya, one under Arjun.
export const DBMS_NODES = ['tree-Riya-DBMS', 'tree-Arjun-DBMS'];

// Phase 4, the changed example (config.case 'library'): members and the books they borrowed, as a tree only.
// Dune is borrowed by all three members, so the tree stores it three times.
export const CASES = {
  school: { tree: TREE, dupNodes: DBMS_NODES, item: 'DBMS', parent: 'student' },
  library: {
    tree: [
      { student: 'Meera', courses: ['Dune', 'Emma'] },
      { student: 'Kabir', courses: ['Dune'] },
      { student: 'Tara', courses: ['Odyssey', 'Dune'] },
    ],
    dupNodes: ['tree-Meera-Dune', 'tree-Kabir-Dune', 'tree-Tara-Dune'], item: 'Dune', parent: 'member',
  },
};
export const caseOf = (s) => CASES[s.case] ?? CASES.school;

const init = (config = {}) => ({ case: CASES[config.case] ? config.case : 'school', model: 'tree', dupTapped: [], relTapped: null, mnTried: false, pairsTapped: [] });

function reduce(state, action) {
  switch (action.type) {
    case 'setModel':
      if (state.case !== 'school') return { state };
      return { state: { ...state, model: action.model } };
    case 'tapNode': {
      const { dupNodes, item, parent } = caseOf(state);
      if (!dupNodes.includes(action.node)) {
        const line = state.case === 'school'
          ? 'That node is stored once. DBMS is the course the tree copies: it sits under two students.'
          : `That node is stored once. ${item} is the book the tree copies: it sits under every ${parent} who borrowed it.`;
        return { state, reject: { line, highlight: dupNodes } };
      }
      if (state.dupTapped.includes(action.node)) return { state };
      return { state: { ...state, dupTapped: [...state.dupTapped, action.node] }, ok: true };
    }
    case 'tapTable': {
      if (state.model !== 'tables') return { state };
      if (action.name !== 'enrols') {
        return { state, reject: { line: `${action.name} stores ${action.name === 'students' ? 'students' : 'courses'}, each once. The links live somewhere else.`, highlight: ['table-enrols'] } };
      }
      return { state: { ...state, relTapped: 'enrols' }, ok: true };
    }
    case 'tryMN': {
      if (state.case !== 'school') return { state };
      if (state.model !== 'tree') {
        return { state, reject: { line: 'Switch back to the tree first: the second parent is a tree problem.', highlight: ['model-tree'] } };
      }
      return { state: { ...state, mnTried: true } };
    }
    case 'tapPair': {
      if (!DBMS_ENROLS.includes(action.id)) {
        return { state, reject: { line: 'That pair points at a different course. DBMS is C1: find the rows with course_id C1.', highlight: DBMS_ENROLS.map((i) => `enrol-${i}`) } };
      }
      if (state.pairsTapped.includes(action.id)) return { state };
      return { state: { ...state, pairsTapped: [...state.pairsTapped, action.id] }, ok: true };
    }
    default:
      return { state };
  }
}

function derive(s) {
  return {
    dupCount: s.dupTapped.length,
    dupAllFound: s.dupTapped.length === caseOf(s).dupNodes.length,
    onTables: s.model === 'tables',
    foundEnrols: s.relTapped === 'enrols',
    dbmsPairs: s.pairsTapped.length,
  };
}

function narrate(action, prev, next) {
  if (action.type === 'setModel') {
    return action.model === 'tables'
      ? 'Same data as three tables. Nothing is written twice: the links are rows of keys.'
      : 'The tree again: every student owns a copy of their courses.';
  }
  if (action.type === 'tapNode' && next.dupCount === 1 && prev.dupCount === 0) {
    if (next.case !== 'school') return `One copy of ${caseOf(next).item}. A record can't have two parents, so each ${caseOf(next).parent} who borrowed it gets a copy.`;
    return 'One copy. The tree has another: a course can\'t have two parents, so it gets copied.';
  }
  if (action.type === 'tapPair' && next.dbmsPairs === 1 && prev.dbmsPairs === 0) return 'That row says "this student takes DBMS". One more pair mentions it.';
  return null;
}

// New mission: tapped nodes/tables/pairs were that mission's answer; the model tab and tried error stay.
const clearSelection = (s) => ({ ...s, dupTapped: [], relTapped: null, pairsTapped: [] });

export { init, clearSelection, reduce, derive, narrate };
