import { useCallback } from 'react';
import { Link, useParams } from 'react-router';
import { ArrowLeft, ShieldAlert, Users } from 'lucide-react';
import { knowledgeService } from '../../../services/knowledgeService';
import BeginnerLabel from '../../../components/admin/BeginnerLabel';
import { LevelPill, Loading, MonitorError, Panel } from '../../../components/admin/monitor/MonitorUI';
import { RiskBadge, RiskFactors } from '../../../components/admin/monitor/RiskUI';
import KnowledgeChart from '../../../components/knowledge/KnowledgeChart';
import TopicsToStrengthen from '../../../components/knowledge/TopicsToStrengthen';
import { KnowledgeSummary, TopicLevels } from '../../../components/knowledge/KnowledgeState';
import { daysAgo, fmtKnowledge, levelOf, overallKnowledge, shortDate } from '../../../components/knowledge/knowledgeUtils';
import { useLoad } from '../../../hooks/useLoad';
import LearningApproach from '../../../components/admin/monitor/LearningApproach';
import VideosWatched from '../../../components/admin/monitor/VideosWatched';

function HeaderStat({ label, children }) {
  return (
    <div className="min-w-[7rem]">
      <p className="text-xs font-medium text-slate-500 dark:text-slate-400">{label}</p>
      <div className="mt-1 text-lg font-bold text-slate-900 dark:text-white">{children}</div>
    </div>
  );
}

