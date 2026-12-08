import { useCallback } from 'react';
import { Link } from 'react-router';
import { Activity, AlertTriangle, Brain, ShieldAlert, Users } from 'lucide-react';
import { knowledgeService } from '../../../services/knowledgeService';
import { Kpi, Loading, MonitorError, Panel } from '../../../components/admin/monitor/MonitorUI';
import { RiskBadge } from '../../../components/admin/monitor/RiskUI';
import { levelOf } from '../../../components/knowledge/knowledgeUtils';
import { useLoad } from '../../../hooks/useLoad';
import SyntheticToggle from './SyntheticToggle';
import { useIncludeSynthetic } from './useIncludeSynthetic';

const BAND_COLORS = { weak: 'bg-red-500', developing: 'bg-amber-400', strong: 'bg-cyan-500', unassessed: 'bg-slate-300 dark:bg-slate-600' };
const BAND_LABELS = { weak: 'Weak', developing: 'Developing', strong: 'Strong', unassessed: 'Not assessed' };

function StackedBar({ counts, order = ['weak', 'developing', 'strong', 'unassessed'] }) {
  const total = order.reduce((a, k) => a + (counts[k] ?? 0), 0) || 1;
  return (
    <div className="flex h-2.5 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-700">
      {order.map((k) => (counts[k] ? (
        <div key={k} className={BAND_COLORS[k]} style={{ width: `${(100 * counts[k]) / total}%` }} title={`${BAND_LABELS[k]}: ${counts[k]}`} />
      ) : null))}
    </div>
  );
}

function Legend({ counts, order }) {
  const total = order.reduce((a, k) => a + (counts[k] ?? 0), 0) || 1;
  return (
    <ul className="mt-3 grid grid-cols-[repeat(auto-fill,minmax(min(100%,11rem),1fr))] gap-2 text-sm">
      {order.map((k) => (
        <li key={k} className="flex items-center gap-2 text-slate-600 dark:text-slate-300">
          <span className={`h-2.5 w-2.5 shrink-0 rounded-sm ${BAND_COLORS[k]}`} />
          <span className="min-w-0">{BAND_LABELS[k]}</span>
          <span className="ml-auto shrink-0 font-semibold tabular-nums text-slate-900 dark:text-white">{counts[k] ?? 0}</span>
          <span className="w-10 shrink-0 text-right text-xs text-slate-400 tabular-nums">{Math.round((100 * (counts[k] ?? 0)) / total)}%</span>
        </li>
      ))}
    </ul>
  );
}

