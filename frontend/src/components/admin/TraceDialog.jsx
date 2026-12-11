import { useEffect, useState } from 'react';
import { Check, Loader2, X } from 'lucide-react';
import { classTestAdmin } from '../../services/classTestService';

/** What the student actually did, in words. */
function Answer({ response }) {
  if (!response) return <p className="text-sm text-slate-500">Not answered.</p>;
  const line = (k, v) => <p className="text-sm break-words"><span className="font-bold">{k}:</span> {v}</p>;
  if (response.task === 'agent_run') return line('Actions pressed', response.actions?.join(', '));
  if (response.task === 'search_order') return <>{line('Expanded', response.expand?.join(', ') || 'none')}{line('Path', response.path?.join(' → ') || 'none')}</>;
  if (response.task === 'sql_query') return <pre className="whitespace-pre-wrap break-words rounded-lg bg-slate-100 p-2 text-xs dark:bg-slate-900">{response.sql}</pre>;
  if (response.task === 'normalise') return line('Tables built', response.tables?.map((t) => `(${t.join(', ')})`).join('  '));
  return line('Answer', JSON.stringify(response));
}

/** logic-fixes 1.5: the teacher's step-by-step view of one student's class test. */
export default function TraceDialog({ testId, row, onClose }) {
  const [tasks, setTasks] = useState(null);
  const [error, setError] = useState('');
  useEffect(() => {
    classTestAdmin.trace(testId, row.attempt_id).then((r) => setTasks(r.data.tasks))
      .catch((e) => setError(e.response?.data?.message ?? 'Could not load the steps'));
  }, [testId, row.attempt_id]);
  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);
  return (
    <div className="fixed inset-0 z-[120] flex items-end justify-center bg-black/50 sm:items-center sm:p-4" onClick={onClose}>
      <div role="dialog" aria-modal="true" aria-label={`Steps of ${row.student.name}`} onClick={(e) => e.stopPropagation()} data-testid="trace-dialog"
        className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-t-2xl bg-white p-4 text-slate-900 shadow-xl sm:rounded-2xl sm:p-6 dark:bg-slate-800 dark:text-slate-100">
        <div className="flex items-center justify-between gap-3">
          <h2 className="text-lg font-extrabold">{row.student.name}</h2>
          <button type="button" onClick={onClose} aria-label="Close" className="grid h-11 w-11 place-items-center rounded-lg hover:bg-slate-100 dark:hover:bg-slate-700"><X className="h-5 w-5" /></button>
        </div>
        {error && <p className="text-sm text-red-600" role="alert">{error}</p>}
        {!tasks && !error && <p className="flex items-center gap-2 text-sm"><Loader2 className="h-4 w-4 animate-spin" /> Loading…</p>}
        <ol className="mt-2 space-y-4">
          {tasks?.map((t) => (
            <li key={t.number} className="rounded-xl border-2 border-slate-200 p-3 dark:border-slate-600">
              <p className="text-xs font-bold uppercase text-slate-500">Task {t.number} · {t.topic} · {t.answered ? `${Math.round(t.marks * 100)}% of the marks` : 'unanswered, 0 marks'}</p>
              <p className="mt-1 text-sm">{t.prompt}</p>
              <div className="mt-2"><Answer response={t.response} /></div>
              {t.rubric?.steps?.length > 0 && (
                <ol className="mt-2 space-y-1">
                  {t.rubric.steps.map((s, i) => (
                    <li key={i} className="flex items-start gap-2 text-sm">
                      {s.ok ? <Check className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" aria-label="right" /> : <X className="mt-0.5 h-4 w-4 shrink-0 text-red-600" aria-label="wrong" />}
                      <span>{s.label}{!s.ok && s.got ? ` (student: ${s.got})` : ''}{t.rubric.first_mistake === i + 1 ? ' · first mistake' : ''}</span>
                    </li>
                  ))}
                </ol>
              )}
            </li>
          ))}
        </ol>
      </div>
    </div>
  );
}
