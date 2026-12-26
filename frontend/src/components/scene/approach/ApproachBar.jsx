import { useEffect, useRef, useState } from 'react';
import { ArrowLeft, Check, ChevronDown, Compass, GraduationCap, BookOpen, Swords, Zap, Star } from 'lucide-react';
import { APPROACH_META, VARIANT_META } from './approachPlan';

// Phase 11 lesson header row: which approach this lesson uses and why (the selector's reason, in
// words), Steve's role in it, and a switcher. Switching is always allowed; the rules' pick stays
// marked as "recommended".

const APPROACH_ICON = { worked_example: GraduationCap, discovery: Compass, problem_first: Swords, story: BookOpen, recap_drill: Zap };

export default function ApproachBar({ personal, current }) {
  const [open, setOpen] = useState(false);
  const ref = useRef(null);
  // Narrow screens: the reason shows 2 lines, with "Why?" to read the rest.
  const reasonRef = useRef(null);
  const [expanded, setExpanded] = useState(false);
  const [clamped, setClamped] = useState(false);
  const { choice, recommended, available = [], onSwitch, revision, onRevision, busy, help = null } = personal;
  const base = APPROACH_META[current] ?? APPROACH_META.discovery;
  // personalise-fixes 1: a variant (guided worked examples) has its own label and blurb.
  const variant = current === 'worked_example' ? choice?.variant ?? null : null;
  const meta = variant && VARIANT_META[variant] ? { ...base, ...VARIANT_META[variant] } : base;
  const Icon = APPROACH_ICON[current] ?? Compass;

  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e) => { if (e.key === 'Escape') setOpen(false); };
    const onDown = (e) => { if (!ref.current?.contains(e.target)) setOpen(false); };
    window.addEventListener('keydown', onKey);
    document.addEventListener('pointerdown', onDown, true);
    return () => {
      window.removeEventListener('keydown', onKey);
      document.removeEventListener('pointerdown', onDown, true);
    };
  }, [open]);

  // The reason reads "<Label>: <why>"; the label is already on the chip.
  const reason = choice?.reason ?? '';
  const why = reason.startsWith(`${meta.label}:`) ? reason.slice(meta.label.length + 1).trim() : reason;

  useEffect(() => {
    const el = reasonRef.current;
    if (!el) return undefined;
    const measure = () => setClamped(el.scrollHeight > el.clientHeight + 1);
    measure();
    const ro = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(measure);
    ro?.observe(el);
    return () => ro?.disconnect();
  }, [why, expanded]);

  return (
    <div className="flex flex-wrap items-start gap-x-3 gap-y-1.5 border-b border-scene-line/70 px-3 py-2.5 sm:px-5" data-testid="approach-bar" data-approach={current} data-variant={variant ?? ''} data-source={choice?.source ?? 'none'}>
      <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-scene-accent px-3 py-1 text-sm font-extrabold text-scene-on-accent" data-testid="approach-chip">
        <Icon className="h-4 w-4" /> {meta.label}
      </span>
      <div className="min-w-0 flex-1 basis-56">
        <p ref={reasonRef} id="approach-reason" className={`text-sm leading-snug text-scene-ink ${expanded ? '' : 'max-sm:line-clamp-2'}`} data-testid="approach-reason">
          <span className="font-semibold">{why ? `${why.charAt(0).toUpperCase()}${why.slice(1)}.` : meta.blurb}</span>
          <span className="text-scene-ink-soft"> Steve is your {meta.role}.</span>
        </p>
        {(clamped || expanded) && (
          <button type="button" onClick={() => setExpanded((x) => !x)} aria-expanded={expanded} aria-controls="approach-reason" data-testid="approach-why"
            className="sm:hidden mt-0.5 text-xs font-bold text-scene-accent-ink underline underline-offset-2">
            {expanded ? 'Show less' : 'Why?'}
          </button>
        )}
      </div>
      {help && ( // P3-01: a visit to one idea, taught another way: back to the approach, chapter and step the student left
        <button type="button" onClick={help.back} data-testid="help-back"
          className="scene-tool tone-topic inline-flex shrink-0 items-center gap-1 rounded-full border-2 border-scene-accent px-3 py-1 text-sm font-bold text-scene-accent-ink">
          <ArrowLeft className="h-4 w-4" /> Back to your lesson
        </button>
      )}
      <div className="relative shrink-0" ref={ref}>
        <button type="button" onClick={() => setOpen((o) => !o)} aria-expanded={open} aria-haspopup="menu" data-testid="approach-switch" disabled={busy}
          className="scene-tool tone-topic inline-flex items-center gap-1 rounded-full border-2 border-scene-line px-3 py-1 text-sm font-semibold text-scene-ink disabled:opacity-50">
          {busy ? 'Switching…' : 'Change approach'} <ChevronDown className="h-4 w-4" />
        </button>
        {open && (
          // Below sm the menu is a sheet fixed near the top, above Steve's docked bar (z-50), with all
          // five options in view; from sm up it drops down from the button.
          <>
          <button type="button" aria-label="Close the approach menu" onClick={() => setOpen(false)} className="sm:hidden fixed inset-0 z-[69] bg-scene-scrim/40" />
          <div role="menu" data-testid="approach-menu"
            className="fixed inset-x-3 top-16 z-[70] max-h-[calc(100dvh-5rem)] overflow-y-auto sm:absolute sm:inset-x-auto sm:top-auto sm:right-0 sm:z-50 sm:mt-1 sm:w-80 sm:max-h-none sm:overflow-visible rounded-xl border border-scene-line bg-scene-panel p-1 shadow-xl">
            {available.map((a) => {
              const m = APPROACH_META[a.approach];
              const I = APPROACH_ICON[a.approach];
              const here = a.approach === current;
              const rec = recommended?.approach === a.approach;
              return (
                <button key={a.approach} type="button" role="menuitemradio" aria-checked={here} data-testid={`approach-item-${a.approach}`}
                  onClick={() => { setOpen(false); if (!here) onSwitch(a.approach); }}
                  className={`flex w-full items-start gap-2 rounded-lg px-3 py-2 text-left ${here ? 'bg-scene-accent/12 cursor-default' : 'hover:bg-scene-canvas'}`}>
                  <I className="mt-0.5 h-4 w-4 shrink-0 text-scene-accent-ink" />
                  <span className="flex-1">
                    <span className="flex flex-wrap items-center gap-1.5 text-sm font-bold text-scene-ink">
                      {m.label}
                      {rec && <span className="inline-flex items-center gap-0.5 rounded-full bg-scene-frontier-fill px-1.5 text-[10px] font-bold uppercase text-scene-frontier-ink"><Star className="h-3 w-3" /> recommended</span>}
                    </span>
                    <span className="block text-xs text-scene-ink-soft">{m.blurb}</span>
                  </span>
                  {here && <Check className="mt-0.5 h-4 w-4 text-scene-accent-ink" />}
                </button>
              );
            })}
            <label className="mt-1 flex cursor-pointer items-center gap-2 border-t border-scene-line px-3 py-2 text-sm text-scene-ink">
              <input type="checkbox" checked={Boolean(revision)} onChange={(e) => { setOpen(false); onRevision(e.target.checked); }} data-testid="revision-toggle" className="h-4 w-4 accent-[var(--color-scene-accent)]" />
              Exam revision mode
            </label>
          </div>
          </>
        )}
      </div>
    </div>
  );
}
