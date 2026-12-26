import { motion } from 'framer-motion';
import { ArrowRight, Merge, Plus, Scissors, Shuffle } from 'lucide-react';
import { ToolButton } from './sceneUi';
import { ARROWS, COLUMNS, caseOf } from './NfBcnfScene.logic';

// Normalization ch4 "BCNF" (Phase 4): teaching(student, course, instructor). Tap the true arrows, find the determinant that is
// not a key, change one instructor's course (two rows move), split at instructor, then add a row both tables take although
// together they break {student, course} -> instructor. config.case 'address': addresses(street, city, zip).

const th = 'px-3 py-1.5 text-left font-mono text-xs text-scene-ink-soft';
const td = 'px-3 py-2 font-mono text-sm text-scene-ink';

function NfBcnfScene({ state, derived, dispatch }) {
  const D = caseOf(state);
  const L = D.labels;
  const names = (cols) => cols.map((c) => L[c]).join(', ');
  const det = ARROWS.find((a) => a.id === 'fd-det');
  const keyText = derived.keys.map((k) => `{${names(k)}}`).join(' and ');
  return (
    <div className="space-y-4">
      {!state.split ? (
        <section className="scene-card overflow-hidden">
          <header className="px-4 py-2 border-b border-scene-line flex flex-wrap items-center gap-x-2">
            <span className="font-mono font-semibold text-scene-ink">{D.table}</span>
            <span className="text-xs text-scene-ink-soft ml-auto">keys: {keyText}</span>
          </header>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-scene-line">{COLUMNS.map((c) => <th key={c} className={th}>{L[c]}</th>)}</tr>
              </thead>
              <tbody>
                {D.rows.map((r) => {
                  const moved = state.updated && D.update && r.instructor === D.update.instructor;
                  return (
                    <tr key={r.id} data-scene-id={`bcnf-row-${r.id}`} className="border-b border-scene-line/60 last:border-0">
                      <td className={td}>{r.student}</td>
                      <td className={`${td} ${moved ? 'text-scene-special-ink font-bold' : ''}`}>{moved ? D.update.course : r.course}{moved && ' ←'}</td>
                      <td className={`${td} ${state.determinant ? 'text-scene-frontier-ink font-bold' : ''}`}>{r.instructor}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          {state.updated && (
            <p className="px-4 py-2 border-t border-scene-line text-sm text-scene-special-ink" data-scene-id="bcnf-update-note">
              One fact about {D.update.instructor}, {derived.changedRows} rows rewritten. Miss one and the table disagrees with itself.
            </p>
          )}
          {state.determinant && (
            <p className="px-4 py-2 border-t border-scene-line text-sm text-scene-ink" data-scene-id="bcnf-verdict">
              3NF: <b>{derived.in3nf ? 'yes' : 'no'}</b>, every column is part of a key. BCNF: <b>{derived.inBcnf ? 'yes' : 'no'}</b>, {L.instructor} decides {L.course} without being a key.
            </p>
          )}
        </section>
      ) : (
        <div className="grid gap-3 md:grid-cols-2" data-scene-id="split-bcnf-result">
          <motion.section initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} className="scene-card edge-result overflow-hidden">
            <header className="px-4 py-2 border-b border-scene-line font-mono font-semibold text-scene-ink">{D.parts[0]}({L.instructor}, {L.course})</header>
            <ul className="px-4 py-2 font-mono text-sm text-scene-ink space-y-1">
              {derived.teaches.map((r) => <li key={r.instructor}>{r.instructor} · {r.course}</li>)}
            </ul>
          </motion.section>
          <motion.section initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.08 }} className="scene-card edge-result overflow-hidden">
            <header className="px-4 py-2 border-b border-scene-line font-mono font-semibold text-scene-ink">{D.parts[1]}({L.student}, {L.instructor})</header>
            <ul className="px-4 py-2 font-mono text-sm text-scene-ink space-y-1">
              {derived.takes.map((r, i) => (
                <li key={`${r.student}-${r.instructor}`} className={state.added && i === derived.takes.length - 1 ? 'text-scene-special-ink font-bold' : ''}>
                  {r.student} · {r.instructor}{state.added && i === derived.takes.length - 1 && ' ← new'}
                </li>
              ))}
            </ul>
          </motion.section>
          <p className="md:col-span-2 text-sm text-scene-accent-ink font-semibold">
            BCNF: every determinant is a key now. Joined on {L.instructor} they give the {D.rows.length} rows back{derived.lossless ? ', none lost' : ''}.
          </p>
          {state.added && (
            <motion.p initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} data-scene-id="bcnf-lost" className="md:col-span-2 scene-card edge-result px-4 py-3 text-sm text-scene-ink">
              {derived.clash.map((c) => (
                <span key={`${c.student}-${c.course}`}>Each table took the row. Joined: <b>{c.student}</b> has <b>{c.course}</b> with <b>{c.instructors.join(' and ')}</b>. </span>
              ))}
              The rule {'{'}{L.student}, {L.course}{'}'} → {L.instructor} spans both tables, so neither can check it: the BCNF split lost that dependency.
            </motion.p>
          )}
        </div>
      )}

      <section className="scene-card edge-formula p-4 space-y-3">
        <p className="text-xs font-semibold uppercase tracking-wide text-scene-ink-soft">Dependencies: tap the true arrows</p>
        <div className="flex flex-wrap gap-2">
          {ARROWS.map((a) => (
            <button key={a.id} type="button" data-scene-id={a.id} onClick={() => dispatch({ type: 'drawArrow', arrow: a.id })}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full border-2 text-sm font-mono transition-colors ${state.arrows.includes(a.id) ? 'border-scene-accent bg-scene-accent/15 text-scene-ink' : 'border-scene-line text-scene-ink hover:border-scene-accent/60'}`}>
              {names(a.lhs)} <ArrowRight className="h-3.5 w-3.5" /> {names(a.rhs)}
            </button>
          ))}
        </div>
        {derived.arrowsDone && (
          <div className="space-y-2">
            <p className="text-xs font-semibold uppercase tracking-wide text-scene-ink-soft">Which determinant is not a key?</p>
            <div className="flex flex-wrap gap-2">
              {ARROWS.filter((a) => state.arrows.includes(a.id)).map((a) => (
                <button key={a.id} type="button" data-scene-id={`det-${a.id}`} onClick={() => dispatch({ type: 'pickDeterminant', arrow: a.id })}
                  className={`inline-flex items-center px-3 py-1.5 rounded-full border-2 text-sm font-mono transition-colors ${state.determinant === a.id ? 'border-scene-frontier bg-scene-frontier-fill text-scene-frontier-ink font-bold' : 'border-scene-line text-scene-ink hover:border-scene-accent/60'}`}>
                  {'{'}{names(a.lhs)}{'}'}
                </button>
              ))}
            </div>
          </div>
        )}
        <div className="flex flex-wrap gap-2">
          {D.update && !state.split && (
            <ToolButton id="update-course" tone="warn" active={state.updated} onClick={() => dispatch({ type: 'updateCourse' })}>
              <Shuffle className="h-4 w-4" /> {D.update.label}
            </ToolButton>
          )}
          <ToolButton id="split-bcnf" active={state.split} onClick={() => dispatch({ type: 'split' })}>
            <Scissors className="h-4 w-4" /> Split at {names(det.lhs)}
          </ToolButton>
          {state.split && (
            <ToolButton id="add-row" tone="warn" active={state.added} onClick={() => dispatch({ type: 'addRow' })}>
              <Plus className="h-4 w-4" /> {D.newLabel}
            </ToolButton>
          )}
          {state.split && !state.added && <span className="inline-flex items-center gap-1 text-xs text-scene-ink-soft"><Merge className="h-3.5 w-3.5" /> {D.parts[1]} JOIN {D.parts[0]} ON {L.instructor}</span>}
        </div>
      </section>
    </div>
  );
}

export default NfBcnfScene;
