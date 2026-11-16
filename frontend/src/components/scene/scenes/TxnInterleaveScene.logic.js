// Scene logic for TxnInterleaveScene (Transactions ch2): two transactions both add 500 to x = 1000.
// Tap their operations in any legal order (each reads before it writes) and watch the final value:
// serial gives 2000, the bad interleaving loses an update, an abort turns a read dirty. No React.

export const X0 = 1000;
export const ADD = 500;
export const OPS = {
  R1: { txn: 'T1', label: 'R1: read x' },
  W1: { txn: 'T1', label: `W1: write x + ${ADD}` },
  R2: { txn: 'T2', label: 'R2: read x' },
  W2: { txn: 'T2', label: `W2: write x + ${ADD}` },
};

const init = () => ({ schedule: [], x: X0, t1read: null, t2read: null, aborted: false });

const ran = (s, op) => s.schedule.includes(op);

function reduce(state, action) {
  switch (action.type) {
    case 'runOp': {
      const op = action.op;
      if (!OPS[op] || ran(state, op) || state.aborted) return { state };
      if (op === 'W1' && !ran(state, 'R1')) return { state, reject: { line: 'T1 must read x before it can write it. Tap R1 first.', highlight: ['op-R1'] } };
      if (op === 'W2' && !ran(state, 'R2')) return { state, reject: { line: 'T2 must read x before it can write it. Tap R2 first.', highlight: ['op-R2'] } };
      const next = { ...state, schedule: [...state.schedule, op] };
      if (op === 'R1') next.t1read = state.x;
      if (op === 'R2') next.t2read = state.x;
      if (op === 'W1') next.x = state.t1read + ADD;
      if (op === 'W2') next.x = state.t2read + ADD;
      return { state: next };
    }
    case 'abortT1': {
      if (!ran(state, 'W1') || ran(state, 'W2')) {
        return { state, reject: { line: 'For the dirty read, abort T1 after it wrote but before T2 writes: T1 takes its value back.', highlight: ['op-W1'] } };
      }
      return { state: { ...state, aborted: true, x: state.t2read != null && state.t2read !== X0 ? state.x - ADD : X0 } };
    }
    case 'reset':
      return { state: init() };
    default:
      return { state };
  }
}

function derive(s) {
  const complete = Object.keys(OPS).every((op) => s.schedule.includes(op)) && !s.aborted;
  const serial = s.schedule.join(',') === 'R1,W1,R2,W2' || s.schedule.join(',') === 'R2,W2,R1,W1';
  // T2 read a value T1 wrote, and T1 then aborted: T2 is holding a value that never existed.
  const dirtyRead = s.aborted && s.t2read === X0 + ADD;
  return {
    complete,
    finalX: complete ? s.x : null,
    serialDone: complete && serial,
    lostUpdate: complete && s.x === X0 + ADD,
    bothSafe: complete && s.x === X0 + 2 * ADD,
    dirtyRead,
  };
}

function narrate(action, prev, next) {
  if (action.type === 'runOp') {
    if (action.op === 'R1') return `T1 reads ${next.t1read?.toLocaleString?.('en-US') ?? next.t1read}.`;
    if (action.op === 'R2') return `T2 reads ${next.t2read?.toLocaleString?.('en-US') ?? next.t2read}. Remember that number.`;
    if (next.complete) return null;
    return null;
  }
  if (action.type === 'reset') return 'x is back to 1,000. Build a new schedule.';
  return null;
}

// Each mission resets via on_start; the schedule built is the mission's work, not a selection.
const clearSelection = (s) => s;

export { init, clearSelection, reduce, derive, narrate };
