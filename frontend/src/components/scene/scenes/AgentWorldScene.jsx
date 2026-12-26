import { Bot, Brain, Dices, FastForward, RotateCcw, StepForward, Zap } from 'lucide-react';
import { ToolButton } from './sceneUi';
import { H, MOVE_COSTS, POINTS_PER_DIRT, RACE_STEPS, W } from './AgentWorldScene.logic';

// Intelligent Agents ch2-3: the cleaning robot in a room it can't see. Squares it has never stood on
// stay fogged; brown squares are dirt. The rule table lights the rule the reflex robot just used; the
// model-based robot shows the walls it has learned by bumping. config.agents: which programs to offer.

const AGENT = {
  reflex: { label: 'Simple reflex', icon: Zap },
  random: { label: 'Reflex + random turns', icon: Dices },
  model: { label: 'Model-based', icon: Brain },
};
const ROT = { N: -90, E: 0, S: 90, W: 180 };

function ruleFor(state) {
  const p = state.lastPercept;
  if (!p) return null;
  if (p.dirty) return 'suck';
  if (p.bump) return 'bump';
  return 'forward';
}

function AgentWorldScene({ state, derived, dispatch, config }) {
  const agents = config.agents ?? ['reflex'];
  const rule = ruleFor(state);
  const reflexy = state.agent !== 'model';
  return (
    <div className="space-y-3">
      <div className="scene-card edge-controls px-3 py-2.5 flex flex-wrap items-center gap-2">
        {agents.map((a) => {
          const Icon = AGENT[a].icon;
          return <ToolButton key={a} id={`agent-${a}`} active={state.agent === a} onClick={() => dispatch({ type: 'setAgent', agent: a })}><Icon className="h-4 w-4" /> {AGENT[a].label}</ToolButton>;
        })}
        <span className="ml-auto flex flex-wrap gap-2">
          <ToolButton id="btn-step" onClick={() => dispatch({ type: 'step' })} disabled={state.stopped}><StepForward className="h-4 w-4" /> Step</ToolButton>
          <ToolButton id="btn-run20" onClick={() => dispatch({ type: 'run', n: 20 })} disabled={state.stopped}><FastForward className="h-4 w-4" /> Run 20</ToolButton>
          <ToolButton id="btn-run100" onClick={() => dispatch({ type: 'run', n: 100 })} disabled={state.stopped}><FastForward className="h-4 w-4" /> Run 100</ToolButton>
          <ToolButton id="btn-reset" onClick={() => dispatch({ type: 'reset' })}><RotateCcw className="h-4 w-4" /></ToolButton>
        </span>
      </div>

      <div className="grid gap-3 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
        <div className="scene-card p-3" data-scene-id="room">
          <div className="grid gap-1 mx-auto max-w-[460px]" style={{ gridTemplateColumns: `repeat(${W}, minmax(0, 1fr))` }}>
            {Array.from({ length: H }, (_, y) => Array.from({ length: W }, (__, x) => {
              const c = `${x},${y}`;
              const wall = state.walls.includes(c);
              const seen = state.visited.includes(c);
              const knownWall = state.knownWalls.includes(c);
              const dirt = state.dirt.includes(c);
              const robot = state.robot.x === x && state.robot.y === y;
              const cls = wall ? (knownWall && !reflexy ? 'bg-scene-neutral-deep border-scene-frontier' : 'bg-scene-neutral-deep/80 border-scene-neutral-deep')
                : dirt ? 'bg-scene-sand border-scene-sand-line' : 'bg-scene-panel border-scene-line';
              return (
                <div key={c} data-scene-id={`cell-${x}-${y}`} className={`relative aspect-square rounded-md border ${cls}`}>
                  {dirt && <span className="absolute inset-0 grid place-items-center text-[10px] text-scene-ink">dirt</span>}
                  {!seen && !wall && !robot && <span className="absolute inset-0 rounded-md bg-scene-neutral/55" title="never perceived" />}
                  {state.trail.includes(c) && !robot && !dirt && <span className="absolute inset-[36%] rounded-full bg-scene-active" />}
                  {robot && (
                    <span className="absolute inset-0 grid place-items-center" data-scene-id="robot">
                      <Bot className="h-7 w-7 text-scene-active-ink drop-shadow transition-transform" style={{ transform: reflexy ? `rotate(${ROT[state.robot.dir]}deg)` : undefined }} />
                    </span>
                  )}
                </div>
              );
            }))}
          </div>
          <p className="mt-2 text-xs text-scene-ink-soft text-center">Dark squares: never perceived. The robot senses only the square it stands on, and bumps.</p>
        </div>

        <div className="space-y-3">
          <div className="scene-card edge-formula px-4 py-3 font-mono text-sm text-scene-ink" data-scene-id="percept">
            <p className="text-xs font-sans font-semibold uppercase tracking-wide text-scene-frontier-ink">Last percept → action</p>
            {state.lastPercept
              ? <p className="mt-1">[{state.lastPercept.dirty ? 'dirty' : 'clean'}, {state.lastPercept.bump ? 'bump' : 'no bump'}] → <b>{state.lastAction}</b></p>
              : <p className="mt-1 text-scene-ink-soft">Press Step.</p>}
            <p className="mt-2 flex items-end gap-2 font-sans"><b className="topic-num" data-testid="cleaned">{derived.cleanedCount}/{state.dirtStart.length}</b><span className="pb-1 text-xs font-bold uppercase tracking-wide text-scene-ink-soft">dirt cleaned</span></p>
            <p className="mt-1 text-scene-ink-soft">steps {state.steps} · seen {derived.visitedCount}/{derived.freeCount}</p>
            {state.stopped && <p className="mt-1 text-scene-done-ink font-sans font-semibold" data-scene-id="stopped-note">Stopped: its map has no unseen square left. It knows it's done.</p>}
          </div>
          {reflexy ? (
            <div className="scene-card px-4 py-3 text-sm" data-scene-id="rules">
              <p className="text-xs font-semibold uppercase tracking-wide text-scene-ink-soft mb-1">Condition → action rules</p>
              {[['suck', 'if dirty', 'Suck'], ['bump', 'else if bumped', state.agent === 'random' ? 'Turn a random way' : 'Turn right'], ['forward', 'else', state.agent === 'random' ? 'Forward (sometimes turn)' : 'Forward']].map(([id, cond, act]) => (
                <p key={id} className={`font-mono rounded px-1.5 py-0.5 ${rule === id ? 'bg-scene-frontier text-scene-ink font-bold' : 'text-scene-ink-soft'}`}>{cond} → {act}</p>
              ))}
              <p className="mt-1 text-xs text-scene-ink-soft">No memory: the same percept always gives the same move.</p>
            </div>
          ) : (
            <div className="scene-card px-4 py-3 text-sm text-scene-ink" data-scene-id="model">
              <p className="text-xs font-semibold uppercase tracking-wide text-scene-ink-soft mb-1">Internal model</p>
              <p>Remembers {derived.visitedCount} seen squares and {state.knownWalls.length} wall{state.knownWalls.length === 1 ? '' : 's'} learned by bumping.</p>
              <p className="text-scene-ink-soft text-xs mt-1">Goal: visit every square it hasn't seen yet, nearest first.</p>
            </div>
          )}
          {(derived.reflexCleaned != null || derived.modelCleaned != null || derived.randomCleaned != null) && (
            <div className="scene-card px-4 py-2 text-xs text-scene-ink-soft" data-scene-id="scoreboard">
              Last runs · {['reflex', 'random', 'model'].filter((a) => state.runs[a]).map((a) => `${AGENT[a].label}: ${state.runs[a].cleaned}/${state.dirtStart.length} in ${state.runs[a].steps} steps`).join(' · ')}
            </div>
          )}
        </div>
      </div>

      {/* Phase 4: the performance measure with a price on moving. Shown once a mission sets a move cost. */}
      {state.moveCost != null && (
        <div className="scene-card edge-result px-4 py-3 space-y-2" data-scene-id="measure">
          <p className="text-xs font-semibold uppercase tracking-wide text-scene-ink-soft">
            Performance measure: +{POINTS_PER_DIRT} per dirt cleaned, minus the price of each move forward · {RACE_STEPS} steps each
          </p>
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-sm font-semibold text-scene-ink">A move costs</span>
            {MOVE_COSTS.map((c) => (
              <ToolButton key={c} id={`cost-${c}`} active={state.moveCost === c} onClick={() => dispatch({ type: 'setMoveCost', cost: c })}>{c} {c === 1 ? 'point' : 'points'}</ToolButton>
            ))}
          </div>
          <table className="w-full text-sm">
            <thead><tr className="text-left text-xs text-scene-ink-soft"><th className="py-1 pr-2">Robot</th><th className="px-2 text-right">Cleaned</th><th className="px-2 text-right">Moves</th><th className="pl-2 text-right">Score</th></tr></thead>
            <tbody>
              {derived.scores.map((r) => (
                <tr key={r.agent} data-scene-id={`score-${r.agent}`} className={`border-t border-scene-line/60 ${derived.winner === r.agent ? 'font-bold text-scene-ink' : 'text-scene-ink-soft'}`}>
                  <td className="py-1.5 pr-2">{AGENT[r.agent].label}{derived.winner === r.agent && <span className="whitespace-nowrap"> ★ wins</span>}</td>
                  <td className="px-2 text-right font-mono">{r.cleaned}</td>
                  <td className="px-2 text-right font-mono">{r.moves}</td>
                  <td className="pl-2 text-right font-mono">
                    <b className="text-base text-scene-ink">{r.score}</b>
                    <span className="block text-[11px] font-normal text-scene-ink-soft whitespace-nowrap">{POINTS_PER_DIRT}×{r.cleaned} − {state.moveCost}×{r.moves}</span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

export default AgentWorldScene;
