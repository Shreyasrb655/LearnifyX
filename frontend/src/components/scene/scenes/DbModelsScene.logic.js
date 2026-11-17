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

const init = () => ({ model: 'tree', dupTapped: [], relTapped: null, mnTried: false, pairsTapped: [] });

function reduce(state, action) {
  switch (action.type) {
    case 'setModel':
      return { state: { ...state, model: action.model } };
    case 'tapNode': {
      if (!DBMS_NODES.includes(action.node)) {
        return { state, reject: { line: 'That node is stored once. DBMS is the course the tree copies: it sits under two students.', highlight: DBMS_NODES } };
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
  if (action.type === 'tapNode' && next.dupCount === 1 && prev.dupCount === 0) return 'One copy. The tree has another: a course can\'t have two parents, so it gets copied.';
  if (action.type === 'tapPair' && next.dbmsPairs === 1 && prev.dbmsPairs === 0) return 'That row says "this student takes DBMS". One more pair mentions it.';
  return null;
}

// New mission: tapped nodes/tables/pairs were that mission's answer; the model tab and tried error stay.
const clearSelection = (s) => ({ ...s, dupTapped: [], relTapped: null, pairsTapped: [] });

export { init, clearSelection, reduce, derive, narrate };
