import { Bot, Brain, Dices, FastForward, RotateCcw, StepForward, Zap } from 'lucide-react';
import { ToolButton } from './sceneUi';
import { H, W } from './AgentWorldScene.logic';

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
      <div className="flex flex-wrap items-center gap-2">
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
        <div className="rounded-2xl border border-card-border bg-card-bg p-3" data-scene-id="room">
          <div className="grid gap-1 mx-auto max-w-[460px]" style={{ gridTemplateColumns: `repeat(${W}, minmax(0, 1fr))` }}>
            {Array.from({ length: H }, (_, y) => Array.from({ length: W }, (__, x) => {
              const c = `${x},${y}`;
              const wall = state.walls.includes(c);
              const seen = state.visited.includes(c);
              const knownWall = state.knownWalls.includes(c);
              const dirt = state.dirt.includes(c);
              const robot = state.robot.x === x && state.robot.y === y;
              const cls = wall ? (knownWall && !reflexy ? 'bg-slate-500 border-amber-300' : 'bg-slate-600/80 border-slate-500')
                : dirt ? 'bg-amber-800/60 border-amber-700' : 'bg-app-bg border-card-border';
              return (
                <div key={c} data-scene-id={`cell-${x}-${y}`} className={`relative aspect-square rounded-md border ${cls}`}>
                  {dirt && <span className="absolute inset-0 grid place-items-center text-[10px] text-amber-200/80">dirt</span>}
                  {!seen && !wall && !robot && <span className="absolute inset-0 rounded-md bg-black/55" title="never perceived" />}
                  {state.trail.includes(c) && !robot && !dirt && <span className="absolute inset-[38%] rounded-full bg-sky-400/30" />}
                  {robot && (
                    <span className="absolute inset-0 grid place-items-center" data-scene-id="robot">
                      <Bot className="h-7 w-7 text-sky-300 drop-shadow transition-transform" style={{ transform: reflexy ? `rotate(${ROT[state.robot.dir]}deg)` : undefined }} />
                    </span>
                  )}
                </div>
              );
            }))}
          </div>
          <p className="mt-2 text-xs text-text-muted text-center">Dark squares: never perceived. The robot senses only the square it stands on, and bumps.</p>
        </div>

        <div className="space-y-3">
          <div className="rounded-2xl border border-amber-300/40 bg-amber-300/5 px-4 py-3 font-mono text-sm text-text-main" data-scene-id="percept">
            <p className="text-xs font-sans font-semibold uppercase tracking-wide text-amber-300">Last percept → action</p>
            {state.lastPercept
              ? <p className="mt-1">[{state.lastPercept.dirty ? 'dirty' : 'clean'}, {state.lastPercept.bump ? 'bump' : 'no bump'}] → <b>{state.lastAction}</b></p>
              : <p className="mt-1 text-text-muted">Press Step.</p>}
            <p className="mt-2 text-text-muted">steps {state.steps} · cleaned <b className="text-text-main">{derived.cleanedCount}/{state.dirtStart.length}</b> · seen {derived.visitedCount}/{derived.freeCount}</p>
            {state.stopped && <p className="mt-1 text-green-400 font-sans font-semibold" data-scene-id="stopped-note">Stopped: its map has no unseen square left. It knows it's done.</p>}
          </div>
          {reflexy ? (
            <div className="rounded-2xl border border-card-border bg-card-bg px-4 py-3 text-sm" data-scene-id="rules">
              <p className="text-xs font-semibold uppercase tracking-wide text-text-muted mb-1">Condition → action rules</p>
              {[['suck', 'if dirty', 'Suck'], ['bump', 'else if bumped', state.agent === 'random' ? 'Turn a random way' : 'Turn right'], ['forward', 'else', state.agent === 'random' ? 'Forward (sometimes turn)' : 'Forward']].map(([id, cond, act]) => (
                <p key={id} className={`font-mono rounded px-1.5 py-0.5 ${rule === id ? 'bg-sage-accent/25 text-text-main' : 'text-text-muted'}`}>{cond} → {act}</p>
              ))}
              <p className="mt-1 text-xs text-text-muted">No memory: the same percept always gives the same move.</p>
            </div>
          ) : (
            <div className="rounded-2xl border border-card-border bg-card-bg px-4 py-3 text-sm text-text-main" data-scene-id="model">
              <p className="text-xs font-semibold uppercase tracking-wide text-text-muted mb-1">Internal model</p>
              <p>Remembers {derived.visitedCount} seen squares and {state.knownWalls.length} wall{state.knownWalls.length === 1 ? '' : 's'} learned by bumping.</p>
              <p className="text-text-muted text-xs mt-1">Goal: visit every square it hasn't seen yet, nearest first.</p>
            </div>
          )}
          {(derived.reflexCleaned != null || derived.modelCleaned != null || derived.randomCleaned != null) && (
            <div className="rounded-2xl border border-card-border bg-card-bg px-4 py-2 text-xs text-text-muted" data-scene-id="scoreboard">
              Last runs · {['reflex', 'random', 'model'].filter((a) => state.runs[a]).map((a) => `${AGENT[a].label}: ${state.runs[a].cleaned}/${state.dirtStart.length} in ${state.runs[a].steps} steps`).join(' · ')}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

export default AgentWorldScene;
