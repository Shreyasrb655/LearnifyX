import { useCallback, useRef } from 'react';

// Small building blocks shared by the SQL scenes. Anything Steve may point at carries data-scene-id.

/** A query shown as code, one clause per line; each line can carry its own scene id and state. */
export function QueryCard({ lines, title = 'SQL', className = '' }) {
  return (
    <div className={`rounded-xl border border-card-border bg-app-bg/70 px-4 py-3 font-mono text-[13px] sm:text-sm leading-6 ${className}`}>
      <p className="text-[10px] font-sans font-semibold uppercase tracking-wider text-text-muted mb-1">{title}</p>
      {lines.map((l) => (
        <div key={l.id ?? l.text} data-scene-id={l.id}
          className={`rounded px-1 -mx-1 transition-colors ${l.active ? 'bg-sage-accent/20 text-text-main' : l.dim ? 'text-text-muted/60' : 'text-text-main'} ${l.error ? 'bg-red-500/15 text-red-400' : ''}`}>
          {l.text}
        </div>
      ))}
    </div>
  );
}

export function ToolButton({ id, active, onClick, children, disabled, tone = 'default', className = '' }) {
  const tones = {
    default: active ? 'border-sage-accent bg-sage-accent/15 text-text-main' : 'border-card-border text-text-main hover:border-sage-accent/60',
    warn: 'border-amber-400/50 text-text-main hover:bg-amber-400/10',
  };
  return (
    <button type="button" data-scene-id={id} onClick={onClick} disabled={disabled} aria-pressed={active}
      className={`inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-full border-2 text-sm font-semibold transition-colors disabled:opacity-40 ${tones[tone]} ${className}`}>
      {children}
    </button>
  );
}

/**
 * A slider drawn by hand so Steve can point at its thumb and ticks (data-scene-id thumbId /
 * `${tickPrefix}${value}`). onChange(value) fires while dragging; keyboard arrows step it.
 */
export function ValueSlider({ min, max, step, value, onChange, thumbId, tickPrefix, ticks = [], format = String, label, disabled, offLabel }) {
  const track = useRef(null);
  const dragging = useRef(false);
  const shown = value ?? min;
  const pct = ((shown - min) / (max - min)) * 100;

  const fromX = useCallback((clientX) => {
    const r = track.current.getBoundingClientRect();
    const t = Math.min(1, Math.max(0, (clientX - r.left) / r.width));
    return Math.round((min + t * (max - min)) / step) * step;
  }, [min, max, step]);

  const down = (e) => {
    if (disabled) return;
    dragging.current = true;
    e.currentTarget.setPointerCapture?.(e.pointerId);
    const v = fromX(e.clientX);
    if (v !== value) onChange(v);
  };
  const move = (e) => {
    if (!dragging.current) return;
    const v = fromX(e.clientX);
    if (v !== value) onChange(v);
  };
  const up = () => { dragging.current = false; };
  const key = (e) => {
    const d = { ArrowRight: step, ArrowUp: step, ArrowLeft: -step, ArrowDown: -step, PageUp: step * 5, PageDown: -step * 5 }[e.key];
    if (d === undefined || disabled) return;
    e.preventDefault();
    onChange(Math.min(max, Math.max(min, shown + d)));
  };

  return (
    <div className={`select-none ${disabled ? 'opacity-50' : ''}`}>
      {label && <div className="flex justify-between text-xs font-semibold text-text-muted mb-1"><span>{label}</span><span className="font-mono text-text-main">{value == null ? offLabel ?? '-' : format(value)}</span></div>}
      <div ref={track} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}
        className="relative h-10 cursor-pointer touch-none">
        <div className="absolute left-0 right-0 top-1/2 -translate-y-1/2 h-2 rounded-full bg-card-border" />
        <div className="absolute left-0 top-1/2 -translate-y-1/2 h-2 rounded-full bg-sage-accent/60" style={{ width: `${value == null ? 0 : pct}%` }} />
        {ticks.map((t) => (
          <div key={t} data-scene-id={tickPrefix ? `${tickPrefix}${t}` : undefined}
            className="absolute top-1/2 -translate-y-1/2 -translate-x-1/2 h-4 w-px bg-text-muted/50"
            style={{ left: `${((t - min) / (max - min)) * 100}%` }} />
        ))}
        <div data-scene-id={thumbId} role="slider" tabIndex={disabled ? -1 : 0} aria-label={label} aria-valuemin={min} aria-valuemax={max}
          aria-valuenow={shown} aria-valuetext={value == null ? offLabel : format(shown)} onKeyDown={key}
          className={`absolute top-1/2 -translate-y-1/2 -translate-x-1/2 h-7 w-7 rounded-full border-4 shadow-md transition-[left] duration-75 ${value == null ? 'border-card-border bg-app-bg' : 'border-sage-accent bg-card-bg'} focus:outline-none focus-visible:ring-2 focus-visible:ring-sage-accent`}
          style={{ left: `${pct}%` }} />
      </div>
      {ticks.length > 0 && (
        <div className="relative h-4 text-[10px] text-text-muted font-mono">
          {ticks.map((t) => (
            <span key={t} className="absolute -translate-x-1/2" style={{ left: `${((t - min) / (max - min)) * 100}%` }}>{format(t)}</span>
          ))}
        </div>
      )}
    </div>
  );
}

/** Message shown inside a scene for an error the student triggered on purpose (twists). */
export function SceneError({ id, children }) {
  return (
    <div data-scene-id={id} role="status" className="rounded-xl border border-red-400/40 bg-red-500/10 px-4 py-2.5 text-sm text-red-400 font-mono">
      {children}
    </div>
  );
}
