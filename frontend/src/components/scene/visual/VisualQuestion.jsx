import { useRef, useState } from 'react';
import { MotionConfig, motion } from 'framer-motion';
import { ArrowDown, ArrowUp, CheckSquare, GripVertical, Minus, Plus, Square } from 'lucide-react';
import { ValueSlider } from '../scenes/sceneUi';
import { sc, tint } from '../scenes/sceneColors';

// Visual test questions. Each presentation kind is an interaction over an EXISTING graded qtype, and
// reports its answer in exactly the shape backend/src/services/grading.js already grades:
//   tap_rows / join_pick -> multi     ["E1","E5"]   (tap rows; keys are the option keys)
//   clause_order         -> ordering  ["B","A",...] (drag blocks; every option key in order)
//   having_slider        -> numeric   52000         (drag the bar)
//   count_entry          -> numeric   3             (step a counter)
//   venn_region          -> mcq       "A_ONLY"      (click one region)
// The presentation never contains the answer; grading stays on the server.

function Tables({ p, tapKeys, onTap }) {
  return (
    <div className={`grid gap-4 ${p.tables.length > 1 ? 'md:grid-cols-2' : ''}`}>
      {p.tables.map((t) => {
        const tappable = t.name === p.tap_table && onTap;
        return (
          <section key={t.name} className="rounded-2xl border border-scene-line bg-scene-panel overflow-hidden" data-visual-table={t.name}>
            <header className="px-4 py-2 border-b border-scene-line flex items-center justify-between">
              <span className="font-mono font-semibold text-scene-ink">{t.name}</span>
              {tappable && <span className="text-xs text-scene-accent-ink">tap rows</span>}
            </header>
            <div className="overflow-x-auto">
              <table className="w-full text-xs sm:text-sm">
                <thead>
                  <tr className="border-b border-scene-line">
                    {tappable && <th className="w-7 sm:w-10" />}
                    {t.columns.map((c) => <th key={c} className="px-1.5 sm:px-3 py-1.5 text-left font-mono text-xs text-scene-ink-soft break-words">{c}</th>)}
                  </tr>
                </thead>
                <tbody>
                  {t.rows.map((r, i) => {
                    const on = tappable && tapKeys.includes(r.key);
                    return (
                      <tr key={r.key ?? i} data-row-key={r.key} role={tappable ? 'checkbox' : undefined} aria-checked={tappable ? on : undefined}
                        tabIndex={tappable ? 0 : undefined}
                        onClick={tappable ? () => onTap(r.key) : undefined}
                        onKeyDown={tappable ? (e) => { if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); onTap(r.key); } } : undefined}
                        className={`border-b border-scene-line/60 last:border-0 transition-colors ${tappable ? 'cursor-pointer' : ''} ${on ? 'bg-scene-accent/20' : tappable ? 'hover:bg-scene-canvas/60' : ''}`}>
                        {tappable && <td className="pl-2 sm:pl-3">{on ? <CheckSquare className="h-4 w-4 text-scene-accent-ink" /> : <Square className="h-4 w-4 text-scene-ink-soft" />}</td>}
                        {r.cells.map((c, j) => (
                          <td key={j} className={`px-1.5 sm:px-3 py-2 font-mono break-words ${c === null ? 'text-scene-frontier-ink' : 'text-scene-ink'}`}>{c === null ? 'NULL' : String(c)}</td>
                        ))}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>
        );
      })}
    </div>
  );
}

function SqlBox({ sql }) {
  if (!sql) return null;
  return <pre className="rounded-xl border border-scene-line bg-scene-canvas/70 px-4 py-3 font-mono text-[13px] sm:text-sm text-scene-ink whitespace-pre-wrap">{sql}</pre>;
}

function TapRows({ question, value = [], onChange }) {
  const p = question.presentation;
  const order = question.options.map((o) => o.key);
  const toggle = (key) => {
    const next = value.includes(key) ? value.filter((k) => k !== key) : [...value, key];
    onChange(next.length ? order.filter((k) => next.includes(k)) : undefined);
  };
  return (
    <div className="space-y-4">
      <SqlBox sql={p.sql} />
      <Tables p={p} tapKeys={value} onTap={toggle} />
      <p className="text-xs text-scene-ink-soft">{value.length} row{value.length === 1 ? '' : 's'} selected</p>
    </div>
  );
}

function ClauseOrder({ question, value, onChange }) {
  const byKey = new Map(question.options.map((o) => [o.key, o]));
  const order = value ?? question.options.map((o) => o.key);
  const [dragKey, setDragKey] = useState(null);
  const list = useRef(null);
  const move = (from, to) => {
    if (to < 0 || to >= order.length || from === to) return;
    const next = [...order];
    const [k] = next.splice(from, 1);
    next.splice(to, 0, k);
    onChange(next);
  };
  // Pointer drag: the block follows the pointer's row slot.
  const onPointerDown = (e, key) => {
    if (e.button !== 0 || e.target.closest('button')) return;
    setDragKey(key);
    e.currentTarget.setPointerCapture?.(e.pointerId);
  };
  const onPointerMove = (e) => {
    if (!dragKey || !list.current) return;
    const items = [...list.current.querySelectorAll('[data-order-key]')];
    const from = order.indexOf(dragKey);
    const to = items.findIndex((el) => {
      const r = el.getBoundingClientRect();
      return e.clientY >= r.top && e.clientY <= r.bottom;
    });
    if (to >= 0 && to !== from) move(from, to);
  };
  const end = () => setDragKey(null);
  return (
    <div className="space-y-3">
      <SqlBox sql={question.presentation.sql} />
      <p className="text-xs font-semibold uppercase tracking-wide text-scene-ink-soft">{question.presentation.top_label ?? 'First to run at the top'}</p>
      <ol ref={list} className="space-y-2" onPointerMove={onPointerMove} onPointerUp={end} onPointerCancel={end}>
        {order.map((key, i) => (
          <motion.li key={key} layout data-order-key={key} onPointerDown={(e) => onPointerDown(e, key)}
            className={`touch-none select-none flex items-center gap-3 rounded-xl border-2 px-3 py-2.5 bg-scene-panel cursor-grab active:cursor-grabbing ${dragKey === key ? 'border-scene-accent shadow-lg' : value ? 'border-scene-accent/40' : 'border-scene-line'}`}>
            <GripVertical className="h-4 w-4 text-scene-ink-soft shrink-0" />
            <span className="h-7 w-7 rounded-full grid place-items-center bg-scene-accent/20 text-scene-accent-ink text-xs font-bold shrink-0">{i + 1}</span>
            <span className="flex-1 font-mono text-sm text-scene-ink">{byKey.get(key)?.text ?? key}</span>
            <button type="button" onClick={() => move(i, i - 1)} disabled={i === 0} aria-label={`Move ${byKey.get(key)?.text} up`} className="p-1.5 rounded-lg text-scene-ink-soft hover:text-scene-ink disabled:opacity-30"><ArrowUp className="h-4 w-4" /></button>
            <button type="button" onClick={() => move(i, i + 1)} disabled={i === order.length - 1} aria-label={`Move ${byKey.get(key)?.text} down`} className="p-1.5 rounded-lg text-scene-ink-soft hover:text-scene-ink disabled:opacity-30"><ArrowDown className="h-4 w-4" /></button>
          </motion.li>
        ))}
      </ol>
      {!value && (
        <button type="button" onClick={() => onChange(order)} className="text-sm font-medium text-scene-accent-ink hover:underline">This order is my answer</button>
      )}
    </div>
  );
}

const DOT_INSET = 10; // px: dot radius (7) + ring (2) + 1

function HavingSlider({ question, value, onChange }) {
  const p = question.presentation;
  const { min, max, step } = p.slider;
  // The dot tracks share one scale that covers every dot and the slider's range (a dot may lie past
  // the slider's end, e.g. a salary above the highest threshold), inset by the dot's radius so every
  // dot, and the threshold line on the same scale, sits fully inside its track at any width.
  const all = p.groups.flatMap((g) => g.values);
  const lo = Math.min(min, ...all);
  const hi = Math.max(max, ...all);
  const pos = (v) => {
    const f = hi > lo ? Math.min(1, Math.max(0, (v - lo) / (hi - lo))) : 0.5;
    return `calc(${DOT_INSET}px + (100% - ${2 * DOT_INSET}px) * ${f})`;
  };
  // slider.format: 'k' (default, thousands as 52k), 'plain' (whole numbers) or 'percent' (0-100 as 35%).
  const fmtK = {
    plain: (v) => v.toLocaleString('en-US', { maximumFractionDigits: 2 }),
    percent: (v) => `${v.toLocaleString('en-US', { maximumFractionDigits: 1 })}%`,
  }[p.slider.format] ?? ((v) => `${(v / 1000).toLocaleString('en-US', { maximumFractionDigits: 1 })}k`);
  return (
    <div className="space-y-4">
      <SqlBox sql={p.sql} />
      <div className="rounded-2xl border border-scene-line bg-scene-panel p-4 space-y-3">
        {p.groups.map((g) => (
          <div key={g.label} className="flex items-center gap-3">
            <span className="w-24 sm:w-28 shrink-0 text-xs sm:text-sm font-semibold text-scene-ink break-words">{g.label}</span>
            <div className="relative min-w-0 flex-1 h-8 rounded-lg bg-scene-canvas" data-dot-track>
              {g.values.map((v, i) => (
                <span key={i} data-dot title={v.toLocaleString('en-US')} className="absolute top-1/2 -translate-y-1/2 -translate-x-1/2 h-3.5 w-3.5 rounded-full bg-scene-active ring-2 ring-scene-panel" style={{ left: pos(v) }} />
              ))}
              {value != null && <span className="absolute top-0 bottom-0 w-0.5 bg-scene-frontier" style={{ left: pos(value) }} />}
            </div>
          </div>
        ))}
        <p className="text-xs text-scene-ink-soft">{p.dots_note ?? "Each dot is one employee's salary."}</p>
      </div>
      <div className="rounded-2xl border border-scene-line bg-scene-panel px-4 pt-3 pb-2">
        <ValueSlider min={min} max={max} step={step} value={value ?? null} offLabel="drag to set" thumbId="visual-thumb"
          ticks={p.slider.ticks ?? []} format={fmtK} label={p.slider.label ?? 'Value'} onChange={(v) => onChange(v)} />
      </div>
    </div>
  );
}

const COUNT_MAX = 9999;

function CountEntry({ question, value, onChange }) {
  const p = question.presentation;
  const n = value ?? null;
  // Up to 9,999: some answers are amounts (a Transactions question's balance is 1,500), not just row counts.
  const set = (v) => onChange(Math.max(0, Math.min(COUNT_MAX, v)));
  return (
    <div className="space-y-4">
      <SqlBox sql={p.sql} />
      {p.tables?.length > 0 && <Tables p={p} tapKeys={[]} />}
      {/* Phase 15: on a narrow phone the label takes its own line above the stepper */}
      <div className="flex flex-wrap items-center gap-3">
        <span className="w-full sm:w-auto text-sm font-semibold text-scene-ink">{p.count_label ?? 'Rows returned:'}</span>
        <div className="flex min-w-0 items-center gap-2 sm:gap-3">
          <button type="button" aria-label="One fewer" onClick={() => set((n ?? 1) - 1)} className="scene-tool tone-topic h-11 w-11 shrink-0 !p-0 rounded-full border-2 border-scene-line grid place-items-center text-scene-ink hover:border-scene-accent/60"><Minus className="h-4 w-4" /></button>
          <input type="number" aria-label={p.count_label ?? 'Number of rows'} inputMode="numeric" min={0} max={COUNT_MAX} value={n ?? ''}
            onChange={(e) => (e.target.value === '' ? onChange(undefined) : set(Number(e.target.value)))}
            className="no-spin min-w-0 w-24 text-center rounded-xl border-2 border-scene-line bg-scene-canvas px-2 py-2 text-xl font-bold text-scene-ink focus:border-scene-accent focus:outline-none" />
          <button type="button" aria-label="One more" onClick={() => set((n ?? -1) + 1)} className="scene-tool tone-topic h-11 w-11 shrink-0 !p-0 rounded-full border-2 border-scene-line grid place-items-center text-scene-ink hover:border-scene-accent/60"><Plus className="h-4 w-4" /></button>
        </div>
      </div>
    </div>
  );
}

function VennRegion({ question, value, onChange }) {
  const p = question.presentation;
  const keys = new Set(question.options.map((o) => o.key));
  const label = (k) => question.options.find((o) => o.key === k)?.text ?? k;
  const a = p.sets.a.members ?? [];
  const b = p.sets.b.members ?? [];
  const names = {
    A_ONLY: a.filter((n) => !b.includes(n)),
    BOTH: a.filter((n) => b.includes(n)),
    B_ONLY: b.filter((n) => !a.includes(n)),
    NEITHER: p.sets.outside ?? [],
  };
  const fill = (k) => (value === k ? tint('done', 50) : tint('neutral', 12));
  const region = (k, el) => keys.has(k) && (
    <g key={k} role="radio" aria-checked={value === k} aria-label={label(k)} tabIndex={0} data-region={k} className="cursor-pointer outline-none"
      onClick={() => onChange(k)} onKeyDown={(e) => { if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); onChange(k); } }}>
      {el}
    </g>
  );
  const text = (k, x, y) => names[k].map((n, i) => (
    <text key={n} x={x} y={y + i * 20} textAnchor="middle" fontSize="15" fontWeight="600" className="fill-current text-scene-ink pointer-events-none">{n}</text>
  ));
  return (
    <div className="space-y-4">
      <SqlBox sql={p.sql} />
      <div className="rounded-2xl border border-scene-line bg-scene-panel p-3">
        <svg viewBox="0 0 480 290" className="w-full max-w-xl mx-auto">
          <defs>
            <clipPath id="vqA"><circle cx="180" cy="150" r="110" /></clipPath>
            <mask id="vqNotB"><rect width="480" height="290" fill="white" /><circle cx="300" cy="150" r="110" fill="black" /></mask>
            <mask id="vqNotA"><rect width="480" height="290" fill="white" /><circle cx="180" cy="150" r="110" fill="black" /></mask>
            <mask id="vqOutside"><rect width="480" height="290" fill="white" /><circle cx="180" cy="150" r="110" fill="black" /><circle cx="300" cy="150" r="110" fill="black" /></mask>
          </defs>
          {region('NEITHER', <rect x="4" y="4" width="472" height="282" rx="16" fill={fill('NEITHER')} mask="url(#vqOutside)" stroke={tint('neutral', 50)} />)}
          {region('A_ONLY', <circle cx="180" cy="150" r="110" fill={fill('A_ONLY')} mask="url(#vqNotB)" />)}
          {region('B_ONLY', <circle cx="300" cy="150" r="110" fill={fill('B_ONLY')} mask="url(#vqNotA)" />)}
          {region('BOTH', <circle cx="300" cy="150" r="110" clipPath="url(#vqA)" fill={fill('BOTH')} />)}
          <circle cx="180" cy="150" r="110" fill="none" stroke={sc('series-1')} strokeWidth="2.5" className="pointer-events-none" />
          <circle cx="300" cy="150" r="110" fill="none" stroke={sc('series-2')} strokeWidth="2.5" className="pointer-events-none" />
          <text x="90" y="30" fontSize="14" fontWeight="700" className="fill-current text-scene-ink pointer-events-none">A: {p.sets.a.label}</text>
          <text x="300" y="30" fontSize="14" fontWeight="700" className="fill-current text-scene-ink pointer-events-none">B: {p.sets.b.label}</text>
          {text('A_ONLY', 130, 140)}
          {text('BOTH', 240, 145)}
          {text('B_ONLY', 350, 140)}
          {text('NEITHER', 440, 265)}
        </svg>
      </div>
      <p className="text-sm text-scene-ink-soft">Selected: <span className="font-semibold text-scene-ink">{value ? label(value) : 'click a region'}</span></p>
    </div>
  );
}

const KINDS = {
  tap_rows: TapRows,
  join_pick: TapRows,
  clause_order: ClauseOrder,
  having_slider: HavingSlider,
  count_entry: CountEntry,
  venn_region: VennRegion,
};
/** null when the presentation kind is unknown (the caller falls back to the plain question). */
export default function VisualQuestion({ question, value, onChange }) {
  const Kind = KINDS[question.presentation?.kind];
  if (!Kind) return null;
  return <MotionConfig reducedMotion="user" transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}><Kind question={question} value={value} onChange={onChange} /></MotionConfig>;
}
