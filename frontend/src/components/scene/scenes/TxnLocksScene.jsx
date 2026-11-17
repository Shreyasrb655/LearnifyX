import { motion } from 'framer-motion';
import { Lock, LockOpen, Pencil, RotateCcw, Skull } from 'lucide-react';
import { SceneError, ToolButton } from './sceneUi';
import { RESOURCES, TXNS } from './TxnLocksScene.logic';
import { sc } from './sceneColors';

// Transactions ch3 "Locks and 2PL": records x and y with exclusive locks. A held lock blocks the
// other transaction, opposite grabs deadlock, and growing after shrinking breaks 2PL.

const TXN_COLOR = { T1: sc('series-1-ink'), T2: sc('series-2-ink') };

function TxnLocksScene({ state, derived, dispatch }) {
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3 max-w-md mx-auto">
        {RESOURCES.map((r) => {
          const holder = state.locks[r];
          return (
            <div key={r} data-scene-id={`res-${r}`} className={`rounded-2xl border-2 px-4 py-3 text-center transition-colors ${holder ? 'border-scene-frontier/70 bg-scene-frontier/5' : 'border-scene-line bg-scene-panel'}`}>
              <p className="font-mono text-2xl font-black text-scene-ink">{r}</p>
              <p className="mt-1 inline-flex items-center gap-1.5 text-xs font-semibold" style={{ color: holder ? TXN_COLOR[holder] : undefined }}>
                {holder ? <><Lock className="h-3.5 w-3.5" /> locked by {holder}</> : <span className="text-scene-ink-soft inline-flex items-center gap-1.5"><LockOpen className="h-3.5 w-3.5" /> free</span>}
              </p>
            </div>
          );
        })}
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        {TXNS.map((t) => {
          const waitingOn = state.waiting[t];
          return (
            <div key={t} className="rounded-2xl border border-scene-line bg-scene-panel p-3" data-scene-id={`txn-${t}`}>
              <p className="text-xs font-semibold uppercase tracking-wide mb-2 flex items-center gap-2" style={{ color: TXN_COLOR[t] }}>
                {t}
                {state.released[t] && <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-scene-line/60 text-scene-ink-soft normal-case">shrinking phase</span>}
                {waitingOn && <motion.span initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="text-[10px] px-1.5 py-0.5 rounded-full bg-scene-wrong-fill text-scene-wrong-ink normal-case">waiting for {waitingOn}</motion.span>}
              </p>
              <div className="flex flex-wrap gap-2">
                {RESOURCES.map((r) => (
                  state.locks[r] === t
                    ? <ToolButton key={r} id={`unlock-${t}-${r}`} onClick={() => dispatch({ type: 'unlock', txn: t, res: r })} className="!px-3 !py-1.5"><LockOpen className="h-4 w-4" /> Unlock {r}</ToolButton>
                    : <ToolButton key={r} id={`lock-${t}-${r}`} onClick={() => dispatch({ type: 'lock', txn: t, res: r })} className="!px-3 !py-1.5"><Lock className="h-4 w-4" /> Lock {r}</ToolButton>
                ))}
                <ToolButton id={`work-${t}`} active={state.worked[t]} onClick={() => dispatch({ type: 'work', txn: t })} className="!px-3 !py-1.5">
                  <Pencil className="h-4 w-4" /> Update x
                </ToolButton>
              </div>
            </div>
          );
        })}
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <ToolButton id="locks-reset" onClick={() => dispatch({ type: 'reset' })}><RotateCcw className="h-4 w-4" /> Reset locks</ToolButton>
        {derived.t1Done && <span className="text-sm font-semibold text-scene-accent-ink" data-scene-id="t1-done-note">T1 locked, worked, released: a clean two-phase run.</span>}
      </div>

      {derived.deadlock && (
        <SceneError id="deadlock-note">
          <span className="inline-flex items-center gap-2"><Skull className="h-4 w-4" /> DEADLOCK: T1 waits for what T2 holds, T2 waits for what T1 holds. Neither can ever move: the DBMS must pick a victim and roll it back.</span>
        </SceneError>
      )}
      {derived.violation && (
        <SceneError id="violation-note">
          2PL VIOLATION: a transaction that has released a lock may not acquire a new one. Growing after shrinking is what lets non-serializable schedules slip through.
        </SceneError>
      )}
    </div>
  );
}

export default TxnLocksScene;
