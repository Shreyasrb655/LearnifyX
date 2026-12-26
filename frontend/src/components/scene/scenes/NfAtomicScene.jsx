import { motion } from 'framer-motion';
import { KeyRound, Phone, Scissors } from 'lucide-react';
import { ToolButton } from './sceneUi';
import { KEY_CHOICES, atomicRows, caseOf } from './NfAtomicScene.logic';

// Normalization ch1 "1NF": the phones cell holds lists. Flag the lists, split them into rows,
// pick the new composite key, then add a phone and watch rows (not cells) grow. config.case 'clubs'
// (Phase 4): other data, lists of clubs, with no extra phone and no key to pick.

const th = 'px-3 py-1.5 text-left font-mono text-xs text-scene-ink-soft';
const td = 'px-3 py-2 font-mono text-sm text-scene-ink';

function NfAtomicScene({ state, derived, dispatch }) {
  const keyOn = (c) => state.keySet.includes(c);
  const D = caseOf(state);
  const orders = state.case === 'orders';
  return (
    <div className="space-y-4">
      <div className="scene-card edge-controls px-3 py-2.5 flex flex-wrap items-center gap-2">
        <ToolButton id="split-btn" active={state.split} onClick={() => dispatch({ type: 'split' })}>
          <Scissors className="h-4 w-4" /> Split lists into rows
        </ToolButton>
        {orders && (
          <ToolButton id="add-phone" active={state.phoneAdded} onClick={() => dispatch({ type: 'addPhone' })}>
            <Phone className="h-4 w-4" /> Riya adds a third phone
          </ToolButton>
        )}
        {orders && state.split && (
          <div className="flex flex-wrap items-center gap-1.5 ml-auto">
            <span className="text-xs font-semibold text-scene-ink-soft">Key:</span>
            {KEY_CHOICES.map((c) => (
              <ToolButton key={c} id={`nf-key-${c}`} active={keyOn(c)} onClick={() => dispatch({ type: 'toggleKeyCol', col: c })} className="!px-2.5 !py-1 text-xs">
                <KeyRound className="h-3.5 w-3.5" /> {c}
              </ToolButton>
            ))}
          </div>
        )}
      </div>
      {orders && state.split && state.keySet.length > 0 && (
        <p className={`text-sm font-semibold ${derived.keyOk ? 'text-scene-accent-ink' : 'text-scene-frontier-ink'}`} data-scene-id="nf-key-verdict">
          {derived.keyOk
            ? '{order_id, phone} is unique on every row: the composite key after the split.'
            : `{${state.keySet.join(', ')}} ${state.keySet.length === 1 && state.keySet[0] === 'order_id' ? 'repeats: A1 has one row per phone.' : 'is not the minimal unique pair here.'}`}
        </p>
      )}

      <section className="scene-card overflow-hidden">
        <header className="px-4 py-2 border-b border-scene-line flex items-center gap-2">
          <span className="font-mono font-semibold text-scene-ink">{D.table}</span>
          <span className="text-xs text-scene-ink-soft ml-auto">{state.split ? `1NF · ${derived.rowCount} rows, every cell atomic` : 'NOT 1NF: some cells hold lists'}</span>
        </header>
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-scene-line">
              {[D.cols[0], D.cols[1], state.split ? D.item : D.cols[2], D.cols[3]].map((c) => <th key={c} className={th}>{c}</th>)}
            </tr>
          </thead>
          <tbody>
            {!state.split && D.rows.map((r) => (
              <tr key={r.id} className="border-b border-scene-line/60 last:border-0">
                <td className={td}>{r.id}</td>
                <td className={td}>{r.student}</td>
                <td className="px-1 py-1">
                  <button type="button" data-scene-id={`cell-phones-${r.id}`} onClick={() => dispatch({ type: 'flagCell', row: r.id })}
                    className={`px-2 py-1 rounded-md font-mono text-sm transition-colors ${state.flagged.includes(r.id) ? 'bg-scene-wrong-fill text-scene-wrong-ink ring-2 ring-scene-wrong/50' : 'text-scene-ink hover:bg-scene-line/50'}`}>
                    {r.phones.join(', ')}{state.flagged.includes(r.id) && ' — a list!'}
                  </button>
                </td>
                <td className={td}>{r.course}</td>
              </tr>
            ))}
            {state.split && atomicRows(state).map((r) => (
              <motion.tr key={r.key} layout initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} data-scene-id={`atomic-${r.key}`}
                className={`border-b border-scene-line/60 last:border-0 ${r.key === 'A1-new' ? 'bg-scene-accent/10' : ''}`}>
                <td className={`${td} ${keyOn('order_id') ? 'font-bold text-scene-accent-ink' : ''}`}>{r.id}</td>
                <td className={td}>{r.student}</td>
                <td className={`${td} ${keyOn('phone') ? 'font-bold text-scene-accent-ink' : ''}`}>{r.phone}</td>
                <td className={td}>{r.course}</td>
              </motion.tr>
            ))}
          </tbody>
        </table>
      </section>
    </div>
  );
}

export default NfAtomicScene;
