import { motion } from 'framer-motion';
import { ArrowRight, Scissors, UserCog } from 'lucide-react';
import { ToolButton } from './sceneUi';
import { CHAIN, NEW_HOD, STUDENT_ROWS } from './NfTransitiveScene.logic';

// Normalization ch3 "3NF": department facts riding along in the student table. Tap the repeats,
// draw the usn -> dept_id -> dept facts chain, change the HOD (two rows move), split to 3NF.

const th = 'px-3 py-1.5 text-left font-mono text-xs text-text-muted';
const td = 'px-3 py-2 font-mono text-sm text-text-main';

function NfTransitiveScene({ state, derived, dispatch }) {
  return (
    <div className="space-y-4">
      {!state.split ? (
        <section className="rounded-2xl border border-card-border bg-card-bg overflow-hidden">
          <header className="px-4 py-2 border-b border-card-border flex items-center gap-2">
            <span className="font-mono font-semibold text-text-main">students</span>
            <span className="text-xs text-text-muted ml-auto">dept_name and hod tag along with every student</span>
          </header>
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-card-border">{['usn', 'name', 'dept_id', 'dept_name', 'hod'].map((c) => <th key={c} className={th}>{c}</th>)}</tr>
            </thead>
            <tbody>
              {STUDENT_ROWS.map((r) => {
                const on = state.dupRows.includes(r.id);
                const hod = derived.hodOf(r.id);
                const changed = state.hodUpdated && hod === NEW_HOD;
                return (
                  <tr key={r.id} data-scene-id={`nf3-row-${r.id}`} role="button" tabIndex={0}
                    onClick={() => dispatch({ type: 'tapDupRow', row: r.id })}
                    onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); dispatch({ type: 'tapDupRow', row: r.id }); } }}
                    className={`border-b border-card-border/60 last:border-0 cursor-pointer transition-colors ${on ? 'bg-amber-300/15' : 'hover:bg-app-bg/60'}`}>
                    <td className={td}>{r.usn}</td>
                    <td className={td}>{r.name}</td>
                    <td className={td}>{r.dept_id}</td>
                    <td className={`${td} ${on ? 'text-amber-300 font-bold' : ''}`}>{r.dept_name}</td>
                    <td className={`${td} ${changed ? 'text-violet-400 font-bold' : on ? 'text-amber-300 font-bold' : ''}`}>{hod}{changed && ' ←'}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          {state.hodUpdated && (
            <p className="px-4 py-2 border-t border-card-border text-sm text-violet-300" data-scene-id="hod-note">
              One HOD change, two rows rewritten. Miss one and the table disagrees with itself.
            </p>
          )}
        </section>
      ) : (
        <div className="grid gap-3 md:grid-cols-2" data-scene-id="split-3nf-result">
          <motion.section initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} className="rounded-2xl border border-sage-accent/40 bg-card-bg overflow-hidden">
            <header className="px-4 py-2 border-b border-card-border font-mono font-semibold text-text-main">students(usn, name, dept_id)</header>
            <ul className="px-4 py-2 font-mono text-sm text-text-main space-y-1">
              <li>S1 · Riya · D1</li><li>S2 · Arjun · D1</li><li>S3 · Diya · D2</li>
            </ul>
          </motion.section>
          <motion.section initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.08 }} className="rounded-2xl border border-sage-accent/40 bg-card-bg overflow-hidden">
            <header className="px-4 py-2 border-b border-card-border font-mono font-semibold text-text-main">depts(dept_id, dept_name, hod)</header>
            <ul className="px-4 py-2 font-mono text-sm text-text-main space-y-1">
              <li>D1 · ISE · {state.hodUpdated ? NEW_HOD : 'Dr. Rao'}</li><li>D2 · CSE · Dr. Iyer</li>
            </ul>
          </motion.section>
          <p className="md:col-span-2 text-sm text-accent-ink font-semibold">3NF: the HOD lives in exactly one row now. Change it once, done.</p>
        </div>
      )}

      <section className="rounded-2xl border border-card-border bg-card-bg p-4 space-y-3">
        <p className="text-xs font-semibold uppercase tracking-wide text-text-muted">The dependency chain — tap the true arrows</p>
        <div className="flex flex-wrap gap-2">
          {CHAIN.map((a) => (
            <button key={a.id} type="button" data-scene-id={a.id} onClick={() => dispatch({ type: 'drawArrow', arrow: a.id })}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full border-2 text-sm font-mono transition-colors ${state.arrows.includes(a.id) ? 'border-sage-accent bg-sage-accent/15 text-text-main' : 'border-card-border text-text-main hover:border-sage-accent/60'}`}>
              {a.from} <ArrowRight className="h-3.5 w-3.5" /> {a.to}
            </button>
          ))}
          <button type="button" data-scene-id="arrow-wrong" onClick={() => dispatch({ type: 'drawArrow', arrow: 'arrow-wrong' })}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full border-2 border-card-border text-sm font-mono text-text-main hover:border-sage-accent/60">
            dept_name <ArrowRight className="h-3.5 w-3.5" /> usn
          </button>
        </div>
        <div className="flex flex-wrap gap-2">
          <ToolButton id="update-hod" tone="warn" active={state.hodUpdated} onClick={() => dispatch({ type: 'updateHod' })}>
            <UserCog className="h-4 w-4" /> ISE gets a new HOD
          </ToolButton>
          <ToolButton id="split-3nf" active={state.split} onClick={() => dispatch({ type: 'split' })}>
            <Scissors className="h-4 w-4" /> Split at dept_id
          </ToolButton>
        </div>
      </section>
    </div>
  );
}

export default NfTransitiveScene;
