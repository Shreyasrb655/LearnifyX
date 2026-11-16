import { EMP_COLUMNS, deptName, empById } from './sqlData.js';
// Scene logic for SqlTablesScene: state, moves, derived values and Steve's narration. No React.
const init = () => ({ row: null, col: null, key: null, followed: null, tappedRows: [] });

function reduce(state, action) {
  switch (action.type) {
    case 'tapRow':
      return { state: { ...state, row: action.id, tappedRows: [...new Set([...state.tappedRows, action.id])] } };
    case 'tapCol':
      return { state: { ...state, col: action.col } };
    case 'pickKey':
      return { state: { ...state, key: action.col } };
    case 'follow':
      // Following a dept_id link also selects that row (it's a tap inside the row).
      return { state: { ...state, followed: action.id, row: action.id, tappedRows: [...new Set([...state.tappedRows, action.id])] } };
    default:
      return { state };
  }
}

const derive = (s) => ({ tappedCount: s.tappedRows.length, followedDept: s.followed ? empById(s.followed)?.dept_id : null });

function narrate(action) {
  switch (action.type) {
    case 'tapRow': {
      const e = empById(action.id);
      return `That's ${e.name}'s row: one tuple holding ${EMP_COLUMNS.length} values.`;
    }
    case 'tapCol':
      return `${action.col} is one attribute. Every row has a value for it.`;
    case 'pickKey':
      if (action.col === 'id') return 'id never repeats, so it can name each row on its own.';
      if (action.col === 'dept_id') return 'dept_id repeats: 10, 20 and 30 each show up twice.';
      if (action.col === 'salary') return 'Two people could earn the same salary, so it can\'t be the key.';
      return 'Names look unique today, but a second Asha could join tomorrow.';
    case 'follow': {
      const e = empById(action.id);
      return `${e.name}'s dept_id is ${e.dept_id}, and id ${e.dept_id} in departments is ${deptName(e.dept_id)}.`;
    }
    default:
      return null;
  }
}

// On a new mission: drop the lit row/column, the key mark and the followed link (tap counts stay).
const clearSelection = (s) => ({ ...s, row: null, col: null, key: null, followed: null });

export { init, clearSelection, reduce, derive, narrate };
