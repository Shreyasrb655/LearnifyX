/**
 * Segmented progress: one segment per step. Segments up to the furthest step reached are buttons;
 * a checkpoint that ran out of tries shows amber ("needs review").
 */
export default function ProgressBar({ steps, index, furthest, completed, review, onSelect }) {
  const total = steps.length;
  const shown = Math.min(index + 1, total);
  return (
    <div className="mt-5">
      <div className="flex gap-1" role="group" aria-label="Lesson steps">
        {steps.map((s, i) => {
          const reachable = i <= furthest;
          const current = i === index;
          const tone = review.has(s.id) ? 'bg-amber-400'
            : completed.has(s.id) || i < furthest ? 'bg-sage-accent'
              : current ? 'bg-sage-accent/50' : 'bg-card-border';
          return (
            <button key={s.id ?? i} type="button" disabled={!reachable} onClick={() => onSelect(i)}
              aria-label={`Step ${i + 1}${review.has(s.id) ? ' (needs review)' : ''}`} aria-current={current ? 'step' : undefined}
              className={`group flex-1 py-1.5 ${reachable ? 'cursor-pointer' : 'cursor-default'}`}>
              <span className={`block h-1.5 rounded-full transition-colors ${tone} ${current ? 'ring-2 ring-sage-accent/40 ring-offset-1 ring-offset-app-bg' : ''} ${reachable && !current ? 'group-hover:opacity-80' : ''}`} />
            </button>
          );
        })}
      </div>
      <p className="mt-1 text-xs text-text-muted tabular-nums" aria-live="polite">
        {index >= total ? 'Lesson complete' : `${shown} of ${total}`}
      </p>
    </div>
  );
}
