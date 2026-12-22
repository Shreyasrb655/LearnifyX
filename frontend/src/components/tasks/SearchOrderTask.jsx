import { useMemo, useState } from 'react';
import { ALGOS, expand, initState } from './logic/searchOrder.js';
import { Rules, ResetRow, panel } from './taskUi.jsx';

const RULES = {
  bfs: ['Tap a node that is on the frontier to expand it. Its children join the end of the queue.', 'Keep going until the goal has been expanded, then tap the path.'],
  dfs: ['Tap a node that is on the frontier to expand it. Its children are pushed so the first-listed child is expanded next.', 'Keep going until the goal has been expanded, then tap the path.'],
  ucs: ['Tap a node that is on the frontier to expand it. Its children join with their total cost from the start.', 'Keep going until the goal has been expanded, then tap the path.'],
};

/** Tap nodes in the order the algorithm expands them (the frontier follows YOUR taps), then tap the path. */
export default function SearchOrderTask({ spec, value, onChange, disabled }) {
  const exp = value?.expand ?? [];
  const path = value?.path ?? [];
  const [note, setNote] = useState('');
  const state = useMemo(() => exp.reduce((s, id) => expand(spec, s, id).state ?? s, initState(spec)), [spec, exp]);
  const phase = state.done ? 'path' : 'expand';
  // The path ends at the goal: later taps are ignored (Undo opens it again). It says nothing about right or wrong.
  const pathEnded = phase === 'path' && path.includes(spec.goal);
  const frontierIds = state.frontier.map((n) => n.id);
  const emit = (e, p) => onChange(e.length || p.length ? { task: 'search_order', expand: e, path: p } : undefined);
  const tap = (id) => {
    if (disabled) return;
    setNote('');
    if (phase === 'expand') {
      if (!frontierIds.includes(id)) { setNote('That node is not on the frontier yet.'); return; }
      emit([...exp, id], path);
    } else if (!pathEnded && !path.includes(id)) emit(exp, [...path, id]);
  };
  const undo = () => (path.length ? emit(exp, path.slice(0, -1)) : emit(exp.slice(0, -1), []));
  const byId = Object.fromEntries(spec.nodes.map((n) => [n.id, n]));
  const weighted = spec.edges.some((e) => e[2] != null);
  const ordered = [...state.frontier];
  if (spec.algo === 'bfs') ordered.sort((a, b) => a.seq - b.seq);
  else if (spec.algo === 'dfs') ordered.sort((a, b) => b.seq - a.seq);
  else ordered.sort((a, b) => a.cost - b.cost || a.seq - b.seq);
  return (
    <div className="space-y-4" data-task="search_order">
      <Rules title={ALGOS[spec.algo]} lines={RULES[spec.algo]} />
      <div className={`${panel} !p-2`}>
        <div className="relative mx-auto w-full max-w-md" style={{ aspectRatio: '1 / 0.85' }} data-testid="search-graph">
          <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="absolute inset-0 h-full w-full" aria-hidden="true">
            <defs><marker id="arr" markerWidth="6" markerHeight="6" refX="5" refY="3" orient="auto"><path d="M0,0 L6,3 L0,6 z" fill="#64748b" /></marker></defs>
            {spec.edges.map(([a, b, c]) => {
              const A = byId[a]; const B = byId[b];
              const dx = B.x - A.x; const dy = B.y - A.y; const len = Math.hypot(dx, dy) || 1;
              const pad = 7;
              return (
                <g key={`${a}-${b}`}>
                  <line x1={A.x + (dx / len) * pad} y1={A.y + (dy / len) * pad} x2={B.x - (dx / len) * pad} y2={B.y - (dy / len) * pad} stroke="#64748b" strokeWidth="0.8" markerEnd="url(#arr)" />
                  {c != null && <text x={(A.x + B.x) / 2} y={(A.y + B.y) / 2 - 1.5} fontSize="4.5" textAnchor="middle" fill="#0f172a" stroke="#fff" strokeWidth="1" paintOrder="stroke" fontWeight="700">{c}</text>}
                </g>
              );
            })}
          </svg>
          {spec.nodes.map((n) => {
            const isExpanded = exp.includes(n.id); const inFrontier = frontierIds.includes(n.id); const inPath = path.includes(n.id);
            return (
              <button key={n.id} type="button" onClick={() => tap(n.id)} disabled={disabled} data-node={n.id}
                aria-label={`Node ${n.id}${isExpanded ? ', expanded' : inFrontier ? ', on the frontier' : ''}`}
                className={`absolute grid h-11 w-11 -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full border-2 text-sm font-extrabold ${
                  inPath ? 'border-amber-600 bg-amber-200 text-slate-900' : isExpanded ? 'border-teal-700 bg-teal-700 text-white' : inFrontier ? 'border-teal-600 bg-white text-slate-900 ring-2 ring-teal-300' : 'border-slate-400 bg-white text-slate-700'}`}
                style={{ left: `${n.x}%`, top: `${n.y}%` }}>
                {n.id}
                {isExpanded && <span className="absolute -right-1.5 -top-1.5 grid h-5 min-w-5 place-items-center rounded-full bg-slate-900 px-1 text-[10px] text-white">{exp.indexOf(n.id) + 1}</span>}
              </button>
            );
          })}
        </div>
      </div>
      <p className="text-xs text-text-muted" data-testid="search-edges">
        Start {spec.start}, goal {spec.goal}. Edges, children tried in this order: {spec.edges.map(([a, b, c]) => `${a}→${b}${c != null ? ` (${c})` : ''}`).join(', ')}.
        {spec.algo === 'ucs' || weighted ? ' Numbers are edge costs.' : ''}
      </p>
      <div className="grid gap-3 sm:grid-cols-2">
        <div className={panel} data-testid="search-frontier">
          <p className="text-xs font-extrabold uppercase tracking-wide text-text-muted">Frontier ({spec.algo === 'bfs' ? 'front of queue first' : spec.algo === 'dfs' ? 'top of stack first' : 'cheapest first'})</p>
          <p className="mt-1 text-sm font-semibold">{ordered.length ? ordered.map((n) => (spec.algo === 'ucs' ? `${n.id} (${n.cost})` : n.id)).join(', ') : 'Empty'}</p>
        </div>
        <div className={panel} data-testid="search-expanded">
          <p className="text-xs font-extrabold uppercase tracking-wide text-text-muted">Expanded, in order</p>
          <p className="mt-1 text-sm font-semibold">{exp.length ? exp.join(', ') : 'None yet'}</p>
        </div>
      </div>
      <div className={panel} aria-live="polite" data-testid="search-phase">
        <p className="text-sm font-bold text-text-main">{phase === 'expand' ? 'Step 1: tap the nodes in the order they are expanded.' : `Step 2: tap the path from ${spec.start} to ${spec.goal}, in order.`}</p>
        {phase === 'path' && <p className="mt-1 text-sm">Path so far: {path.length ? path.join(' → ') : 'none'}</p>}
        {pathEnded && <p className="mt-1 text-sm text-text-muted" data-testid="search-path-ended">Your path has reached the goal. Use Undo to change it.</p>}
        {note && <p className="mt-1 text-sm text-amber-700">{note}</p>}
      </div>
      <ResetRow onReset={() => { setNote(''); onChange(undefined); }} onUndo={undo} disabled={disabled} hasAny={exp.length > 0 || path.length > 0} />
    </div>
  );
}
