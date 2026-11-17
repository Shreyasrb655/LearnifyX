import { motion } from 'framer-motion';
import { Ban, RotateCcw } from 'lucide-react';
import { SceneError, ToolButton } from './sceneUi';
import { ADD, OPS, X0 } from './TxnInterleaveScene.logic';
import { sc } from './sceneColors';

// Transactions ch2 "Interleaving": T1 and T2 both add 500 to x. Tap the four operations in any
// legal order; the schedule strip fills in and x tells the truth at the end.

function TxnInterleaveScene({ state, derived, dispatch }) {
  const fmt = (n) => n.toLocaleString('en-US');
  const txnBox = (txn, color) => (
    <div className={`rounded-2xl border border-scene-line bg-scene-panel p-3 ${state.aborted && txn === 'T1' ? 'opacity-50' : ''}`}>
      <p className="text-xs font-semibold uppercase tracking-wide mb-2" style={{ color }}>{txn}: x = x + {ADD}</p>
      <div className="flex flex-wrap gap-2">
        {Object.entries(OPS).filter(([, o]) => o.txn === txn).map(([op, o]) => (
          <ToolButton key={op} id={`op-${op}`} active={state.schedule.includes(op)} disabled={state.schedule.includes(op) || state.aborted}
            onClick={() => dispatch({ type: 'runOp', op })}>
            {o.label}
          </ToolButton>
        ))}
        {txn === 'T1' && (
          <ToolButton id="abort-t1" tone="warn" onClick={() => dispatch({ type: 'abortT1' })} disabled={state.aborted}>
            <Ban className="h-4 w-4" /> Abort T1
          </ToolButton>
        )}
      </div>
      <p className="mt-2 text-xs text-scene-ink-soft font-mono">
        {txn === 'T1' ? (state.t1read != null ? `T1 read: ${fmt(state.t1read)}` : 'has not read yet') : (state.t2read != null ? `T2 read: ${fmt(state.t2read)}` : 'has not read yet')}
      </p>
    </div>
  );

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-4">
        <div data-scene-id="x-box" className="rounded-2xl border-2 border-scene-line bg-scene-panel px-6 py-3 text-center">
          <p className="text-xs font-semibold uppercase tracking-wide text-scene-ink-soft">x</p>
          <motion.p key={state.x} initial={{ scale: 1.2 }} animate={{ scale: 1 }} className="text-3xl font-black text-scene-ink">{fmt(state.x)}</motion.p>
        </div>
        <div className="flex-1">
          <p className="text-xs font-semibold uppercase tracking-wide text-scene-ink-soft mb-1.5">The schedule so far</p>
          <div className="flex flex-wrap items-center gap-1.5 min-h-9" data-scene-id="schedule-strip">
            {state.schedule.map((op, i) => (
              <motion.span key={`${op}-${i}`} initial={{ opacity: 0, scale: 0.7 }} animate={{ opacity: 1, scale: 1 }}
                className={`px-2.5 py-1 rounded-lg font-mono text-sm font-bold ${OPS[op].txn === 'T1' ? 'bg-scene-active/20 text-scene-active-ink' : 'bg-scene-special/20 text-scene-special-ink'}`}>
                {op}
              </motion.span>
            ))}
            {state.aborted && <span className="px-2.5 py-1 rounded-lg font-mono text-sm font-bold bg-scene-wrong-strong/20 text-scene-wrong-ink">ABORT T1</span>}
            {state.schedule.length === 0 && <span className="text-sm text-scene-ink-soft/70">tap operations below</span>}
          </div>
        </div>
        <ToolButton id="reset-schedule" onClick={() => dispatch({ type: 'reset' })}><RotateCcw className="h-4 w-4" /> Reset</ToolButton>
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        {txnBox('T1', sc('series-1'))}
        {txnBox('T2', sc('series-2'))}
      </div>

      {derived.complete && (
        <div data-scene-id="final-note" className={`rounded-2xl border-2 px-4 py-3 text-sm font-semibold ${derived.bothSafe ? 'border-scene-accent/50 bg-scene-accent/10 text-scene-accent-ink' : 'border-scene-wrong/60 bg-scene-wrong-strong/10 text-scene-wrong-ink'}`}>
          {derived.bothSafe
            ? `Final x = ${fmt(derived.finalX)}: both updates counted. This schedule is equivalent to a serial run.`
            : `Final x = ${fmt(derived.finalX)}: two transactions added ${fmt(ADD)} each to ${fmt(X0)}, but one update is GONE. T2 overwrote T1's work.`}
        </div>
      )}
      {derived.dirtyRead && (
        <SceneError id="dirty-note">
          T2 read {fmt(X0 + ADD)} — a value T1 wrote and then took back. T2 is now computing with money that never existed: a dirty read.
        </SceneError>
      )}
    </div>
  );
}

export default TxnInterleaveScene;
