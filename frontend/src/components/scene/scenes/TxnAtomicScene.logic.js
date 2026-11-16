// Scene logic for TxnAtomicScene (Transactions ch1): a two-step bank transfer run step by step,
// with Crash, Rollback and Commit buttons. Atomicity and durability, acted out. No React.

export const START = { A: 5000, B: 2000 };
export const AMOUNT = 1500;
export const TOTAL = START.A + START.B;

const init = () => ({ step: 0, committed: false, crashed: false, rolledBack: false, crashAfterCommit: false });

function reduce(state, action) {
  switch (action.type) {
    case 'runStep': {
      if (state.crashed || state.committed || state.step >= 2) return { state };
      return { state: { ...state, step: state.step + 1 } };
    }
    case 'commit': {
      if (state.crashed) return { state, reject: { line: 'Too late to commit: the crash already happened. Roll it back instead.', highlight: ['btn-rollback'] } };
      if (state.step < 2) return { state, reject: { line: 'Both steps have to finish before COMMIT: half a transfer must never become permanent.', highlight: ['btn-step'] } };
      return { state: { ...state, committed: true } };
    }
    case 'crash': {
      if (state.committed) return { state: { ...state, crashAfterCommit: true } };
      return { state: { ...state, crashed: true } };
    }
    case 'rollback': {
      if (!state.crashed) return { state, reject: { line: 'Nothing to undo yet. Rollback is for a transaction that can\'t finish.', highlight: ['btn-crash'] } };
      return { state: { ...state, rolledBack: true, crashed: false, step: 0 } };
    }
    case 'newTransfer':
      return { state: init() };
    default:
      return { state };
  }
}

function derive(s) {
  const a = START.A - (s.step >= 1 ? AMOUNT : 0);
  const b = START.B + (s.step >= 2 ? AMOUNT : 0);
  return { a, b, total: a + b, consistent: a + b === TOTAL, halfDone: s.step === 1 && !s.crashed && !s.committed };
}

function narrate(action, prev, next) {
  if (action.type === 'runStep') {
    if (next.step === 1) return `Step 1: A pays ${AMOUNT.toLocaleString('en-US')}. Look at the total: ${AMOUNT.toLocaleString('en-US')} is in limbo.`;
    if (next.step === 2) return `Step 2: B receives it. The total is whole again, but nothing is permanent until COMMIT.`;
    return null;
  }
  if (action.type === 'crash' && next.crashAfterCommit) return null;
  if (action.type === 'crash') return null;
  if (action.type === 'newTransfer') return 'Fresh transfer, same two steps.';
  return null;
}

// Each mission runs its own transfer via on_start newTransfer; nothing lingers as a selection.
const clearSelection = (s) => s;

export { init, clearSelection, reduce, derive, narrate };
