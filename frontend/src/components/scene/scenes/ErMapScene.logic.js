// Scene logic for ErMapScene (Relational model ch3): turn an ER diagram into tables.
// Dept —(1:N has)— Student —(M:N enrols)— Course. Strong entities become tables, the 1:N puts a
// foreign key on the many side, the M:N needs a junction table. No React.

export const ENTITIES = ['Dept', 'Student', 'Course'];

// Phase 4, the changed example (config.case 'library'): Member —M:N borrows— Book —M:N writes— Author.
// Two M:N relationships and no 1:N: three entity tables and one junction table for each M:N, 5 in all.
export const LIBRARY = {
  entities: ['Member', 'Book', 'Author'],
  cols: { Member: ['member_id', 'name'], Book: ['isbn', 'title'], Author: ['author_id', 'name'] },
  rels: [
    { id: 'borrows', a: 'Member', b: 'Book', keys: ['member_id', 'isbn'] },
    { id: 'writes', a: 'Author', b: 'Book', keys: ['author_id', 'isbn'] },
  ],
};
const entitiesOf = (s) => (s.case === 'library' ? LIBRARY.entities : ENTITIES);

const init = (config = {}) => ({ case: config.case === 'library' ? 'library' : 'school', tables: [], fkSide: null, junction: false, junctions: [], counted: false });

function reduce(state, action) {
  switch (action.type) {
    case 'makeTable': {
      if (!entitiesOf(state).includes(action.entity) || state.tables.includes(action.entity)) return { state };
      return { state: { ...state, tables: [...state.tables, action.entity] } };
    }
    case 'placeFk': {
      if (state.case === 'library') return { state };
      if (action.table === 'Dept') {
        return { state, reject: { line: 'Dept is the one side: one row can\'t hold every student\'s usn. The many side gets the key.', highlight: ['fk-on-Student'] } };
      }
      if (action.table !== 'Student') return { state };
      return { state: { ...state, fkSide: 'Student' }, ok: true };
    }
    case 'tryMnFk': {
      return {
        state,
        reject: {
          line: action.table === 'Student'
            ? 'A student takes many courses: one course_id column can\'t hold them all.'
            : 'A course holds many students: one usn column can\'t hold them all. M:N needs its own table.',
          highlight: ['make-junction'],
        },
      };
    }
    case 'makeJunction': {
      if (state.case !== 'library') return { state: { ...state, junction: true } };
      const rel = LIBRARY.rels.find((r) => r.id === action.rel);
      if (!rel || state.junctions.includes(rel.id)) return { state };
      return { state: { ...state, junctions: [...state.junctions, rel.id] } };
    }
    case 'countTables': {
      if (state.case === 'library') {
        if (state.tables.length < LIBRARY.entities.length || state.junctions.length < LIBRARY.rels.length) {
          const missing = LIBRARY.rels.filter((r) => !state.junctions.includes(r.id)).map((r) => `make-junction-${r.id}`);
          return { state, reject: { line: 'Finish the mapping first: three entity tables and one table for each M:N relationship.', highlight: missing.length ? missing : undefined } };
        }
        return { state: { ...state, counted: true } };
      }
      if (!state.junction || state.tables.length < ENTITIES.length) {
        return { state, reject: { line: 'Finish the mapping first: three entity tables and the enrols table.', highlight: state.junction ? undefined : ['make-junction'] } };
      }
      return { state: { ...state, counted: true } };
    }
    default:
      return { state };
  }
}

function derive(s) {
  return {
    tableCount: s.tables.length + (s.junction ? 1 : 0) + s.junctions.length,
    entitiesDone: s.tables.length === entitiesOf(s).length,
    fkPlaced: s.fkSide === 'Student',
  };
}

function narrate(action, prev, next) {
  if (action.type === 'makeTable' && !next.entitiesDone) {
    return `${action.entity} becomes a table, its attributes become columns. ${next.tables.length} of ${entitiesOf(next).length}.`;
  }
  if (action.type === 'makeJunction') return null;
  if (action.type === 'countTables' && next.counted) return null;
  return null;
}

// Mapping work carries across missions; nothing here is a stray selection.
const clearSelection = (s) => s;

export { init, clearSelection, reduce, derive, narrate };