export default function OverviewPage() {
  const [includeSynthetic] = useIncludeSynthetic();
  const load = useCallback(() => knowledgeService.cohort(includeSynthetic), [includeSynthetic]);
  const { data, error, reload } = useLoad(load);

  if (error) return <MonitorError message="Failed to load the cohort overview." onRetry={reload} />;
  if (!data) return <Loading label="cohort overview" />;

  const { kpis, topics, distribution, bands } = data;
  const real = kpis.total_students - kpis.synthetic_students;
  const shortlist = data.students.filter((s) => s.risk?.at_risk)
    .sort((a, b) => b.risk.probability - a.risk.probability).slice(0, 6);
  const byStudent = data.students.reduce((acc, s) => {
    const lvl = levelOf(s.knowledge, bands);
    acc[lvl] = (acc[lvl] ?? 0) + 1;
    return acc;
  }, {});

  return (
    <div className="space-y-6">
      <div className="flex justify-end"><SyntheticToggle /></div>
      {data.ml_error && (
        <div className="rounded-xl border border-amber-300 bg-amber-50 dark:bg-amber-500/10 dark:border-amber-500/40 p-4 text-sm text-amber-800 dark:text-amber-200">
          Knowledge figures are unavailable: {data.ml_error}
        </div>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-5 gap-4">
        <Kpi label="Students" value={kpis.total_students} icon={Users}
          hint={`${real} real · ${kpis.synthetic_students} synthetic`} />
        <Kpi label="Cohort knowledge" value={kpis.average_knowledge ?? '—'} icon={Brain} accent="violet"
          hint={`Average over ${kpis.assessed_students} assessed students (0-100)`} />
        <Kpi label="Avg engagement" value={kpis.average_engagement === null ? '—' : `${Math.round(kpis.average_engagement)}%`} icon={Activity} accent="cyan"
          hint={`Share of the last ${data.engagement_window_days} days with activity`} />
        <Kpi label="Topics needing attention" value={`${kpis.topics_needing_attention}/${kpis.topics_total}`} icon={AlertTriangle} accent="red"
          hint="At least 2 in 3 assessed students weak in them" />
        <Link to="/admin/monitor/students?sort=risk" className="block rounded-2xl focus:outline-none focus:ring-2 focus:ring-brand-500">
          <Kpi label="At-risk students" value={kpis.at_risk ?? '—'} icon={ShieldAlert} accent="red"
            hint={kpis.at_risk === null ? 'At-risk model unavailable'
              : `${kpis.at_risk_high} high risk · ${Math.round((100 * kpis.at_risk) / Math.max(1, kpis.total_students))}% of students`} />
        </Link>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-5 gap-6">
        <Panel className="lg:col-span-3" title="Hardest topics across the cohort"
          subtitle={`Ranked by the share of assessed students who are weak in them (knowledge below ${bands?.weak_below ?? 62})`}>
          <ol className="space-y-3">
            {topics.map((t, i) => (
              <li key={t.topic_id} className="grid grid-cols-[1.5rem_1fr_auto] items-center gap-3">
                <span className="text-sm font-semibold text-slate-400 tabular-nums">{i + 1}</span>
                <div className="min-w-0">
                  <div className="flex items-baseline justify-between gap-3">
                    <p className="text-sm font-medium text-slate-900 dark:text-white truncate">{t.topic_name}</p>
                    <p className="text-xs text-slate-500 dark:text-slate-400 whitespace-nowrap">avg {t.mean_knowledge ?? '—'}</p>
                  </div>
                  <div className="mt-1.5"><StackedBar counts={t} order={['weak', 'developing', 'strong']} /></div>
                  <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">{t.subject_name} · {t.assessed} assessed</p>
                </div>
                <span className="w-14 text-right text-sm font-bold text-red-600 dark:text-red-400 tabular-nums">
                  {t.weak_share === null ? '—' : `${Math.round(100 * t.weak_share)}%`}
                </span>
              </li>
            ))}
            {!topics.length && <p className="text-sm text-slate-500">No assessed topics yet.</p>}
          </ol>
        </Panel>

        <div className="lg:col-span-2 space-y-6">
          <Panel title="Knowledge distribution" subtitle="Every student × topic, by knowledge level">
            {distribution ? (
              <>
                <StackedBar counts={distribution} />
                <Legend counts={distribution} order={['weak', 'developing', 'strong', 'unassessed']} />
              </>
            ) : <p className="text-sm text-slate-500">Unavailable.</p>}
          </Panel>
          <Panel title="Students by overall knowledge" subtitle="Each student's average across their topics">
            <StackedBar counts={byStudent} />
            <Legend counts={byStudent} order={['weak', 'developing', 'strong', 'unassessed']} />
          </Panel>
          <Panel title="Needs attention" subtitle="Highest at-risk probability first, with the signals behind it"
            action={<Link to="/admin/monitor/students?sort=risk" className="text-xs font-medium text-brand-600 dark:text-brand-400 hover:underline whitespace-nowrap">All by risk</Link>}>
            {data.risk_error ? (
              <p className="text-sm text-amber-700 dark:text-amber-300">The at-risk model is unavailable: {data.risk_error}</p>
            ) : shortlist.length ? (
              <ul className="-my-2 divide-y divide-slate-100 dark:divide-slate-700/60">
                {shortlist.map((s) => (
                  <li key={s.id}>
                    <Link to={`/admin/monitor/students/${s.id}`} className="flex items-center gap-3 py-2.5 group">
                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-medium text-slate-900 dark:text-white truncate group-hover:text-brand-600 dark:group-hover:text-brand-400">
                          {s.name}
                          {!s.is_synthetic && <span className="ml-2 px-1.5 py-0.5 rounded text-[10px] font-semibold uppercase tracking-wide bg-brand-50 text-brand-600 dark:bg-brand-500/15 dark:text-brand-300">real</span>}
                        </p>
                        <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                          {s.risk.top_factors.map((f) => f.label).join(' · ') || 'No single dominant signal'}
                        </p>
                      </div>
                      <RiskBadge risk={s.risk} />
                    </Link>
                  </li>
                ))}
              </ul>
            ) : <p className="text-sm text-slate-500">No students are flagged at risk.</p>}
          </Panel>
        </div>
      </div>
    </div>
  );
}
