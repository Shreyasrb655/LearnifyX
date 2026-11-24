import { useCallback, useState } from 'react';
import { BookOpen, ChevronDown, Compass, GraduationCap, Swords, Zap } from 'lucide-react';
import { personaliseService } from '../../../services/personaliseService';
import { APPROACH_META } from '../../scene/approach/approachPlan';
import { useLoad } from '../../../hooks/useLoad';
import { Panel } from './MonitorUI';

// Phase 11, admin student detail: the learning approach per topic (rules / student / effectiveness
// loop), how often it switched, the test-score change since the current approach started, and the
// switch history with each reason.

const ICON = { worked_example: GraduationCap, discovery: Compass, problem_first: Swords, story: BookOpen, recap_drill: Zap };
const BY = { rules: 'Rules', student: 'Student', effectiveness: 'Effectiveness loop' };
const BY_STYLE = {
  rules: 'bg-slate-100 text-slate-700 dark:bg-slate-700 dark:text-slate-200',
  student: 'bg-sky-50 text-sky-800 dark:bg-sky-500/15 dark:text-sky-200',
  effectiveness: 'bg-amber-50 text-amber-800 dark:bg-amber-500/15 dark:text-amber-200',
};
const when = (d) => new Date(d).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
const label = (a) => APPROACH_META[a]?.label ?? a ?? 'none';

function Change({ row }) {
  if (row.change == null) return <span className="text-slate-500 dark:text-slate-400">no test yet</span>;
  const tone = row.change > 0 ? 'text-emerald-700 dark:text-emerald-300' : row.change < 0 ? 'text-red-700 dark:text-red-300' : 'text-slate-700 dark:text-slate-200';
  return (
    <span className={`font-semibold tabular-nums ${tone}`} title={`${row.startScore ?? 0}% when it started, ${row.nowScore}% now`}>
      {row.change > 0 ? '+' : ''}{row.change} pts
    </span>
  );
}

function TopicRow({ row }) {
  const [open, setOpen] = useState(false);
  const Icon = ICON[row.approach] ?? Compass;
  return (
    <li className="rounded-xl border border-slate-200 dark:border-slate-700 p-4" data-testid="approach-row">
      <div className="grid gap-3 md:grid-cols-[minmax(0,1.1fr)_minmax(0,0.9fr)_auto_auto_auto] md:items-center">
        <div className="min-w-0">
          <p className="text-sm font-semibold text-slate-900 dark:text-white truncate">{row.topicName}</p>
          <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-300">{row.reason}</p>
        </div>
        <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-violet-700 dark:text-violet-300">
          <Icon className="h-4 w-4 shrink-0" aria-hidden="true" /> {label(row.approach)}
        </span>
        <span className={`justify-self-start rounded-full px-2 py-0.5 text-xs font-semibold ${BY_STYLE[row.source] ?? BY_STYLE.rules}`}>{BY[row.source] ?? row.source}</span>
        <span className="text-sm text-slate-700 dark:text-slate-200"><span className="tabular-nums font-semibold">{row.switches}</span> switch{row.switches === 1 ? '' : 'es'}</span>
        <span className="text-sm"><Change row={row} /></span>
      </div>
      <button type="button" onClick={() => setOpen((o) => !o)} aria-expanded={open} data-testid="approach-history-toggle"
        className="mt-3 inline-flex items-center gap-1 text-xs font-semibold text-brand-600 dark:text-brand-400 hover:underline">
        <ChevronDown className={`h-4 w-4 transition-transform ${open ? 'rotate-180' : ''}`} aria-hidden="true" /> Switch history ({row.history.length})
      </button>
      {open && (
        <ol className="mt-2 space-y-2 border-l-2 border-slate-200 dark:border-slate-700 pl-3" data-testid="approach-history">
          {row.history.map((h, i) => (
            <li key={i} className="text-xs text-slate-700 dark:text-slate-200">
              <span className="font-semibold tabular-nums text-slate-900 dark:text-white">{when(h.at)}</span>
              {' · '}{h.from ? <>{label(h.from)} → <strong>{label(h.to)}</strong></> : <>started on <strong>{label(h.to)}</strong></>}
              {' · '}<span className="text-slate-600 dark:text-slate-300">{BY[h.source] ?? h.source}: {h.reason}</span>
            </li>
          ))}
        </ol>
      )}
    </li>
  );
}

export default function LearningApproach({ studentId }) {
  const load = useCallback(() => personaliseService.adminStudent(studentId), [studentId]);
  const { data, error, loading } = useLoad(load);
  return (
    <Panel title="Learning approach" subtitle="Per topic: the approach in use, who chose it, switches, and the test-score change since it started">
      {loading && <p className="text-sm text-slate-500 dark:text-slate-400">Loading…</p>}
      {error && <p className="text-sm text-amber-700 dark:text-amber-300">Couldn't load the learning approaches.</p>}
      {data && data.topics.length === 0 && <p className="text-sm text-slate-500 dark:text-slate-400">This student hasn't opened a scene lesson yet, so no approach has been chosen.</p>}
      {data && data.topics.length > 0 && (
        <ul className="space-y-3" data-testid="learning-approach">
          {data.topics.map((r) => <TopicRow key={r.topicId} row={r} />)}
        </ul>
      )}
    </Panel>
  );
}
