import { useEffect, useRef } from 'react';
import { AlertTriangle } from 'lucide-react';

/**
 * class-fix Part 4: the blocking warning a class-test student sees after leaving the test window
 * (page hidden for more than 2 s). Strikes 1..max warn; the next one auto-submits the test.
 */
export function TabWarningModal({ warning, onClose }) {
  const btn = useRef(null);
  useEffect(() => { btn.current?.focus(); }, [warning]);
  if (!warning) return null;
  const { count, max } = warning;
  const final = count >= max;
  return (
    <div className="fixed inset-0 z-[200] flex items-center justify-center bg-black/70 p-4" role="alertdialog" aria-modal="true"
      aria-labelledby="tab-warning-title" aria-describedby="tab-warning-body" data-testid="tab-warning" data-count={count} data-max={max}>
      <div className="w-full max-w-md rounded-2xl border-2 border-b-[6px] border-red-700 bg-white p-6 text-slate-900 shadow-2xl dark:bg-slate-900 dark:text-slate-100">
        <p className="flex items-center gap-2 text-sm font-extrabold uppercase tracking-wider text-red-600 dark:text-red-400">
          <AlertTriangle className="h-5 w-5" aria-hidden="true" /> {final ? `Final warning ${count} of ${max}` : `Warning ${count} of ${max}`}
        </p>
        <h2 id="tab-warning-title" className="mt-2 text-xl font-black">You left the test window</h2>
        <p id="tab-warning-body" className="mt-2 text-sm text-slate-600 dark:text-slate-300">
          {final
            ? 'This was your last chance. If you leave the test again, it will be submitted automatically with the answers you have so far.'
            : `Stay on this page until you submit. After ${max} warning${max === 1 ? '' : 's'}, leaving again submits your test automatically.`}
          {' '}Your teacher has been told.
        </p>
        <button ref={btn} type="button" onClick={onClose} data-testid="tab-warning-ok"
          className="mt-5 w-full rounded-xl border-b-4 border-red-900 bg-red-600 px-4 py-3 font-extrabold text-white hover:bg-red-700 active:translate-y-0.5 active:border-b-2">
          I understand, back to the test
        </button>
      </div>
    </div>
  );
}
