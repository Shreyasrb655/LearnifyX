import { LayoutGroup, motion } from 'framer-motion';
import { Boxes, Hash, Link2, Sigma, TriangleAlert } from 'lucide-react';
import { EMPLOYEES, fmt } from './sqlData';
import { QueryCard, SceneError, ToolButton, ValueSlider } from './sceneUi';
import { AGGREGATES, H_MIN, H_MAX, H_STEP, selectLine } from './SqlAggregateScene.logic';

// Ch5 Aggregation. GROUP BY sends the rows flying into one bin per department, AVG(salary) puts one
// number on each bin, and the HAVING bar drops whole groups (Sales goes first). Trying AVG in WHERE
// shows why group filters belong in HAVING.

// Phase 4: SUM, MIN and MAX beside AVG, and COUNT(*) against COUNT(e.salary) on a group that holds a NULL
// (Marketing, kept by a LEFT JOIN although nobody works there).

function SqlAggregateScene({ state, dispatch, derived }) {
  const { grouped, agg, having, leftJoin, countStar, countCol } = state;
  const maxAvg = H_MAX;
  return (
    <div className="space-y-4">
      <QueryCard lines={[
        { id: 'sql-select', text: selectLine(state) },
        { id: 'sql-from', text: leftJoin ? 'FROM departments d LEFT JOIN employees e ON e.dept_id = d.id' : 'FROM employees e JOIN departments d ON e.dept_id = d.id', active: leftJoin },
        ...(state.whereAvgTried ? [{ id: 'sql-where', text: 'WHERE AVG(e.salary) > 50000', error: true }] : []),
        { id: 'sql-group', text: grouped ? 'GROUP BY d.dept_name' : 'GROUP BY  (off)', active: grouped, dim: !grouped },
        { id: 'sql-having', text: having != null ? `HAVING AVG(e.salary) > ${having}` : 'HAVING  (off)', active: having != null, dim: having == null },
      ]} />

      <div className="scene-card edge-controls px-3 py-2.5 flex flex-wrap items-center gap-2">
        <ToolButton id="group-btn" active={grouped} onClick={() => dispatch({ type: 'group' })}><Boxes className="h-4 w-4" /> GROUP BY dept</ToolButton>
        {AGGREGATES.map((a) => (
          <ToolButton key={a} id={`agg-${a}`} active={agg === a} onClick={() => dispatch({ type: 'setAgg', agg: a })}><Sigma className="h-4 w-4" /> {a.toUpperCase()}(salary)</ToolButton>
        ))}
        <ToolButton id="where-avg-btn" tone="warn" onClick={() => dispatch({ type: 'tryWhereAvg' })}><TriangleAlert className="h-4 w-4" /> Put AVG in WHERE</ToolButton>
      </div>
      <div className="scene-card edge-controls px-3 py-2.5 flex flex-wrap items-center gap-2">
        <ToolButton id="left-join-btn" active={leftJoin} onClick={() => dispatch({ type: 'toggleLeftJoin' })}><Link2 className="h-4 w-4" /> LEFT JOIN: keep Marketing</ToolButton>
        <ToolButton id="count-star" active={countStar} onClick={() => dispatch({ type: 'toggleCount', which: 'star' })}><Hash className="h-4 w-4" /> COUNT(*)</ToolButton>
        <ToolButton id="count-col" active={countCol} onClick={() => dispatch({ type: 'toggleCount', which: 'col' })}><Hash className="h-4 w-4" /> COUNT(e.salary)</ToolButton>
      </div>
      {state.whereAvgTried && <SceneError id="where-avg-error">ERROR: invalid use of group function. Aggregates aren't allowed in WHERE; use HAVING.</SceneError>}

      <LayoutGroup>
        {!grouped ? (
          <div data-scene-id="row-pool" className="scene-card p-3 flex flex-wrap gap-2">
            {EMPLOYEES.map((e) => (
              <motion.div key={e.id} layoutId={`agg-emp-${e.id}`} data-scene-id={`emp-${e.id}`} transition={{ type: 'spring', stiffness: 260, damping: 26 }}
                className="rounded-xl border border-scene-line bg-scene-canvas px-3 py-1.5">
                <span className="font-semibold text-scene-ink text-sm">{e.name}</span>
                <span className="block font-mono text-xs text-scene-ink-soft">{fmt(e.salary)}</span>
              </motion.div>
            ))}
            {leftJoin && (
              <div data-scene-id="null-row-pool" className="rounded-xl border border-dashed border-scene-frontier/70 bg-scene-frontier/10 px-3 py-1.5">
                <span className="font-semibold text-scene-ink text-sm">NULL</span>
                <span className="block font-mono text-xs text-scene-ink-soft">Marketing&apos;s row, salary NULL</span>
              </div>
            )}
          </div>
        ) : (
          <div className="relative">
            <div className={`grid gap-3 ${derived.groups.length > 3 ? 'sm:grid-cols-2 lg:grid-cols-4' : 'sm:grid-cols-3'}`}>
              {derived.groups.map((g) => (
                <motion.div key={g.id} data-scene-id={`bin-${g.id}`} layout
                  animate={{ opacity: g.passes ? 1 : 0.35, scale: g.passes ? 1 : 0.97 }}
                  className={`relative rounded-2xl border-2 p-3 min-h-[11rem] flex flex-col ${g.passes ? 'border-scene-accent/50 bg-scene-panel' : 'border-dashed border-scene-wrong/50 bg-scene-wrong/5'}`}>
                  <p className="font-semibold text-scene-ink">{g.name}</p>
                  <div className="flex flex-wrap gap-1.5 mt-2">
                    {g.members.map((e) => (
                      <motion.div key={e.id} layoutId={`agg-emp-${e.id}`} transition={{ type: 'spring', stiffness: 260, damping: 26 }}
                        className="rounded-lg border border-scene-line bg-scene-canvas px-2 py-1">
                        <span className="text-xs font-semibold text-scene-ink">{e.name}</span>
                        <span className="block font-mono text-[11px] text-scene-ink-soft">{fmt(e.salary)}</span>
                      </motion.div>
                    ))}
                    {g.nullRows > 0 && (
                      <div data-scene-id={`null-row-${g.id}`} className="rounded-lg border border-dashed border-scene-frontier/70 bg-scene-frontier/10 px-2 py-1">
                        <span className="text-xs font-semibold text-scene-ink">NULL</span>
                        <span className="block font-mono text-[11px] text-scene-ink-soft">salary NULL</span>
                      </div>
                    )}
                  </div>
                  {(countStar || countCol) && (
                    <dl data-scene-id={`counts-${g.id}`} className="mt-2 space-y-0.5 font-mono text-xs text-scene-ink">
                      {countStar && <div className="flex justify-between gap-2"><dt>COUNT(*)</dt><dd className="text-base font-bold">{g.countStar}</dd></div>}
                      {countCol && <div className="flex justify-between gap-2"><dt>COUNT(e.salary)</dt><dd className="text-base font-bold">{g.countCol}</dd></div>}
                    </dl>
                  )}
                  {agg && agg !== 'avg' && (
                    <p data-scene-id={`value-${g.id}`} className="mt-auto pt-3 text-xs font-bold uppercase tracking-wide text-scene-ink-soft">{agg} <b className="topic-num block normal-case">{fmt(g.value)}</b></p>
                  )}
                  {agg === 'avg' && (
                    <div className="mt-auto pt-3">
                      <div className="h-2 rounded-full bg-scene-line overflow-hidden">
                        <motion.div className="h-full bg-scene-active" initial={{ width: 0 }} animate={{ width: `${g.avg == null ? 0 : ((g.avg - H_MIN) / (maxAvg - H_MIN)) * 100}%` }} />
                      </div>
                      <p data-scene-id={`avg-${g.id}`} className="mt-1 text-xs font-bold uppercase tracking-wide text-scene-ink-soft">AVG <b className="topic-num block normal-case">{fmt(g.avg)}</b></p>
                    </div>
                  )}
                  {!g.passes && <span className="absolute top-2 right-2 text-[10px] font-bold uppercase text-scene-wrong-ink">dropped by HAVING</span>}
                </motion.div>
              ))}
            </div>
          </div>
        )}
      </LayoutGroup>

      <div data-scene-id="having-bar" className={`scene-card edge-controls px-4 pt-3 pb-2 ${grouped && agg === 'avg' ? '' : 'bg-scene-canvas'}`}>
        {!(grouped && agg === 'avg') && <p className="text-xs font-semibold text-scene-ink-soft">HAVING filters groups. This bar tests AVG(salary), so turn on GROUP BY and AVG to use it.</p>}
        <ValueSlider min={H_MIN} max={H_MAX} step={H_STEP} value={having} thumbId="having-thumb" tickPrefix="htick-" offLabel="off"
          ticks={[40000, 45000, 50000, 55000, 60000, 65000]} format={(v) => `${(v / 1000).toLocaleString('en-US', { maximumFractionDigits: 1 })}k`}
          label="HAVING AVG(salary) >" onChange={(v) => dispatch({ type: 'setHaving', value: v, live: true })} />
      </div>
      {grouped && agg === 'avg' && (
        <p className="text-xs text-scene-ink-soft">Departments in the result: {derived.keptGroups.join(', ') || 'none'}</p>
      )}
    </div>
  );
}

export default SqlAggregateScene;
