// Scene logic for TxnLocksScene (Transactions ch3): T1 and T2 fight over records x and y with
// exclusive locks. Locks serialize, a held lock blocks, opposite grabs deadlock, and taking a new
// lock after a release breaks two-phase locking. No React.

export const RESOURCES = ['x', 'y'];
export const TXNS = ['T1', 'T2'];

const init = () => ({
  locks: { x: null, y: null },     // resource -> holding txn
  waiting: { T1: null, T2: null }, // txn -> resource it is blocked on
  released: { T1: false, T2: false }, // has entered its shrinking phase
  worked: { T1: false, T2: false }, // ran its update while holding the lock
  violation: false,                 // tried to grow after shrinking
});

function reduce(state, action) {
  const t = action.txn;
  switch (action.type) {
    case 'lock': {
      const r = action.res;
      if (!TXNS.includes(t) || !RESOURCES.includes(r)) return { state };
      if (state.locks[r] === t) return { state };
      if (state.released[t]) {
        return { state: { ...state, violation: true } };
      }
      if (state.locks[r] && state.locks[r] !== t) {
        return { state: { ...state, waiting: { ...state.waiting, [t]: r } } };
      }
      return { state: { ...state, locks: { ...state.locks, [r]: t }, waiting: { ...state.waiting, [t]: null } } };
    }
    case 'work': {
      if (state.locks.x !== t) {
        return { state, reject: { line: `${t} doesn't hold the lock on x, so it may not touch x. Lock first, then work.`, highlight: [`lock-${t}-x`] } };
      }
      return { state: { ...state, worked: { ...state.worked, [t]: true } } };
    }
    case 'unlock': {
      const r = action.res;
      if (state.locks[r] !== t) return { state };
      const locks = { ...state.locks, [r]: null };
      const waiting = { ...state.waiting };
      // Whoever was blocked on r gets it the moment it frees.
      const blocked = TXNS.find((o) => waiting[o] === r);
      if (blocked) {
        locks[r] = blocked;
        waiting[blocked] = null;
      }
      return { state: { ...state, locks, waiting, released: { ...state.released, [t]: true } } };
    }
    case 'reset':
      return { state: init() };
    default:
      return { state };
  }
}

function derive(s) {
  const holds = (t) => RESOURCES.filter((r) => s.locks[r] === t);
  // Deadlock: each is waiting on a resource the other holds.
  const deadlock = TXNS.every((t) => {
    const w = s.waiting[t];
    return w && s.locks[w] && s.locks[w] !== t;
  });
  return {
    t1Holds: holds('T1'),
    t2Holds: holds('T2'),
    t1Done: s.worked.T1 && s.released.T1,
    t2Blocked: s.waiting.T2 != null,
    deadlock,
    violation: s.violation,
  };
}

function narrate(action, prev, next) {
  if (action.type === 'lock') {
    if (next.violation && !prev.violation) return null;
    if (next.deadlock && !prev.deadlock) return null;
    if (next.waiting[action.txn] === action.res) {
      return next.t2Blocked && !prev.t2Blocked && action.txn === 'T2' ? null : `${action.txn} has to wait: ${action.res} is locked by someone else.`;
    }
    if (next.locks[action.res] === action.txn && prev.locks[action.res] !== action.txn) {
      return `${action.txn} holds the lock on ${action.res}. Nobody else can touch ${action.res} now.`;
    }
    return null;
  }
  if (action.type === 'unlock') return `${action.txn} releases ${action.res}: its shrinking phase has begun.`;
  if (action.type === 'reset') return 'Locks cleared. Both transactions start over.';
  return null;
}

// Each mission resets via on_start; the lock table is the mission's work, not a selection.
const clearSelection = (s) => s;

export { init, clearSelection, reduce, derive, narrate };
