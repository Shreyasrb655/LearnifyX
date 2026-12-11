import { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router';
import { ArrowLeft, CheckCircle2, Download, Loader2, Percent, Radio, Table2, Users } from 'lucide-react';
import { classTestAdmin, fmtWhen } from '../../services/classTestService';
import { PageHero } from '../../components/admin/AdminGame';
import { Kpi } from '../../components/admin/monitor/MonitorUI';
import StackTable from '../../components/common/StackTable.jsx';
import { useToast } from '../../components/ui/Toast';
import { STATE } from './ClassTestsPage';
import TraceDialog from '../../components/admin/TraceDialog';

/** class-tests: one class test's results: score, answered, focus lost, outcome per student, CSV. */
export default function ClassTestResultsPage() {
  const { id } = useParams();
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [downloading, setDownloading] = useState(false);
  const [viewing, setViewing] = useState(null); // the row whose trace is open
  const { addToast } = useToast();

  const load = useCallback(() => classTestAdmin.results(id)
    .then((r) => { setData(r.data); setError(''); })
    .catch((e) => setError(e.response?.data?.message ?? 'Could not load the results')), [id]);
  useEffect(() => {
    load();
    const t = setInterval(load, 10000); // fills in as students submit
    return () => clearInterval(t);
  }, [load]);

  const csv = async () => {
    setDownloading(true);
    try {
      const name = await classTestAdmin.downloadCsv(id);
      addToast({ type: 'success', title: 'CSV downloaded', message: name });
    } catch {
      addToast({ type: 'error', title: 'Could not download the CSV', message: 'Try again.' });
    } finally { setDownloading(false); }
  };

  if (!data) {
    return error ? <p className="text-sm text-red-600" role="alert">{error}</p>
      : <p className="flex items-center gap-2 text-slate-500"><Loader2 className="h-4 w-4 animate-spin" /> Loading results…</p>;
  }
  const { test, summary, rows } = data;
  return (
    <div className="space-y-6" data-testid="class-test-results">
      <Link to="/admin/class-tests" className="inline-flex items-center gap-1.5 text-sm font-bold text-slate-600 hover:underline dark:text-slate-300">
        <ArrowLeft className="h-4 w-4" /> Class tests
      </Link>
      <PageHero icon={Table2} tone="violet" title={test.title}
        subtitle={`${test.subject_name} · ${test.branch} semester ${test.semester} · ${fmtWhen(test.starts_at)} · ${test.duration_minutes} min · ${test.question_count} questions`}>
        <span className={`rounded-full px-3 py-1 text-sm font-bold ${STATE[test.state].cls}`} data-testid="results-state">{STATE[test.state].label}</span>
        {test.state === 'live' && (
          <Link to={`/admin/live-tests?classTest=${test.id}`} className="game-btn game-btn-light !min-h-10 !py-2 text-sm"><Radio className="h-4 w-4" /> Watch live</Link>
        )}
        <button type="button" onClick={csv} disabled={downloading} className="game-btn game-btn-light !min-h-10 !py-2 text-sm" data-action="csv">
          {downloading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />} Export CSV
        </button>
      </PageHero>

      <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,11rem),1fr))] gap-4">
        <Kpi label="In the audience" value={summary.audience} icon={Users} />
        <Kpi label="Joined" value={summary.joined} icon={Radio} accent="amber" />
        <Kpi label="Submitted" value={summary.submitted} icon={CheckCircle2} accent="green" />
        <Kpi label="Average score" value={summary.average_pct == null ? '-' : `${summary.average_pct}%`} icon={Percent} />
      </div>

      <section className="admin-card p-2 sm:p-4" aria-label="Results by student">
        <StackTable className="overflow-x-auto">
          <table className="w-full text-left text-sm" data-testid="results-table">
            <thead className="text-slate-600 dark:text-slate-300">
              <tr>
                <th className="px-3 py-2">Student</th>
                <th className="px-3 py-2">Score</th>
                <th className="px-3 py-2">Answered</th>
                <th className="px-3 py-2">Focus lost</th>
                <th className="px-3 py-2">Submitted / ended</th>
                <th className="px-3 py-2">Finished</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-700">
              {rows.map((r) => (
                <tr key={r.student.id} data-student={r.student.id} data-status={r.status}>
                  <td className="px-3 py-2.5">
                    <span className="font-bold text-slate-900 dark:text-white">{r.student.name}</span>
                    <span className="block text-xs text-slate-500 dark:text-slate-400">{r.student.email}</span>
                  </td>
                  <td className="px-3 py-2.5 font-black tabular-nums text-slate-900 dark:text-white" data-col="score">
                    {r.status === 'completed' && r.answered === 0 ? `Not attempted · 0/${r.total_questions}` : r.score_pct == null ? '-' : `${r.score_pct}%`}
                    {r.correct != null && r.answered > 0 && <span className="block text-xs font-medium text-slate-500 dark:text-slate-400">{r.correct} of {r.total_questions} fully right</span>}
                    {r.status === 'completed' && (
                      <button type="button" onClick={() => setViewing(r)} className="mt-1 block min-h-11 text-xs font-bold text-brand-700 underline dark:text-brand-300" data-action="trace">View steps</button>
                    )}
                  </td>
                  <td className="px-3 py-2.5 tabular-nums" data-col="answered">{r.answered} / {r.total_questions}</td>
                  <td className={`px-3 py-2.5 tabular-nums ${r.focus_lost ? 'font-bold text-red-600 dark:text-red-400' : ''}`} data-col="focus">{r.focus_lost}</td>
                  <td className={`px-3 py-2.5 ${r.outcome.startsWith('Auto-submitted: left') ? 'font-bold text-red-600 dark:text-red-400' : ''}`} data-col="outcome">{r.outcome}{r.tab_switches > 0 && !r.outcome.startsWith('Auto-submitted: left') ? ` · ${r.tab_switches} tab switch${r.tab_switches === 1 ? '' : 'es'}` : ''}</td>
                  <td className="px-3 py-2.5 text-slate-600 dark:text-slate-300">{r.completed_at ? fmtWhen(r.completed_at) : '-'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </StackTable>
      </section>
      <p className="text-sm text-slate-600 dark:text-slate-300">Class test scores are kept here only: they do not change the students' topic mastery.
        Marking: each task is worth the same. Step tasks (robot, search) earn the share of steps that were right before the first mistake.
        SQL is all or nothing (half for the right rows in the wrong order). Table splitting earns a third each for: a split, a lossless join, the target normal form.</p>
      {viewing && <TraceDialog testId={id} row={viewing} onClose={() => setViewing(null)} />}
    </div>
  );
}
