import { motion } from 'framer-motion';
import { EDGES, GOAL, NODES, START, edgeKey } from './searchGraph';
import { sc } from './sceneColors';

// The shared map drawing for the Search scenes. Every node is tappable and carries data-scene-id
// node-<id>; tones: idle, frontier (amber), explored (green), current (sky), tapped (violet).
// pathEdges: a Set of edgeKey(a, b) drawn bold; tags: { [node]: small label under the node }.

const TONE = {
  idle: { fill: sc('panel'), stroke: sc('neutral'), text: sc('ink') },
  frontier: { fill: sc('frontier'), stroke: sc('frontier-ink'), text: sc('ink') },
  explored: { fill: sc('done'), stroke: sc('done-ink'), text: sc('ink') },
  current: { fill: sc('active'), stroke: sc('active-ink'), text: sc('ink') },
  tapped: { fill: sc('special'), stroke: sc('special-ink'), text: '#ffffff' },
  path: { fill: sc('done-ink'), stroke: sc('done-ink'), text: '#ffffff' },
};

export default function SearchMapSvg({ toneOf, onTap, showWeights = true, pathEdges, tags = {}, label = 'Map of states and roads' }) {
  return (
    <svg viewBox="0 0 650 345" className="w-full" role="img" aria-label={label}>
      {EDGES.map(([a, b, w]) => {
        const p = NODES[a];
        const q = NODES[b];
        const on = pathEdges?.has(edgeKey(a, b));
        const mx = (p.x + q.x) / 2;
        const my = (p.y + q.y) / 2;
        return (
          <g key={edgeKey(a, b)} data-scene-id={`edge-${edgeKey(a, b)}`}>
            <line x1={p.x} y1={p.y} x2={q.x} y2={q.y} stroke={on ? sc('done') : 'currentColor'} strokeOpacity={on ? 0.95 : 0.35} strokeWidth={on ? 5 : 2} />
            {showWeights && (
              <g>
                <rect x={mx - 11} y={my - 10} width="22" height="20" rx="6" className="fill-scene-panel" stroke="currentColor" strokeOpacity="0.25" />
                <text x={mx} y={my + 5} textAnchor="middle" fontSize="13" fontWeight="700" className="fill-current">{w}</text>
              </g>
            )}
          </g>
        );
      })}
      {Object.entries(NODES).map(([id, { x, y }]) => {
        const tone = TONE[toneOf(id)] ?? TONE.idle;
        return (
          <g key={id} data-scene-id={`node-${id}`} onClick={() => onTap?.(id)} className={onTap ? 'cursor-pointer' : ''} role={onTap ? 'button' : undefined}
            aria-label={`State ${id}`} tabIndex={onTap ? 0 : undefined}
            onKeyDown={onTap ? (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onTap(id); } } : undefined}>
            {id === GOAL && <circle cx={x} cy={y} r="31" fill="none" stroke={sc('special')} strokeWidth="2" strokeDasharray="4 3" />}
            <motion.circle cx={x} cy={y} r="24" fill={tone.fill} stroke={tone.stroke} strokeWidth="3"
              animate={{ scale: toneOf(id) === 'current' ? [1, 1.12, 1] : 1 }} transition={{ duration: 0.3, ease: [0.22, 1, 0.36, 1] }} style={{ transformOrigin: `${x}px ${y}px` }} />
            <text x={x} y={y + 6} textAnchor="middle" fontSize="18" fontWeight="800" fill={tone.text} className="pointer-events-none">{id}</text>
            {id === START && <text x={x} y={y - 32} textAnchor="middle" fontSize="11" fontWeight="700" className="fill-current pointer-events-none" opacity="0.7">start</text>}
            {id === GOAL && <text x={x} y={y - 37} textAnchor="middle" fontSize="11" fontWeight="700" fill={sc('special-ink')} className="pointer-events-none">goal</text>}
            {tags[id] != null && (
              <text x={x} y={y + 42} textAnchor="middle" fontSize="12" fontWeight="700" fill={sc('frontier-ink')} className="pointer-events-none">{tags[id]}</text>
            )}
          </g>
        );
      })}
    </svg>
  );
}

export function Legend({ items }) {
  const dot = { frontier: 'bg-scene-frontier', explored: 'bg-scene-done', current: 'bg-scene-active', tapped: 'bg-scene-special', idle: 'bg-scene-panel border-2 border-scene-neutral', path: 'bg-scene-done-ink' };
  return (
    <div className="flex flex-wrap gap-3 text-sm font-semibold text-scene-ink">
      {items.map(([k, label]) => (
        <span key={k} className="inline-flex items-center gap-1.5"><span className={`h-3.5 w-3.5 rounded-full ${dot[k]}`} /> {label}</span>
      ))}
    </div>
  );
}
