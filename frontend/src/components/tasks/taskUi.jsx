import { RotateCcw, Undo2 } from 'lucide-react';

/** Shared bits of every interactive task: touch-sized buttons, the Reset / Undo row, a rules panel. */
export const btn = 'inline-flex min-h-11 min-w-11 items-center justify-center gap-2 rounded-xl border-2 border-card-border bg-card-bg px-4 py-2 text-sm font-bold text-text-main transition-colors hover:border-sage-accent/60 disabled:cursor-not-allowed disabled:opacity-40';
export const btnOn = 'inline-flex min-h-11 min-w-11 items-center justify-center gap-2 rounded-xl border-2 border-sage-accent bg-sage-accent/15 px-4 py-2 text-sm font-bold text-text-main';
export const panel = 'rounded-2xl border border-card-border bg-app-bg/60 p-3 sm:p-4';

export function ResetRow({ onReset, onUndo, disabled, canUndo = true, hasAny }) {
  return (
    <div className="flex flex-wrap items-center gap-2" data-testid="task-controls">
      {onUndo && canUndo && (
        <button type="button" onClick={onUndo} disabled={disabled || !hasAny} className={btn} data-testid="task-undo">
          <Undo2 className="h-4 w-4" aria-hidden="true" /> Undo
        </button>
      )}
      <button type="button" onClick={onReset} disabled={disabled || !hasAny} className={btn} data-testid="task-reset">
        <RotateCcw className="h-4 w-4" aria-hidden="true" /> Reset
      </button>
    </div>
  );
}

export function Rules({ title = 'Rule', lines }) {
  return (
    <div className={panel} data-testid="task-rules">
      <p className="text-xs font-extrabold uppercase tracking-wide text-text-muted">{title}</p>
      <ol className="mt-1 list-decimal space-y-1 pl-5 text-sm text-text-main">
        {lines.map((l) => <li key={l}>{l}</li>)}
      </ol>
    </div>
  );
}