function Stat({ label, value, hint }) {
  return (
    <div className="rounded-xl border border-slate-200 dark:border-slate-700 p-4">
      <p className="text-xs font-medium text-slate-500 dark:text-slate-400">{label}</p>
      <p className="mt-1 text-2xl font-bold text-slate-900 dark:text-white tabular-nums">{value}</p>
      {hint && <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">{hint}</p>}
    </div>
  );
}

/** The KNN recommender's ranked next topics for this student, each with its reason. */
function Recommendations({ reco, error }) {
  if (!reco) return <p className="text-sm text-amber-700 dark:text-amber-300" data-testid="reco-state">{error}</p>;
  // Four different "nothing here": unavailable (above), no current topics, too little evidence, all strong.
  const { current = null, strong = 0 } = reco.catalogue ?? {};
  if (current === 0) {
    return <p className="text-sm text-slate-500 dark:text-slate-400" data-testid="reco-state">No topics are set up for this student’s branch and semester, so there is nothing to recommend.</p>;
  }
  if (reco.status !== 'ok') {
    return (
      <p className="text-sm text-slate-500 dark:text-slate-400" data-testid="reco-state">
        {reco.message} The student sees the diagnostic roadmap from their evaluation instead (or the evaluation prompt, if they have not taken it).
      </p>
    );
  }
  if (current > 0 && strong === current) {
    return <p className="text-sm text-slate-500 dark:text-slate-400" data-testid="reco-state">Every current topic is strong, so there is nothing to recommend.</p>;
  }
  return (
    <>
      <ol className="space-y-2">
        {reco.recommendations.map((r) => (
          <li key={r.topic_id} className="flex items-start gap-3 p-3 rounded-xl border border-slate-200 bg-slate-50 dark:border-slate-700 dark:bg-slate-900/40">
            <span className="w-5 text-sm font-semibold tabular-nums text-slate-500 dark:text-slate-400">{r.rank}</span>
            <div className="flex-1 min-w-0">
              <div className="flex items-center justify-between gap-3">
                <p className="text-sm font-semibold truncate text-slate-900 dark:text-white">{r.topic_name}</p>
                <span className="flex items-center gap-2 shrink-0">
                  {r.level !== 'unassessed' && <span className="text-sm font-bold tabular-nums text-slate-900 dark:text-white">{fmtKnowledge(r.knowledge)}</span>}
                  <LevelPill level={r.level} />
                </span>
              </div>
              <p className="mt-1 flex items-start gap-1.5 text-xs text-slate-500 dark:text-slate-400">
                <Users className="w-3.5 h-3.5 mt-px shrink-0" aria-hidden="true" /><span>{r.reason}</span>
              </p>
            </div>
          </li>
        ))}
      </ol>
      <p className="mt-3 text-xs text-slate-500 dark:text-slate-400">
        {reco.fallback
          ? 'No similar learner has data on these topics yet, so they are ordered weakest first, with topics not assessed yet last.'
          : `Weak topics come first, then developing, then not assessed. Within each level, ranked by the knowledge similar learners gained on the topic over their next week, plus how often they turned to it next. Strong topics (${reco.catalogue?.strong ?? reco.profile.strong}) are left out.`}
      </p>
    </>
  );
}

/** One student: knowledge state, topics to strengthen, knowledge over time and activity stats. */
export default function StudentDetailPage() {
  const { studentId } = useParams();
  // Activity stats are required; knowledge, risk and recommendations are best-effort (the ML service may be down).
  const load = useCallback(async () => {
    const stats = await knowledgeService.studentStats(studentId);
    const riskReq = knowledgeService.studentRisk(studentId)
      .then((risk) => ({ risk, riskError: '' }))
      .catch((err) => ({ risk: null, riskError: err.response?.data?.message || 'The at-risk model is unavailable.' }));
    const recoReq = knowledgeService.studentRecommendations(studentId)
      .then((reco) => ({ reco, recoError: '' }))
      .catch((err) => ({ reco: null, recoError: err.response?.data?.message || 'The recommender is unavailable.' }));
    try {
      const [kt, trajectory, r, rc] = await Promise.all([
        // Final pass A3: the trajectory needs the ML service; the state falls back to the last saved one.
        knowledgeService.studentState(studentId), knowledgeService.studentTrajectory(studentId).catch(() => null), riskReq, recoReq,
      ]);
      return { stats, kt, trajectory, ktError: '', ...r, ...rc };
    } catch (err) {
      return { stats, kt: null, trajectory: null, ktError: err.response?.data?.message || 'Knowledge data is unavailable.',
        ...(await riskReq), ...(await recoReq) };
    }
  }, [studentId]);
  const { data, error, reload } = useLoad(load);

  if (error) {
    return <MonitorError message={error.response?.status === 404 ? 'Student not found.' : 'Failed to load this student.'} onRetry={reload} />;
  }
  if (!data) return <Loading label="student" />;
  const { stats, kt, trajectory, ktError, risk, riskError, reco, recoError } = data;

  const bands = kt?.bands;
  const overall = kt ? overallKnowledge(kt.topics) : null; // same measure as the student's own pages
  const hours = Math.floor(stats.study_minutes / 60);

  return (
    <div className="space-y-6">
      <Link to="/admin/monitor/students" className="inline-flex items-center gap-1.5 text-sm font-medium text-brand-600 dark:text-brand-400 hover:underline">
        <ArrowLeft className="w-4 h-4" /> All students
      </Link>

      <Panel>
        <div className="flex flex-col lg:flex-row lg:items-center gap-6">
          <div className="flex items-center gap-4 flex-1 min-w-0">
            <div className="w-12 h-12 rounded-full bg-gradient-to-br from-brand-500 to-violet-500 text-white flex items-center justify-center text-lg font-bold shrink-0">
              {stats.name?.charAt(0)}
            </div>
            <div className="min-w-0">
              <h2 className="text-xl font-bold text-slate-900 dark:text-white truncate flex items-center gap-2">
                {stats.name}
                {stats.is_synthetic && <span className="px-1.5 py-0.5 rounded text-[10px] font-semibold uppercase tracking-wide bg-violet-50 text-violet-600 dark:bg-violet-500/15 dark:text-violet-300">synthetic</span>}
              </h2>
              <p className="text-sm text-slate-500 dark:text-slate-400 truncate">
                {[stats.usn, stats.email, stats.branch && `${stats.branch} · Sem ${stats.semester}`].filter(Boolean).join(' · ')}
              </p>
              {stats.beginner_access && <BeginnerLabel />}
            </div>
          </div>
          <div className="flex flex-wrap gap-x-8 gap-y-4">
            <HeaderStat label="Overall knowledge">
              <span className="flex items-center gap-2">
                {fmtKnowledge(overall)}
                {kt && <LevelPill level={levelOf(overall, bands)} />}
              </span>
            </HeaderStat>
            <HeaderStat label="Engagement">{stats.engagement}%</HeaderStat>
            <HeaderStat label="Last active">{daysAgo(stats.last_active)}</HeaderStat>
            <HeaderStat label="Risk">
              <span className="inline-flex items-center gap-1.5 text-sm font-medium">
                <ShieldAlert className={`w-4 h-4 ${risk?.at_risk ? 'text-red-500' : 'text-slate-500 dark:text-slate-400'}`} />
                <RiskBadge risk={risk} />
              </span>
            </HeaderStat>
          </div>
        </div>
      </Panel>

      {ktError && (
        <div className="rounded-xl border border-amber-300 bg-amber-50 dark:bg-amber-500/10 dark:border-amber-500/40 p-4 text-sm text-amber-800 dark:text-amber-200">
          {ktError}
        </div>
      )}

      {kt && (
        <div className="grid grid-cols-1 xl:grid-cols-5 gap-6 items-start">
          <Panel className="xl:col-span-3" title="Knowledge state"
            subtitle={`Weak below ${bands.weak_below}, strong from ${bands.strong_from} · ${kt.answers} answers${kt.stale ? ' · updating... (last saved levels while the knowledge service wakes up)' : ''}`}>
            <KnowledgeSummary summary={kt.summary} tone="admin" />
            <div className="mt-4"><TopicLevels topics={kt.topics} tone="admin" /></div>
          </Panel>
          <div className="xl:col-span-2 space-y-6">
            <Panel title="Topics to strengthen" subtitle="Weak topics, weakest first">
              <TopicsToStrengthen topics={kt.to_strengthen} tone="admin" learn={false} weakBelow={bands.weak_below} />
            </Panel>
            <Panel title="Recommended next topics"
              subtitle={reco?.status === 'ok' && !reco.fallback
                ? `KNN over the ${reco.neighbours.k} most similar learners (adaptive k), ${reco.neighbours.slightly_stronger} slightly stronger`
                : 'KNN path recommendation (#14)'}>
              <Recommendations reco={reco} error={recoError} />
            </Panel>
          </div>
        </div>
      )}

      <LearningApproach studentId={studentId} />
      <VideosWatched studentId={studentId} />

      {trajectory && (
        <Panel title="Knowledge over time" subtitle="Pick a topic to highlight it">
          <KnowledgeChart
            trajectory={trajectory}
            current={kt?.topics ?? null}
            tone="admin"
            initialTopicId={(kt?.to_strengthen.find((t) => t.answers >= 5) ?? kt?.to_strengthen[0])?.topic_id ?? null}
            weakBelow={bands?.weak_below ?? 62}
          />
        </Panel>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 items-start">
        <Panel className="lg:col-span-2" title="Activity">
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <Stat label="Topic tests" value={stats.tests} hint={`+ ${stats.evaluations} diagnostic`} />
            <Stat label="Study time" value={`${hours}h ${stats.study_minutes % 60}m`} hint={`${stats.study_sessions} sessions`} />
            <Stat label="Streak" value={`${stats.current_streak}d`} hint={`best ${stats.longest_streak}d`} />
            <Stat label="XP" value={stats.total_xp} hint={`joined ${shortDate(stats.joined_at)}`} />
          </div>
        </Panel>
        <Panel title="At-risk factors"
          subtitle={risk && !risk.too_new ? `${risk.model.classifier} early-warning model · points = change in risk if the signal were typical` : undefined}>
          {risk?.too_new ? (
            <p className="text-sm text-slate-600 dark:text-slate-300">
              <strong>Too new to tell.</strong> This student registered less than {risk.too_new_days ?? 7} days ago, so there is too little activity to judge their risk yet.
            </p>
          ) : risk ? (
            <>
              <div className="flex items-center justify-between gap-3 mb-4">
                <div>
                  <p className="text-3xl font-bold tabular-nums text-slate-900 dark:text-white">{Math.round(100 * risk.probability)}%</p>
                  <p className="text-xs text-slate-500 dark:text-slate-400">chance of being at risk</p>
                </div>
                <RiskBadge risk={risk} showProbability={false} />
              </div>
              <RiskFactors factors={risk.factors} />
              <p className="mt-4 text-xs text-slate-500 dark:text-slate-400">
                {risk.label
                  ? <>Simulator ground truth: <strong>{risk.label.at_risk ? `at risk (${risk.label.reason})` : 'not at risk'}</strong>.</>
                  : 'Real student: a prediction only, there is no ground-truth label.'}
                {' '}Typical = median of students who are not at risk.
              </p>
            </>
          ) : <p className="text-sm text-amber-700 dark:text-amber-300">{riskError}</p>}
        </Panel>
      </div>
    </div>
  );
}
