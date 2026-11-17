// Scene logic for ErMapScene (Relational model ch3): turn an ER diagram into tables.
// Dept —(1:N has)— Student —(M:N enrols)— Course. Strong entities become tables, the 1:N puts a
// foreign key on the many side, the M:N needs a junction table. No React.

export const ENTITIES = ['Dept', 'Student', 'Course'];

const init = () => ({ tables: [], fkSide: null, junction: false, counted: false });

function reduce(state, action) {
  switch (action.type) {
    case 'makeTable': {
      if (!ENTITIES.includes(action.entity) || state.tables.includes(action.entity)) return { state };
      return { state: { ...state, tables: [...state.tables, action.entity] } };
    }
    case 'placeFk': {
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
    case 'makeJunction':
      return { state: { ...state, junction: true } };
    case 'countTables': {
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
    tableCount: s.tables.length + (s.junction ? 1 : 0),
    entitiesDone: s.tables.length === ENTITIES.length,
    fkPlaced: s.fkSide === 'Student',
  };
}

function narrate(action, prev, next) {
  if (action.type === 'makeTable' && !next.entitiesDone) {
    return `${action.entity} becomes a table, its attributes become columns. ${next.tables.length} of ${ENTITIES.length}.`;
  }
  if (action.type === 'makeJunction') return null;
  if (action.type === 'countTables' && next.counted) return null;
  return null;
}

// Mapping work carries across missions; nothing here is a stray selection.
const clearSelection = (s) => s;

export { init, clearSelection, reduce, derive, narrate };
