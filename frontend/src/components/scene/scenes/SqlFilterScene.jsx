import { AnimatePresence, motion } from 'framer-motion';
import { ChevronsLeftRight, EyeOff } from 'lucide-react';
import { DEPARTMENTS, EMPLOYEES, EMP_COLUMNS, deptName, fmt } from './sqlData';
import { QueryCard, ValueSlider } from './sceneUi';
import { MIN, MAX, STEP, relAlgebra } from './SqlFilterScene.logic';

// Ch2 Selection & projection. Drag the salary bar: rows below it slide out (selection, sigma, WHERE).
// Fold column headers: that column leaves the result but every row stays (projection, pi, SELECT list).

function SqlFilterScene({ state, dispatch, derived }) {
  const { threshold, folded } = state;
  const { visibleCols, keptCount, filtering } = derived;
  const selectList = visibleCols.length === EMP_COLUMNS.length ? '*' : visibleCols.join(', ');
  // Always the algebra of the SQL on the left (no σ without a WHERE, no π when every column shows).
  const ra = relAlgebra({ visibleCols, filtering, threshold });

  return (
    <div className="space-y-4">
      <div className="grid gap-3 md:grid-cols-2">
        <QueryCard lines={[
          { id: 'sql-select', text: `SELECT ${selectList}`, active: folded.length > 0 },
          { id: 'sql-from', text: 'FROM employees' },
          { id: 'sql-where', text: filtering ? `WHERE salary > ${threshold}` : 'WHERE  (no filter yet)', active: filtering, dim: !filtering },
        ]} />
        <QueryCard title="Relational algebra" lines={[{ id: 'sql-ra', text: ra }]} />
      </div>

      <div data-scene-id="filter-bar" className="scene-card edge-controls px-4 pt-3 pb-2">
        <ValueSlider min={MIN} max={MAX} step={STEP} value={threshold} thumbId="filter-thumb" tickPrefix="tick-"
          ticks={[40000, 45000, 50000, 55000, 60000, 65000, 70000, 75000]} format={(v) => `${v / 1000}k`}
          label="WHERE salary >" onChange={(v) => dispatch({ type: 'setThreshold', value: v, live: true })} />
      </div>

      <section data-scene-id="table-employees" className="scene-card edge-result overflow-hidden">
        <header className="px-4 py-2 border-b border-scene-line flex items-center justify-between gap-3">
          <span className="font-mono font-semibold text-scene-ink">result</span>
          <span className="flex items-end gap-2">
            <motion.b key={keptCount} initial={{ scale: 1.15 }} animate={{ scale: 1 }} className="topic-num" data-testid="rows-returned">{keptCount}</motion.b>
            <span className="pb-1 text-xs font-semibold text-scene-ink-soft">of {EMPLOYEES.length} rows · {visibleCols.length} of {EMP_COLUMNS.length} columns</span>
          </span>
        </header>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-scene-line">
                {EMP_COLUMNS.map((c) => {
                  const isFolded = folded.includes(c);
                  return (
                    <th key={c} className={`py-1.5 text-left transition-all ${isFolded ? 'w-10 px-1' : 'px-3'}`}>
                      <button type="button" data-scene-id={`fold-${c}`}
                        onClick={() => dispatch({ type: isFolded ? 'unfold' : 'fold', col: c })}
                        aria-label={isFolded ? `Show column ${c}` : `Fold away column ${c}`}
                        title={isFolded ? `Show ${c}` : `Fold ${c} away`}
                        className={`inline-flex items-center gap-1 px-2 py-1 rounded-md font-mono text-xs font-semibold transition-colors ${isFolded ? 'text-scene-ink-soft bg-scene-line/40' : 'text-scene-ink-soft hover:text-scene-ink hover:bg-scene-line/50'}`}>
                        {isFolded ? <ChevronsLeftRight className="h-3.5 w-3.5" /> : <>{c} <EyeOff className="h-3 w-3 opacity-50" /></>}
                      </button>
                    </th>
                  );
                })}
              </tr>
            </thead>
            <tbody>
              <AnimatePresence initial={false}>
                {EMPLOYEES.filter((e) => e.salary > threshold).map((e) => (
                  <motion.tr key={e.id} data-scene-id={`emp-row-${e.id}`} layout
                    initial={{ opacity: 0, x: -24 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: 40, transition: { duration: 0.35 } }}
                    className="border-b border-scene-line/60 last:border-0">
                    {EMP_COLUMNS.map((c) => (
                      <td key={c} className={`py-2 font-mono transition-all ${folded.includes(c) ? 'px-1 text-transparent select-none w-10 bg-scene-line/20' : 'px-4 text-scene-ink'}`}>
                        {folded.includes(c) ? '·' : c === 'salary' ? fmt(e.salary) : e[c]}
                      </td>
                    ))}
                  </motion.tr>
                ))}
              </AnimatePresence>
            </tbody>
          </table>
          {keptCount === 0 && <p className="px-4 py-6 text-center text-sm text-scene-ink-soft">No rows earn more than {fmt(threshold)}.</p>}
        </div>
      </section>
      <p className="text-xs text-scene-ink-soft">
        Departments still in the result: {DEPARTMENTS.filter((d) => !derived.goneDepts.includes(d.name)).map((d) => deptName(d.id)).join(', ') || 'none'}
      </p>
    </div>
  );
}

export default SqlFilterScene;
