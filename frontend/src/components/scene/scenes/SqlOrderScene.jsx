import { useEffect } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { ArrowDownWideNarrow, ArrowUpNarrowWide, Play, RotateCcw, Scissors, TriangleAlert, Check } from 'lucide-react';
import { SceneError, ToolButton } from './sceneUi';
import { STAGE_MS, clausesOf, runOrderOf, stageRows } from './SqlOrderScene.logic';

// Ch6 Logical order. The query is written SELECT-first, but runs FROM -> WHERE -> GROUP BY -> HAVING
// -> SELECT -> ORDER BY. Press play: each clause block lights up in run order and the result panel
// shows the rows at that stage. Then tap the run order yourself, sort with ORDER BY, and see which
// clauses can use the SELECT alias avg_salary.

function SqlOrderScene({ state, dispatch }) {
  const { playing, stage } = state;
  const runOrder = runOrderOf(state);
  const last = runOrder.length - 1;
  // Play: advance one stage at a time.
  useEffect(() => {
    if (!playing) return undefined;
    const t = setTimeout(() => dispatch({ type: 'tick', auto: true }), STAGE_MS);
    return () => clearTimeout(t);
  }, [playing, stage, dispatch]);

  const activeKey = playing || state.played ? runOrder[stage] : null;
  const shown = stage >= 0 ? stageRows(stage, state.sortDir, state.limit) : null;
  const orderText = `ORDER BY avg_salary${state.sortDir ? ` ${state.sortDir.toUpperCase()}` : ''}`;
  const panel = state.played && !playing ? stageRows(last, state.sortDir, state.limit) : shown;

  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)] items-start">
      <section className="space-y-2">
        <p className="text-xs font-semibold uppercase tracking-wide text-scene-ink-soft">Written order (tap a block to build the run order)</p>
        {clausesOf(state).map((c) => {
          const runIdx = runOrder.indexOf(c.key);
          const tapped = state.taps.indexOf(c.key);
          const lit = activeKey === c.key;
          const ran = (playing || state.played) && runIdx <= stage;
          return (
            <motion.button key={c.key} type="button" data-scene-id={`clause-${c.key.replace(' ', '-')}`}
              onClick={() => dispatch({ type: 'tapClause', clause: c.key })}
              animate={{ scale: lit ? 1.03 : 1 }}
              className={`w-full flex items-center gap-3 rounded-xl border-2 px-3 py-2.5 text-left font-mono text-[13px] sm:text-sm transition-colors ${
                lit ? 'border-scene-accent bg-scene-accent/20 text-scene-ink' : tapped >= 0 ? 'border-scene-accent/50 bg-scene-accent/5 text-scene-ink' : ran ? 'border-scene-line bg-scene-panel text-scene-ink' : 'border-scene-line bg-scene-panel text-scene-ink-soft'}`}>
              <span className={`shrink-0 h-7 w-7 rounded-full grid place-items-center font-sans text-xs font-bold ${tapped >= 0 || ran ? 'bg-scene-accent text-scene-on-accent' : 'bg-scene-line text-scene-ink-soft'}`}>
                {tapped >= 0 ? tapped + 1 : ran ? runIdx + 1 : '?'}
              </span>
              <span className="flex-1">{c.key === 'ORDER BY' ? orderText : c.text}</span>
              {tapped >= 0 && <Check className="h-4 w-4 text-scene-accent-ink" />}
            </motion.button>
          );
        })}
        <div className="flex flex-wrap gap-2 pt-1">
          <ToolButton id="play-btn" active={playing} disabled={playing} onClick={() => dispatch({ type: 'play' })}><Play className="h-4 w-4" /> {state.played ? 'Play again' : 'Play'}</ToolButton>
          {state.taps.length > 0 && <ToolButton id="reset-taps" onClick={() => dispatch({ type: 'resetTaps' })}><RotateCcw className="h-4 w-4" /> Clear my order</ToolButton>}
          <ToolButton id="sort-desc" active={state.sortDir === 'desc'} onClick={() => dispatch({ type: 'setSort', dir: 'desc' })}><ArrowDownWideNarrow className="h-4 w-4" /> DESC</ToolButton>
          <ToolButton id="sort-asc" active={state.sortDir === 'asc'} onClick={() => dispatch({ type: 'setSort', dir: 'asc' })}><ArrowUpNarrowWide className="h-4 w-4" /> ASC</ToolButton>
          <ToolButton id="limit-btn" active={Boolean(state.limit)} onClick={() => dispatch({ type: 'toggleLimit' })}><Scissors className="h-4 w-4" /> LIMIT 1</ToolButton>
        </div>
        <div className="flex flex-wrap gap-2">
          <ToolButton id="alias-order" active={state.aliasOrder} onClick={() => dispatch({ type: 'tryAlias', where: 'order' })}>Use avg_salary in ORDER BY</ToolButton>
          <ToolButton id="alias-where" tone="warn" onClick={() => dispatch({ type: 'tryAlias', where: 'where' })}><TriangleAlert className="h-4 w-4" /> Use avg_salary in WHERE</ToolButton>
        </div>
        {state.aliasWhere && <SceneError id="alias-error">ERROR: Unknown column &apos;avg_salary&apos; in &apos;where clause&apos;</SceneError>}
      </section>

      <section data-scene-id="stage-panel" className="scene-card edge-result overflow-hidden">
        <header className="px-4 py-2 border-b border-scene-line">
          <p className="text-xs font-semibold uppercase tracking-wide text-scene-ink-soft">
            {panel ? `After ${runOrder[playing ? stage : last]}` : 'Rows at each stage'}
          </p>
          {panel && <p className="text-sm text-scene-ink">{panel.note}</p>}
        </header>
        <div className="p-3 space-y-1.5 min-h-[12rem]">
          {!panel && <p className="text-sm text-scene-ink-soft">Press play to run the query one clause at a time.</p>}
          <AnimatePresence mode="popLayout">
            {panel?.rows.map((r) => (
              <motion.div key={`${panel.kind}-${r.k}`} layout initial={{ opacity: 0, x: 16 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -16 }}
                className={`flex justify-between gap-3 rounded-lg px-3 py-1.5 text-sm ${panel.kind === 'result' ? 'bg-scene-accent/10' : 'bg-scene-canvas'}`}>
                <span className="font-semibold text-scene-ink">{r.a}</span>
                <span className="font-mono text-xs text-scene-ink-soft text-right">{r.b}</span>
              </motion.div>
            ))}
          </AnimatePresence>
        </div>
      </section>
    </div>
  );
}

export default SqlOrderScene;
