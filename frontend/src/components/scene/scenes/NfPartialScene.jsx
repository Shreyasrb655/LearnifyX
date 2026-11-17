import { motion } from 'framer-motion';
import { ArrowRight, KeyRound, Scissors } from 'lucide-react';
import { ToolButton } from './sceneUi';
import { DEP_TARGETS, ENROL_ROWS, KEY_COLS } from './NfPartialScene.logic';

// Normalization ch2 "2NF": the enrol table with a composite key. Tap the key columns, point each
// non-key column at the part of the key it depends on, tap the repeated fee, split to 2NF.

const th = 'px-3 py-1.5 text-left font-mono text-xs';
const td = 'px-3 py-2 font-mono text-sm text-scene-ink';
const COLS = ['usn', 'course_id', 'student_name', 'fee', 'marks'];
const TARGET_LABEL = { usn: 'usn', course_id: 'course_id', both: 'the whole key' };

function DepRow({ attr, state, dispatch }) {
  const assigned = state.deps[attr];
  return (
    <div className="flex flex-wrap items-center gap-2" data-scene-id={`dep-row-${attr}`}>
      <span className="w-28 font-mono text-sm text-scene-ink">{attr}</span>
      <ArrowRight className="h-4 w-4 text-scene-ink-soft" />
      {['usn', 'course_id', 'both'].map((t) => (
        <button key={t} type="button" data-scene-id={`dep-${attr}-${t}`} onClick={() => dispatch({ type: 'assignDep', attr, target: t })}
          className={`px-2.5 py-1 rounded-full border-2 text-xs font-semibold transition-colors ${assigned === t ? 'border-scene-accent bg-scene-accent/15 text-scene-ink' : 'border-scene-line text-scene-ink hover:border-scene-accent/60'}`}>
          {TARGET_LABEL[t]}
        </button>
      ))}
      {assigned && assigned !== 'both' && <span className="text-xs text-scene-frontier-ink font-semibold">partial!</span>}
      {assigned === 'both' && <span className="text-xs text-scene-accent-ink font-semibold">full dependency</span>}
    </div>
  );
}

function NfPartialScene({ state, derived, dispatch }) {
  return (
    <div className="space-y-4">
      {!state.split ? (
        <section className="rounded-2xl border border-scene-line bg-scene-panel overflow-hidden">
          <header className="px-4 py-2 border-b border-scene-line flex items-center gap-2">
            <span className="font-mono font-semibold text-scene-ink">enrol</span>
            <span className="text-xs text-scene-ink-soft ml-auto">key = {'{usn, course_id}'} — tap the key columns</span>
          </header>
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-scene-line">
                {COLS.map((c) => (
                  <th key={c} className={`${th} ${state.keyTapped.includes(c) ? 'text-scene-accent-ink' : 'text-scene-ink-soft'}`}>
                    <button type="button" data-scene-id={`enrol-head-${c}`} onClick={() => dispatch({ type: 'tapKeyCol', col: c })}
                      className="inline-flex items-center gap-1 hover:text-scene-ink">
                      {state.keyTapped.includes(c) && <KeyRound className="h-3 w-3" />}{c}
                    </button>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {ENROL_ROWS.map((r) => (
                <tr key={r.id} data-scene-id={`enrol-row-${r.id}`} className="border-b border-scene-line/60 last:border-0">
                  <td className={td}>{r.usn}</td>
                  <td className={td}>{r.course_id}</td>
                  <td className={td}>{r.student_name}</td>
                  <td className="px-1 py-1">
                    <button type="button" data-scene-id={`fee-${r.id}`} onClick={() => dispatch({ type: 'tapFeeRow', row: r.id })}
                      className={`px-2 py-1 rounded-md font-mono text-sm transition-colors ${state.feeRows.includes(r.id) ? 'bg-scene-frontier-fill text-scene-ink ring-2 ring-scene-frontier/60' : 'text-scene-ink hover:bg-scene-line/50'}`}>
                      {r.fee.toLocaleString('en-US')}
                    </button>
                  </td>
                  <td className={td}>{r.marks}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      ) : (
        <div className="grid gap-3 md:grid-cols-3" data-scene-id="split-result">
          {[
            { name: 'students', cols: 'usn, student_name', rows: ['S1 · Riya', 'S2 · Arjun'] },
            { name: 'courses', cols: 'course_id, fee', rows: ['C1 · 4,500', 'C2 · 5,000'] },
            { name: 'enrol', cols: 'usn, course_id, marks', rows: ['S1 C1 · 88', 'S1 C2 · 74', 'S2 C1 · 91'] },
          ].map((t) => (
            <motion.section key={t.name} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }}
              className="rounded-2xl border border-scene-accent/40 bg-scene-panel overflow-hidden">
              <header className="px-4 py-2 border-b border-scene-line font-mono font-semibold text-scene-ink">{t.name}({t.cols})</header>
              <ul className="px-4 py-2 font-mono text-sm text-scene-ink space-y-1">
                {t.rows.map((r) => <li key={r}>{r}</li>)}
              </ul>
            </motion.section>
          ))}
          <p className="md:col-span-3 text-sm text-scene-accent-ink font-semibold">2NF: every fee and name is stored once; marks keep the whole key they depend on.</p>
        </div>
      )}

      <section className="rounded-2xl border border-scene-line bg-scene-panel p-4 space-y-2" data-scene-id="dep-board">
        <p className="text-xs font-semibold uppercase tracking-wide text-scene-ink-soft">What does each column depend on?</p>
        {Object.keys(DEP_TARGETS).map((attr) => <DepRow key={attr} attr={attr} state={state} dispatch={dispatch} />)}
        <div className="pt-1">
          <ToolButton id="split-2nf" active={state.split} onClick={() => dispatch({ type: 'split' })}>
            <Scissors className="h-4 w-4" /> Split by the arrows
          </ToolButton>
          {derived.depsDone && !state.split && <span className="ml-2 text-xs text-scene-ink-soft">two partial arrows = two tables split out</span>}
        </div>
      </section>
    </div>
  );
}

export default NfPartialScene;
