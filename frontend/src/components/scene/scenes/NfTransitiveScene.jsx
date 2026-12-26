import { motion } from 'framer-motion';
import { ArrowRight, Merge, Scissors, UserCog } from 'lucide-react';
import { ToolButton } from './sceneUi';
import { CHAIN, COLUMNS, caseOf } from './NfTransitiveScene.logic';

// Normalization ch3 "3NF": department facts riding along in the student table. Tap the repeats,
// draw the usn -> dept_id -> dept facts chain, change the HOD (two rows move), split to 3NF.
// config.case 'staff' (Phase 4): employees and branches; the columns keep the students table's ids.

const th = 'px-3 py-1.5 text-left font-mono text-xs text-scene-ink-soft';
const td = 'px-3 py-2 font-mono text-sm text-scene-ink';

function NfTransitiveScene({ state, derived, dispatch }) {
  const D = caseOf(state);
  const L = D.labels;
  const label = (cols) => cols.split(', ').map((c) => L[c]).join(', ');
  return (
    <div className="space-y-4">
      {!state.split ? (
        <section className="scene-card overflow-hidden">
          <header className="px-4 py-2 border-b border-scene-line flex items-center gap-2">
            <span className="font-mono font-semibold text-scene-ink">{D.table}</span>
            <span className="text-xs text-scene-ink-soft ml-auto">{L.dept_name} and {L.hod} tag along with every row</span>
          </header>
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-scene-line">{COLUMNS.map((c) => <th key={c} className={th}>{L[c]}</th>)}</tr>
            </thead>
            <tbody>
              {D.rows.map((r) => {
                const on = state.dupRows.includes(r.id);
                const hod = derived.hodOf(r.id);
                const changed = state.hodUpdated && hod === D.newHod;
                return (
                  <tr key={r.id} data-scene-id={`nf3-row-${r.id}`} role="button" tabIndex={0}
                    onClick={() => dispatch({ type: 'tapDupRow', row: r.id })}
                    onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); dispatch({ type: 'tapDupRow', row: r.id }); } }}
                    className={`border-b border-scene-line/60 last:border-0 cursor-pointer transition-colors ${on ? 'bg-scene-frontier-fill' : 'hover:bg-scene-canvas/60'}`}>
                    <td className={td}>{r.usn}</td>
                    <td className={td}>{r.name}</td>
                    <td className={td}>{r.dept_id}</td>
                    <td className={`${td} ${on ? 'text-scene-frontier-ink font-bold' : ''}`}>{r.dept_name}</td>
                    <td className={`${td} ${changed ? 'text-scene-special-ink font-bold' : on ? 'text-scene-frontier-ink font-bold' : ''}`}>{hod}{changed && ' ←'}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          {state.hodUpdated && (
            <p className="px-4 py-2 border-t border-scene-line text-sm text-scene-special-ink" data-scene-id="hod-note">
              {state.case === 'students' ? 'One HOD change, two rows rewritten.' : `One ${L.hod} change, ${D.repeatRows.length} rows rewritten.`} Miss one and the table disagrees with itself.
            </p>
          )}
        </section>
      ) : (
        <div className="grid gap-3 md:grid-cols-2" data-scene-id="split-3nf-result">
          <motion.section initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} className="scene-card edge-result overflow-hidden">
            <header className="px-4 py-2 border-b border-scene-line font-mono font-semibold text-scene-ink">{D.parts[0]}({L.usn}, {L.name}, {L.dept_id})</header>
            <ul className="px-4 py-2 font-mono text-sm text-scene-ink space-y-1">
              {derived.students.map((r) => <li key={r.usn}>{r.usn} · {r.name} · {r.dept_id}</li>)}
            </ul>
          </motion.section>
          <motion.section initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.08 }} className="scene-card edge-result overflow-hidden">
            <header className="px-4 py-2 border-b border-scene-line font-mono font-semibold text-scene-ink">{D.parts[1]}({L.dept_id}, {L.dept_name}, {L.hod})</header>
            <ul className="px-4 py-2 font-mono text-sm text-scene-ink space-y-1">
              {derived.depts.map((d) => <li key={d.dept_id}>{d.dept_id} · {d.dept_name} · {d.hod}</li>)}
            </ul>
          </motion.section>
          <p className="md:col-span-2 text-sm text-scene-accent-ink font-semibold">3NF: the {state.case === 'students' ? 'HOD' : L.hod} lives in exactly one row now. Change it once, done.</p>
          {state.rejoined && (
            <motion.section initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} data-scene-id="rejoin-result" className="md:col-span-2 scene-card edge-result overflow-hidden">
              <header className="px-4 py-2 border-b border-scene-line font-mono text-sm font-semibold text-scene-ink">{D.parts[0]} JOIN {D.parts[1]} ON {L.dept_id}</header>
              <table className="w-full text-sm">
                <thead><tr className="border-b border-scene-line">{COLUMNS.map((c) => <th key={c} className={th}>{L[c]}</th>)}</tr></thead>
                <tbody>
                  {derived.joinedRows.map((r) => (
                    <tr key={r.usn} className="border-b border-scene-line/60 last:border-0">{COLUMNS.map((c) => <td key={c} className={td}>{r[c]}</td>)}</tr>
                  ))}
                </tbody>
              </table>
              <p className="px-4 py-2 border-t border-scene-line text-sm text-scene-ink" data-scene-id="rejoin-compare">
                Start: <b className="topic-num">{D.rows.length}</b> rows · joined: <b className="topic-num">{derived.joinedCount}</b> rows · lost <b className="topic-num">{derived.lostCount}</b> · extra <b className="topic-num">{derived.extraCount}</b>
              </p>
            </motion.section>
          )}
        </div>
      )}

      <section className="scene-card edge-formula p-4 space-y-3">
        <p className="text-xs font-semibold uppercase tracking-wide text-scene-ink-soft">The dependency chain — tap the true arrows</p>
        <div className="flex flex-wrap gap-2">
          {CHAIN.map((a) => (
            <button key={a.id} type="button" data-scene-id={a.id} onClick={() => dispatch({ type: 'drawArrow', arrow: a.id })}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full border-2 text-sm font-mono transition-colors ${state.arrows.includes(a.id) ? 'border-scene-accent bg-scene-accent/15 text-scene-ink' : 'border-scene-line text-scene-ink hover:border-scene-accent/60'}`}>
              {label(a.from)} <ArrowRight className="h-3.5 w-3.5" /> {label(a.to)}
            </button>
          ))}
          <button type="button" data-scene-id="arrow-wrong" onClick={() => dispatch({ type: 'drawArrow', arrow: 'arrow-wrong' })}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full border-2 border-scene-line text-sm font-mono text-scene-ink hover:border-scene-accent/60">
            {L.dept_name} <ArrowRight className="h-3.5 w-3.5" /> {L.usn}
          </button>
        </div>
        <div className="flex flex-wrap gap-2">
          <ToolButton id="update-hod" tone="warn" active={state.hodUpdated} onClick={() => dispatch({ type: 'updateHod' })}>
            <UserCog className="h-4 w-4" /> {D.update}
          </ToolButton>
          <ToolButton id="split-3nf" active={state.split} onClick={() => dispatch({ type: 'split' })}>
            <Scissors className="h-4 w-4" /> Split at {L.dept_id}
          </ToolButton>
          {state.split && (
            <ToolButton id="rejoin-btn" active={state.rejoined} onClick={() => dispatch({ type: 'rejoin' })}>
              <Merge className="h-4 w-4" /> Join them again
            </ToolButton>
          )}
        </div>
      </section>
    </div>
  );
}

export default NfTransitiveScene;
