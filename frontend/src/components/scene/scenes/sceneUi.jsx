import { useCallback, useRef } from 'react';

// Small building blocks shared by the SQL scenes. Anything Steve may point at carries data-scene-id.

/** A query shown as code, one clause per line; each line can carry its own scene id and state. */
export function QueryCard({ lines, title = 'SQL', className = '' }) {
  return (
    <div className={`rounded-xl border border-scene-line bg-scene-canvas/70 px-4 py-3 font-mono text-[13px] sm:text-sm leading-6 ${className}`}>
      <p className="text-[10px] font-sans font-semibold uppercase tracking-wider text-scene-ink-soft mb-1">{title}</p>
      {lines.map((l) => (
        <div key={l.id ?? l.text} data-scene-id={l.id}
          className={`rounded px-1 -mx-1 transition-colors ${l.active ? 'bg-scene-accent/20 text-scene-ink' : l.dim ? 'text-scene-ink-soft' : 'text-scene-ink'} ${l.error ? 'bg-scene-wrong-fill text-scene-wrong-ink' : ''}`}>
          {l.text}
        </div>
      ))}
    </div>
  );
}

// scene-tool + tone-<colour>: in a .scene-vibrant lesson this becomes a chunky toggle (sceneTheme.css):
// white with a coloured border when off, a solid fill when aria-pressed. color picks the hue.
export function ToolButton({ id, active, onClick, children, disabled, tone = 'default', color, className = '' }) {
  const tones = {
    default: active ? 'border-scene-accent bg-scene-accent/15 text-scene-ink' : 'border-scene-line text-scene-ink hover:border-scene-accent/60',
    warn: 'border-scene-frontier/50 text-scene-ink hover:bg-scene-frontier/10',
  };
  return (
    <button type="button" data-scene-id={id} onClick={onClick} disabled={disabled} aria-pressed={active}
      className={`scene-tool tone-${color ?? (tone === 'warn' ? 'amber' : 'sky')} inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-full border-2 text-sm font-semibold transition-colors disabled:opacity-40 ${tones[tone]} ${className}`}>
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
      {label && <div className="flex justify-between text-xs font-semibold text-scene-ink-soft mb-1"><span>{label}</span><span className="font-mono text-scene-ink">{value == null ? offLabel ?? '-' : format(value)}</span></div>}
      <div ref={track} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}
        className="relative h-10 cursor-pointer touch-none">
        <div className="absolute left-0 right-0 top-1/2 -translate-y-1/2 h-2 rounded-full bg-scene-line" />
        <div className="slider-fill absolute left-0 top-1/2 -translate-y-1/2 h-2 rounded-full bg-scene-accent/60" style={{ width: `${value == null ? 0 : pct}%` }} />
        {ticks.map((t) => (
          <div key={t} data-scene-id={tickPrefix ? `${tickPrefix}${t}` : undefined}
            className="absolute top-1/2 -translate-y-1/2 -translate-x-1/2 h-4 w-px bg-scene-ink-soft/50"
            style={{ left: `${((t - min) / (max - min)) * 100}%` }} />
        ))}
        <div data-scene-id={thumbId} role="slider" tabIndex={disabled ? -1 : 0} aria-label={label} aria-valuemin={min} aria-valuemax={max}
          aria-valuenow={shown} aria-valuetext={value == null ? offLabel : format(shown)} onKeyDown={key}
          className={`slider-thumb absolute top-1/2 -translate-y-1/2 -translate-x-1/2 h-7 w-7 rounded-full border-4 shadow-md transition-[left] duration-75 ${value == null ? 'border-scene-line bg-scene-canvas' : 'border-scene-accent bg-scene-panel'} focus:outline-none focus-visible:ring-2 focus-visible:ring-scene-accent`}
          style={{ left: `${pct}%` }} />
      </div>
      {ticks.length > 0 && (
        <div className="relative h-4 text-[10px] text-scene-ink-soft font-mono">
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
    <div data-scene-id={id} role="status" className="rounded-xl border border-scene-wrong/40 bg-scene-wrong/10 px-4 py-2.5 text-sm text-scene-wrong-ink font-mono">
      {children}
    </div>
  );
}
