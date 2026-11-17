import { useRef, useState } from 'react';
import { BrickWall, Flag, MousePointer2, Trash2 } from 'lucide-react';
import { ToolButton } from './sceneUi';
import { H, MUD_COST, W, hOf, key } from './InformedGridScene.logic';

// Informed Search: a grid where A* repaths live. Drag the goal (G) anywhere; with the Walls tool,
// tap or drag across cells to draw walls. Hover any cell to read f = g + h; tap it to pin it.
// config: { goal, walls, mud, flag, allowGreedy, allowOver }

const H_LABEL = { manhattan: 'h = Manhattan', zero: 'h = 0', over: 'h = 3 × distance' };

function InformedGridScene({ state, derived, dispatch, config }) {
  const [hover, setHover] = useState(null);
  const drag = useRef(null); // { what: 'goal' | 'wall', on }
  const path = new Set(derived.path);
  const explored = new Set(derived.explored);
  const shown = hover ?? state.inspected;

  const cellAt = (x, y) => document.elementFromPoint(x, y)?.closest('[data-cell]')?.dataset.cell ?? null;
  const onDown = (e, c) => {
    if (e.button !== 0) return;
    if (c === state.goal) {
      drag.current = { what: 'goal' };
    } else if (state.tool === 'wall') {
      const on = !state.walls.includes(c);
      drag.current = { what: 'wall', on, last: c };
      dispatch({ type: 'toggleWall', cell: c, on });
    } else {
      dispatch({ type: 'inspect', cell: c });
      return;
    }
    e.currentTarget.releasePointerCapture?.(e.pointerId);
    const move = (ev) => {
      const d = drag.current;
      const at = cellAt(ev.clientX, ev.clientY);
      if (!d || !at) return;
      setHover(at);
      if (d.what === 'goal' && at !== state.goal) dispatch({ type: 'moveGoal', cell: at, live: true });
      if (d.what === 'wall' && at !== d.last) {
        d.last = at;
        dispatch({ type: 'toggleWall', cell: at, on: d.on, live: true });
      }
    };
    const up = () => {
      drag.current = null;
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
  };
  // Hover only shows f = g + h; a tap is what counts as inspecting a cell.
  const onEnter = (c) => setHover(c);

  const g = shown ? derived.gOf[shown] : undefined;
  const hShown = shown ? hOf(state, shown) : null;
  const f = g === undefined || hShown == null ? null : state.algo === 'greedy' ? hShown : g + hShown;

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <ToolButton id="tool-inspect" active={state.tool === 'inspect'} onClick={() => dispatch({ type: 'setTool', tool: 'inspect' })}><MousePointer2 className="h-4 w-4" /> Inspect</ToolButton>
        <ToolButton id="tool-wall" active={state.tool === 'wall'} onClick={() => dispatch({ type: 'setTool', tool: 'wall' })}><BrickWall className="h-4 w-4" /> Walls</ToolButton>
        <ToolButton id="btn-clear-walls" onClick={() => dispatch({ type: 'clearWalls' })} className="!px-3"><Trash2 className="h-4 w-4" /></ToolButton>
        <span className="mx-1 h-6 w-px bg-scene-line" />
        {['manhattan', 'zero', ...(config.allowOver ? ['over'] : [])].map((h) => (
          <ToolButton key={h} id={`h-${h}`} active={state.algo === 'astar' && state.h === h} tone={h === 'over' ? 'warn' : 'default'} onClick={() => dispatch({ type: 'setH', h })}>{H_LABEL[h]}</ToolButton>
        ))}
        {config.allowGreedy && (
          <ToolButton id="algo-greedy" active={state.algo === 'greedy'} onClick={() => dispatch({ type: 'setAlgo', algo: state.algo === 'greedy' ? 'astar' : 'greedy' })}>Greedy (f = h)</ToolButton>
        )}
        {config.allowGreedy && state.algo === 'greedy' && (
          <ToolButton id="algo-astar" onClick={() => dispatch({ type: 'setAlgo', algo: 'astar' })}>Back to A*</ToolButton>
        )}
      </div>

      <div className="rounded-2xl border border-scene-line bg-scene-panel p-2 sm:p-3" data-scene-id="grid" onPointerLeave={() => setHover(null)}>
        <div className="grid gap-[3px] select-none touch-none mx-auto max-w-[640px]" style={{ gridTemplateColumns: `repeat(${W}, minmax(0, 1fr))` }}>
          {Array.from({ length: H }, (_, y) => Array.from({ length: W }, (__, x) => {
            const c = key(x, y);
            const wall = state.walls.includes(c);
            const mud = state.mud.includes(c);
            const isStart = c === state.start;
            const isGoal = c === state.goal;
            const isFlag = c === state.flag && !isGoal;
            const onPath = path.has(c);
            const cls = wall ? 'bg-scene-neutral-deep/80 border-scene-neutral'
              : onPath ? 'bg-scene-done/45 border-scene-done'
                : mud ? 'bg-scene-sand border-scene-sand-line/70'
                  : explored.has(c) ? 'bg-scene-active-fill border-scene-active/30'
                    : 'bg-scene-canvas border-scene-line';
            return (
              <div key={c} data-cell={c} data-scene-id={isGoal ? 'cell-goal' : isFlag ? 'cell-flag' : `cell-${x}-${y}`}
                onPointerDown={(e) => onDown(e, c)} onPointerEnter={() => onEnter(c)}
                className={`relative aspect-square rounded-md border text-[10px] sm:text-xs font-bold grid place-items-center ${cls} ${isGoal ? 'cursor-grab' : state.tool === 'wall' ? 'cursor-crosshair' : 'cursor-pointer'} ${shown === c ? 'ring-2 ring-scene-frontier' : ''}`}>
                {isStart && <span className="text-scene-active-ink text-sm sm:text-base">S</span>}
                {isGoal && <span className="absolute inset-0.5 rounded border-2 border-scene-special bg-scene-special-fill grid place-items-center text-sm sm:text-base text-scene-special-ink">G</span>}
                {isFlag && <Flag className="h-4 w-4 text-scene-wrong-ink" />}
                {mud && !isGoal && !onPath && <span className="text-[9px] text-scene-frontier-ink/70">{MUD_COST}</span>}
                {mud && onPath && !isGoal && <span className="text-[9px] text-scene-frontier-ink">{MUD_COST}</span>}
              </div>
            );
          }))}
        </div>
      </div>

      <div className="grid gap-3 sm:grid-cols-[1.2fr_1fr]">
        <div className="rounded-2xl border border-scene-frontier/40 bg-scene-frontier/5 px-4 py-3" data-scene-id="fgh-panel">
          <p className="text-xs font-semibold uppercase tracking-wide text-scene-frontier-ink">Hovered cell {shown ? `(${shown})` : ''}</p>
          {shown ? (
            <p className="mt-1 font-mono text-lg text-scene-ink" data-testid="fgh">
              {state.algo === 'greedy'
                ? <>f = h = <b>{hShown}</b>{g !== undefined ? <span className="text-scene-ink-soft text-sm"> (g = {g} ignored)</span> : null}</>
                : <>f = g + h = {g === undefined ? '?' : g} + {hShown} = <b>{f ?? '?'}</b></>}
              {state.mud.includes(shown) && <span className="ml-2 text-xs text-scene-frontier-ink">mud: a step here costs {MUD_COST}</span>}
            </p>
          ) : <p className="mt-1 text-sm text-scene-ink-soft">Hover or tap a cell to read f = g + h.</p>}
          {shown && g === undefined && !state.walls.includes(shown) && <p className="text-xs text-scene-ink-soft">Never reached by this search, so it has no g yet.</p>}
        </div>
        <div className="rounded-2xl border border-scene-done/30 bg-scene-done/5 px-4 py-3 text-sm text-scene-ink" data-scene-id="stats">
          <p className="text-xs font-semibold uppercase tracking-wide text-scene-done-ink">{state.algo === 'greedy' ? 'Greedy best-first' : `A* · ${H_LABEL[state.h]}`}</p>
          {derived.pathFound
            ? <p className="mt-1">Path cost <b className="font-mono text-lg" data-testid="path-cost">{derived.pathCost}</b> · explored <b className="font-mono text-lg">{derived.exploredCount}</b> cells</p>
            : <p className="mt-1 text-scene-wrong-ink">No path: the goal is walled off.</p>}
        </div>
      </div>
    </div>
  );
}

export default InformedGridScene;
