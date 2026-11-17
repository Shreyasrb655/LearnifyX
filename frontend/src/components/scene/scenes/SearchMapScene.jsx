import { Undo2 } from 'lucide-react';
import SearchMapSvg, { Legend } from './SearchMapSvg';
import { ToolButton } from './sceneUi';
import { edgeKey } from './searchGraph';

// Problem Solving ch1 "A problem is a map": states are circles, actions are roads with a cost.
// Tap successors of a state, or build a route from S to G one road at a time.

function SearchMapScene({ state, derived, dispatch }) {
  const pathEdges = new Set(state.path.slice(1).map((n, i) => edgeKey(state.path[i], n)));
  const toneOf = (id) => {
    if (state.task === 'succ') return state.tapped.includes(id) ? 'tapped' : id === state.of ? 'current' : 'idle';
    if (id === derived.pathEnd) return 'current';
    return state.path.includes(id) ? 'explored' : 'idle';
  };
  return (
    <div className="space-y-3">
      <div className="rounded-2xl border border-scene-line bg-scene-panel p-2 sm:p-4 text-scene-ink" data-scene-id="map">
        <SearchMapSvg toneOf={toneOf} onTap={(node) => dispatch({ type: 'tapNode', node })} pathEdges={pathEdges} />
      </div>
      {state.task === 'succ' ? (
        <div className="flex flex-wrap items-center gap-3 rounded-2xl border border-scene-line bg-scene-panel px-4 py-3" data-scene-id="succ-panel">
          <span className="text-sm text-scene-ink">Successors of <b className="font-mono">{state.of}</b>:</span>
          <span className="font-mono text-sm text-scene-accent-ink">{state.tapped.length ? `{ ${state.tapped.join(', ')} }` : 'tap states on the map'}</span>
          <Legend items={[['current', 'you are here'], ['tapped', 'your picks']]} />
        </div>
      ) : (
        <div className="flex flex-wrap items-center gap-3 rounded-2xl border border-scene-line bg-scene-panel px-4 py-3" data-scene-id="path-panel">
          <span className="text-xs font-semibold uppercase tracking-wide text-scene-ink-soft">Route</span>
          <span className="font-mono text-base text-scene-ink" data-scene-id="path-text">{state.path.join(' → ')}</span>
          <span className="ml-auto text-sm text-scene-ink" data-scene-id="path-cost">
            {derived.pathRoads} road{derived.pathRoads === 1 ? '' : 's'} · cost <b className="font-mono text-lg">{derived.pathCost}</b>
          </span>
          <ToolButton id="btn-clear-path" onClick={() => dispatch({ type: 'clearPath' })} className="!px-3 !py-1.5"><Undo2 className="h-4 w-4" /> Start over</ToolButton>
        </div>
      )}
    </div>
  );
}

export default SearchMapScene;
