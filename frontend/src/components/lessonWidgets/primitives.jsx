import { motion } from 'framer-motion';

const ROW_TONES = {
  dim: 'opacity-40',
  bad: 'bg-red-500/10',
  good: 'bg-positive/10',
  hi: 'bg-sage-accent/15',
};
const CELL_TONES = {
  bad: 'text-red-400 font-semibold',
  good: 'text-positive font-semibold',
  hi: 'text-accent-ink font-semibold',
};

/**
 * A small table with live highlighting.
 * columns: [{ key, label, render?(row), numeric? }]; rowTone(row) and cellTone(row, key) return
 * 'dim' | 'bad' | 'good' | 'hi' | undefined. onCellClick(row, key) makes cells clickable where cellClickable allows.
 */
export function TableView({ caption, columns, rows, rowKey, rowTone, cellTone, onCellClick, cellClickable }) {
  return (
    <div className="min-w-0">
      {caption && <p className="text-xs font-semibold uppercase tracking-wide text-text-muted mb-1.5">{caption}</p>}
      <div className="overflow-x-auto rounded-xl border border-card-border">
        <table className="w-full text-sm">
          <thead>
            <tr className="bg-app-bg text-text-muted">
              {columns.map((c) => (
                <th key={c.key} scope="col" className={`px-3 py-2 font-medium whitespace-nowrap ${c.numeric ? 'text-right' : 'text-left'}`}>{c.label}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <motion.tr key={rowKey(row)} layout="position"
                className={`border-t border-card-border transition-colors duration-300 ${ROW_TONES[rowTone?.(row)] ?? ''}`}>
                {columns.map((c) => {
                  const clickable = onCellClick && (cellClickable?.(row, c.key) ?? true);
                  const content = c.render ? c.render(row) : row[c.key];
                  return (
                    <td key={c.key} className={`px-3 py-2 text-text-main ${c.numeric ? 'text-right tabular-nums' : ''} ${CELL_TONES[cellTone?.(row, c.key)] ?? ''}`}>
                      {clickable ? (
                        <button type="button" onClick={() => onCellClick(row, c.key)} className="underline decoration-dotted underline-offset-4 hover:text-accent-ink">
                          {content}
                        </button>
                      ) : content}
                    </td>
                  );
                })}
              </motion.tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

/** The row of controls above a widget's visual. */
export function ControlRow({ children }) {
  return <div className="flex flex-wrap items-end gap-x-6 gap-y-3 mb-4">{children}</div>;
}

export function Slider({ label, value, min, max, step, onChange, format = String, disabled = false }) {
  return (
    <label className={`flex-1 min-w-[12rem] text-sm ${disabled ? 'opacity-40' : ''}`}>
      <span className="flex justify-between gap-3 text-text-muted mb-1">
        {label} <span className="font-semibold text-text-main tabular-nums">{format(value)}</span>
      </span>
      <input type="range" min={min} max={max} step={step} value={value} disabled={disabled} aria-label={label}
        onChange={(e) => onChange(Number(e.target.value))} className="w-full accent-[var(--color-sage-accent)]" />
    </label>
  );
}

export function Toggle({ label, checked, onChange, disabled = false }) {
  return (
    <button type="button" role="switch" aria-checked={checked} disabled={disabled} onClick={() => onChange(!checked)}
      className={`inline-flex items-center gap-2 text-sm font-medium disabled:opacity-40 ${checked ? 'text-text-main' : 'text-text-muted'}`}>
      <span className={`relative inline-block h-5 w-9 rounded-full transition-colors ${checked ? 'bg-sage-accent' : 'bg-card-border'}`}>
        <span className={`absolute top-0.5 left-0.5 h-4 w-4 rounded-full bg-white transition-transform ${checked ? 'translate-x-4' : ''}`} />
      </span>
      {label}
    </button>
  );
}

export function ActionButton({ children, onClick, disabled = false, primary = false }) {
  return (
    <button type="button" onClick={onClick} disabled={disabled}
      className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-full text-sm font-medium disabled:opacity-40 ${
        primary ? 'bg-sage-accent text-btn-primary-text hover:bg-sage-accent/90' : 'border border-card-border text-text-main hover:border-sage-accent/50'}`}>
      {children}
    </button>
  );
}

const NODE_TONES = {
  default: 'fill-app-bg stroke-card-border',
  hi: 'fill-sage-accent/20 stroke-sage-accent',
  good: 'fill-positive/15 stroke-positive',
  bad: 'fill-red-500/15 stroke-red-400',
  dim: 'fill-app-bg stroke-card-border opacity-50',
};

/**
 * Nodes and edges as SVG. nodes: [{ id, x, y, label, tone?, w?, h? }] in viewBox units (w set = a box,
 * else a circle). edges: [{ from, to, label?, tone? }].
 */
export function GraphCanvas({ nodes, edges, width = 480, height = 200, title }) {
  const at = Object.fromEntries(nodes.map((n) => [n.id, n]));
  return (
    <svg viewBox={`0 0 ${width} ${height}`} role="img" aria-label={title} className="w-full max-h-72">
      {edges.map((e) => {
        const a = at[e.from];
        const b = at[e.to];
        return (
          <g key={`${e.from}-${e.to}`}>
            <line x1={a.x} y1={a.y} x2={b.x} y2={b.y} strokeWidth={e.tone === 'hi' ? 3 : 2}
              className={e.tone === 'hi' ? 'stroke-sage-accent' : 'stroke-card-border'} />
            {e.label && (
              <text x={(a.x + b.x) / 2} y={(a.y + b.y) / 2 - 7} textAnchor="middle" fontSize="12" className="fill-text-muted">{e.label}</text>
            )}
          </g>
        );
      })}
      {nodes.map((n) => (
        <g key={n.id}>
          {/* An opaque base, so edges stop at the node even when its tone is see-through. */}
          {n.w ? (
            <>
              <rect x={n.x - n.w / 2} y={n.y - (n.h ?? 40) / 2} width={n.w} height={n.h ?? 40} rx="10" className="fill-card-bg" />
              <rect x={n.x - n.w / 2} y={n.y - (n.h ?? 40) / 2} width={n.w} height={n.h ?? 40} rx="10" strokeWidth="2"
                className={`transition-colors duration-300 ${NODE_TONES[n.tone ?? 'default']}`} />
            </>
          ) : (
            <>
              <circle cx={n.x} cy={n.y} r="20" className="fill-card-bg" />
              <circle cx={n.x} cy={n.y} r="20" strokeWidth="2" className={`transition-colors duration-300 ${NODE_TONES[n.tone ?? 'default']}`} />
            </>
          )}
          <text x={n.x} y={n.y + 5} textAnchor="middle" fontSize="14" fontWeight="600" className="fill-text-main">{n.label}</text>
        </g>
      ))}
    </svg>
  );
}
