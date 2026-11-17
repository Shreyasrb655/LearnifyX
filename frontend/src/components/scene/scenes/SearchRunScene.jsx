import { FastForward, RotateCcw, StepForward } from 'lucide-react';
import SearchMapSvg, { Legend } from './SearchMapSvg';
import { SceneError, ToolButton } from './sceneUi';
import { GOAL, edgeKey } from './searchGraph';
import { MODES, MODE_NAME } from './SearchRunScene.logic';

// Problem Solving ch2-3: BFS floods, DFS dives, UCS follows the cheapest g. The frontier and the
// explored set update live; tapping a frontier node expands it if it's the one the algorithm would pick.
// config.weights shows road costs and g(n) tags (the uniform-cost chapter).

const FRONTIER_NAME = { bfs: 'Queue (oldest first)', dfs: 'Stack (newest on top)', ucs: 'Priority queue (lowest g first)' };

function SearchRunScene({ state, derived, dispatch, config }) {
  const weights = Boolean(config.weights);
  const pathEdges = new Set(derived.path.slice(1).map((n, i) => edgeKey(derived.path[i], n)));
  const toneOf = (id) => {
    if (derived.path.includes(id)) return 'path';
    if (id === state.lastExpanded && !state.found) return 'current';
    if (derived.frontierIds.includes(id)) return 'frontier';
    if (state.explored.includes(id)) return 'explored';
    return 'idle';
  };
  const tags = weights ? Object.fromEntries(state.frontier.map((f) => [f.id, `g=${f.g}`])) : {};
  const shown = state.mode === 'dfs' ? [...state.frontier].reverse() : state.frontier;

  return (
    <div className="space-y-3">
      <div className="scene-card edge-controls px-3 py-2.5 flex flex-wrap items-center gap-2">
        {MODES.filter((m) => weights || m !== 'ucs').map((m) => (
          <ToolButton key={m} id={`mode-${m}`} active={state.mode === m} onClick={() => dispatch({ type: 'setMode', mode: m })}>{MODE_NAME[m]}</ToolButton>
        ))}
        {!weights && (
          <ToolButton id="toggle-explored" active={state.remember} onClick={() => dispatch({ type: 'toggleExplored' })} tone={state.remember ? 'default' : 'warn'}>
            Explored set: {state.remember ? 'on' : 'OFF'}
          </ToolButton>
        )}
        <span className="ml-auto flex gap-2">
          <ToolButton id="btn-step" onClick={() => dispatch({ type: 'step' })} disabled={state.found || state.loop}><StepForward className="h-4 w-4" /> Step</ToolButton>
          <ToolButton id="btn-run" onClick={() => dispatch({ type: 'run' })} disabled={state.found || state.loop}><FastForward className="h-4 w-4" /> Run to goal</ToolButton>
          <ToolButton id="btn-reset" onClick={() => dispatch({ type: 'reset' })}><RotateCcw className="h-4 w-4" /></ToolButton>
        </span>
      </div>

      <div className="scene-card p-2 sm:p-4 text-scene-ink" data-scene-id="map">
        <SearchMapSvg toneOf={toneOf} onTap={(node) => dispatch({ type: 'expand', node })} showWeights={weights} pathEdges={pathEdges} tags={tags} />
        <Legend items={[['frontier', 'frontier'], ['explored', 'explored'], ['current', 'just expanded']]} />
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        <div className="scene-card edge-formula px-4 py-3" data-scene-id="frontier-panel">
          <p className="text-xs font-semibold uppercase tracking-wide text-scene-frontier-ink">Frontier · {FRONTIER_NAME[state.mode]}</p>
          <div className="mt-1.5 flex flex-wrap gap-1.5 min-h-[2rem]">
            {shown.map((f) => (
              <span key={f.id} data-scene-id={`frontier-${f.id}`}
                className={`rounded-lg border px-2 py-1 font-mono text-sm border-scene-frontier/50 text-scene-ink ${f.id === GOAL ? 'text-scene-wrong-ink' : ''}`}>
                {f.id}{weights ? <span className="text-scene-ink-soft text-xs"> g={f.g}</span> : null}
              </span>
            ))}
            {!shown.length && <span className="text-sm text-scene-ink-soft">empty</span>}
          </div>
        </div>
        <div className="scene-card edge-done px-4 py-3" data-scene-id="explored-panel">
          <p className="text-xs font-semibold uppercase tracking-wide text-scene-done-ink">Expanded, in order · {derived.expandedCount}</p>
          <p className="mt-1.5 font-mono text-sm text-scene-ink break-words">{state.order.join(' → ') || 'nothing yet'}</p>
        </div>
      </div>

      {state.found && (
        <div className="scene-card edge-done px-4 py-3 text-sm text-scene-ink" data-scene-id="result">
          <span className="flex items-end gap-2 mb-1"><b className="topic-num" data-testid="search-result">{weights ? derived.pathCost : derived.pathRoads}</b><span className="pb-1 text-xs font-bold uppercase tracking-wide text-scene-ink-soft">{weights ? 'path cost' : 'roads to G'}</span></span><b>{MODE_NAME[state.mode]} reached G.</b> Path <span className="font-mono">{derived.path.join(' → ')}</span>: {derived.pathRoads} roads{weights ? <>, cost <b className="font-mono">{derived.pathCost}</b></> : null}. {derived.expandedCount} expansions.
        </div>
      )}
      {state.loop && (
        <SceneError id="loop-note">LOOP: {state.lastExpanded} was expanded a second time. Without an explored set, DFS can bounce between the same states forever.</SceneError>
      )}
    </div>
  );
}

export default SearchRunScene;
