import { useMemo } from 'react';
import { ArrowUp, CornerUpLeft, CornerUpRight, Sparkles } from 'lucide-react';
import { MAX_STEPS, PROGRAM_TEXT, initWorld, isDone, stepWorld } from './logic/agentRun.js';
import { Rules, ResetRow, btn, panel } from './taskUi.jsx';

const ROT = { N: 0, E: 90, S: 180, W: 270 };
const LABEL = { Forward: 'Forward', TurnLeft: 'Turn left', TurnRight: 'Turn right', Suck: 'Suck' };
const ICON = { Forward: ArrowUp, TurnLeft: CornerUpLeft, TurnRight: CornerUpRight, Suck: Sparkles };

/** Press the action the robot takes at each step. The world follows YOUR actions; nothing says if a step is right. */
export default function AgentRunTask({ spec, value, onChange, disabled }) {
  const actions = value?.actions ?? [];
  const world = useMemo(() => actions.reduce((w, a) => stepWorld(spec, w, a), initWorld(spec)), [spec, actions]);
  const done = isDone(world) || actions.length >= MAX_STEPS;
  const push = (a) => { if (!done && !disabled) onChange({ task: 'agent_run', actions: [...actions, a] }); };
  const undo = () => onChange(actions.length > 1 ? { task: 'agent_run', actions: actions.slice(0, -1) } : undefined);
  const cell = 64; const gap = 4;
  const W = spec.w * (cell + gap) + gap; const H = spec.h * (cell + gap) + gap;
  return (
    <div className="space-y-4" data-task="agent_run">
      <Rules lines={PROGRAM_TEXT[spec.program]} />
      <div className={`${panel} flex justify-center overflow-x-auto`}>
        <svg viewBox={`0 0 ${W} ${H}`} width={Math.min(W, 340)} role="img" aria-label="The robot's room">
          {Array.from({ length: spec.h }).flatMap((_, y) => Array.from({ length: spec.w }).map((__, x) => {
            const wall = spec.walls.some(([a, b]) => a === x && b === y);
            const dirty = world.dirt.includes(`${x},${y}`);
            const px = gap + x * (cell + gap); const py = gap + y * (cell + gap);
            return (
              <g key={`${x}-${y}`}>
                <rect x={px} y={py} width={cell} height={cell} rx="8" fill={wall ? '#475569' : '#f1f5f9'} stroke="#cbd5e1" />
                {wall && <text x={px + cell / 2} y={py + cell / 2 + 4} textAnchor="middle" fontSize="12" fill="#e2e8f0">wall</text>}
                {dirty && <g fill="#a16207"><circle cx={px + 18} cy={py + 46} r="5" /><circle cx={px + 34} cy={py + 50} r="4" /><circle cx={px + 46} cy={py + 42} r="5" /></g>}
              </g>
            );
          }))}
          <g transform={`translate(${gap + world.x * (cell + gap) + cell / 2} ${gap + world.y * (cell + gap) + cell / 2 - 6}) rotate(${ROT[world.dir]})`} data-testid="robot">
            <polygon points="0,-16 13,12 -13,12" fill="#0f766e" stroke="#134e4a" strokeWidth="2" />
          </g>
        </svg>
      </div>
      <p className="text-sm text-text-muted" aria-live="polite">
        {isDone(world) ? 'No dirt is left: the task is complete.' : `Dirty squares left: ${world.dirt.length}. The robot faces ${{ N: 'north (up)', E: 'east (right)', S: 'south (down)', W: 'west (left)' }[world.dir]}.`}
      </p>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4" role="group" aria-label="Robot actions">
        {Object.keys(LABEL).map((a) => {
          const Icon = ICON[a];
          return <button key={a} type="button" disabled={done || disabled} onClick={() => push(a)} className={btn} data-action={a}><Icon className="h-4 w-4" aria-hidden="true" /> {LABEL[a]}</button>;
        })}
      </div>
      <div className={panel} data-testid="agent-steps">
        <p className="text-xs font-extrabold uppercase tracking-wide text-text-muted">Your steps ({actions.length})</p>
        <ol className="mt-1 flex flex-wrap gap-1.5 text-sm">
          {actions.length === 0 && <li className="text-text-muted">Press an action to start.</li>}
          {actions.map((a, i) => <li key={i} className="rounded-lg bg-card-bg px-2 py-1 font-semibold">{i + 1}. {LABEL[a]}</li>)}
        </ol>
      </div>
      <ResetRow onReset={() => onChange(undefined)} onUndo={undo} disabled={disabled} hasAny={actions.length > 0} />
    </div>
  );
}
