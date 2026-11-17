import { motion } from 'framer-motion';
import { Check, Play, RotateCcw, ShieldCheck, Zap } from 'lucide-react';
import { SceneError, ToolButton } from './sceneUi';
import { AMOUNT, TOTAL } from './TxnAtomicScene.logic';

// Transactions ch1 "ACID": the classic transfer. Two steps, a crash button, rollback and commit.
// The running total shows exactly when the database is lying to itself.

const fmt = (n) => n.toLocaleString('en-US');

function Account({ name, value, moved }) {
  return (
    <div data-scene-id={`acct-${name}`} className="rounded-2xl border border-scene-line bg-scene-panel px-5 py-4 text-center">
      <p className="text-xs font-semibold uppercase tracking-wide text-scene-ink-soft">Account {name}</p>
      <motion.p key={value} initial={{ scale: 1.15 }} animate={{ scale: 1 }} className={`mt-1 text-2xl font-black ${moved ? 'text-scene-accent-ink' : 'text-scene-ink'}`}>
        ₹{fmt(value)}
      </motion.p>
    </div>
  );
}

function TxnAtomicScene({ state, derived, dispatch }) {
  const steps = [
    { n: 1, label: `UPDATE accounts SET bal = bal - ${AMOUNT} WHERE id = 'A'` },
    { n: 2, label: `UPDATE accounts SET bal = bal + ${AMOUNT} WHERE id = 'B'` },
  ];
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 items-stretch">
        <Account name="A" value={derived.a} moved={state.step >= 1} />
        <Account name="B" value={derived.b} moved={state.step >= 2} />
        <div data-scene-id="total-box" className={`rounded-2xl border-2 px-5 py-4 text-center col-span-2 sm:col-span-1 ${derived.consistent ? 'border-scene-accent/50 bg-scene-accent/5' : 'border-scene-wrong/60 bg-scene-wrong-strong/10'}`}>
          <p className="text-xs font-semibold uppercase tracking-wide text-scene-ink-soft">A + B</p>
          <p className={`mt-1 text-2xl font-black ${derived.consistent ? 'text-scene-accent-ink' : 'text-scene-wrong-ink'}`}>₹{fmt(derived.total)}</p>
          <p className="text-[11px] text-scene-ink-soft">{derived.consistent ? `consistent (₹${fmt(TOTAL)})` : `₹${fmt(TOTAL - derived.total)} missing!`}</p>
        </div>
      </div>

      <div className="rounded-2xl border border-scene-line bg-scene-panel p-4">
        <p className="text-xs font-semibold uppercase tracking-wide text-scene-ink-soft mb-2">Transfer ₹{fmt(AMOUNT)} from A to B — one transaction, two steps</p>
        <div className="space-y-1.5 font-mono text-[13px] sm:text-sm">
          {steps.map((s) => (
            <div key={s.n} className={`px-2 py-1 rounded ${state.step >= s.n ? 'bg-scene-accent/15 text-scene-ink' : 'text-scene-ink-soft/70'}`}>
              {state.step >= s.n ? '✓' : '○'} {s.label}
            </div>
          ))}
          <div className={`px-2 py-1 rounded ${state.committed ? 'bg-scene-accent/20 text-scene-accent-ink font-bold' : 'text-scene-ink-soft/70'}`}>
            {state.committed ? '✓' : '○'} COMMIT
          </div>
        </div>
      </div>

      <div className="flex flex-wrap gap-2">
        <ToolButton id="btn-step" onClick={() => dispatch({ type: 'runStep' })} disabled={state.crashed || state.committed || state.step >= 2}>
          <Play className="h-4 w-4" /> Run next step
        </ToolButton>
        <ToolButton id="btn-commit" active={state.committed} onClick={() => dispatch({ type: 'commit' })}>
          <Check className="h-4 w-4" /> COMMIT
        </ToolButton>
        <ToolButton id="btn-crash" tone="warn" onClick={() => dispatch({ type: 'crash' })}>
          <Zap className="h-4 w-4" /> Crash!
        </ToolButton>
        <ToolButton id="btn-rollback" onClick={() => dispatch({ type: 'rollback' })}>
          <RotateCcw className="h-4 w-4" /> ROLLBACK
        </ToolButton>
        <ToolButton id="btn-new" onClick={() => dispatch({ type: 'newTransfer' })}>
          New transfer
        </ToolButton>
      </div>

      {state.crashed && !state.committed && (
        <SceneError id="crash-note">CRASH mid-transaction. A paid, B never received: the database is inconsistent until this is rolled back.</SceneError>
      )}
      {state.rolledBack && state.step === 0 && (
        <p className="text-sm font-semibold text-scene-accent-ink" data-scene-id="rollback-note">
          Rolled back: as if the transfer never began. That's atomicity — all of it, or none of it.
        </p>
      )}
      {state.crashAfterCommit && (
        <p className="inline-flex items-center gap-2 text-sm font-semibold text-scene-accent-ink" data-scene-id="durable-note">
          <ShieldCheck className="h-4 w-4" /> Crash after COMMIT: the balances survive. That's durability.
        </p>
      )}
    </div>
  );
}

export default TxnAtomicScene;
