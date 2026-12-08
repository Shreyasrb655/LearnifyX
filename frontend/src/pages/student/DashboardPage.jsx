import { useCallback, useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { Activity, AlertCircle, Award, BookOpen, ChevronRight, Clock, RefreshCcw, Target } from 'lucide-react';
import { BarChart, Bar, CartesianGrid, Cell, ResponsiveContainer, Tooltip as RechartsTooltip, XAxis, YAxis } from 'recharts';
import api from '../../services/api.js';
import { assessmentService } from '../../services/assessmentService';
import { useAuth } from '../../hooks/useAuth';
import PathDashboard from '../../components/dashboard/PathDashboard';
import TodayDashboard from '../../components/dashboard/TodayDashboard';
import { knowledgeLabel, useDashboardData } from '../../components/dashboard/useDashboardData';
import { loadMyKnowledge, topicKnowledge } from '../../components/knowledge/useMyKnowledge';
import { fmtKnowledge } from '../../components/knowledge/knowledgeUtils';

// Phase 15 Part 2: the dashboard is direction A, the learning path (chosen 2026-12-08). Every
// per-topic number here is the knowledge estimate ("Knowledge 54 · Weak"); topic-test scores live
// on the Progress report ("Test score"), except the score of each recent test below, labelled so.
// ?dir=b still shows direction B for comparison until the redesign is reviewed.

const LEVEL_COLORS = { strong: 'var(--color-positive)', developing: '#FACC15', weak: '#F87171' };

const formatDuration = (seconds) => {
  if (!seconds) return '0m';
  if (seconds < 60) return `${seconds}s`;
  const minutes = Math.round(seconds / 60);
  return minutes < 60 ? `${minutes}m` : `${Math.floor(minutes / 60)}h ${minutes % 60}m`;
};

const attemptLabel = (a) => (a.kind === 'evaluation' ? 'Evaluation' : a.topic_name ?? 'Topic test');

function Direction({ dir, mastery, k, greeting, stats }) {
  const d = useDashboardData(mastery, k);
  if (dir === 'b') {
    return (
      <div className="space-y-8">
        <TodayDashboard greeting={greeting} d={d} />
        {stats}
      </div>
    );
  }
  return <PathDashboard greeting={greeting} d={d} stats={stats} />;
}

export default function DashboardPage() {
  const { user } = useAuth();
  const [params] = useSearchParams();
  const dir = params.get('dir') === 'b' ? 'b' : 'a';
  const [state, setState] = useState({ status: 'loading', data: null });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let alive = true;
    Promise.all([
      assessmentService.getMastery().then((res) => res.data),
      // Recommendations and the knowledge estimate are nice-to-haves; the dashboard renders without them.
      api.get('/recommendations').then((res) => res.data.data || []).catch(() => []),
      loadMyKnowledge(),
    ])
      .then(([mastery, recs, k]) => {
        if (!alive) return;
        const attempts = mastery.attempts ?? [];
        const tests = mastery.tests_completed ?? { evaluation: 0, topic: 0 };
        const topicCount = (mastery.subjects ?? []).reduce((n, s) => n + s.topics.length, 0);
        setState({
          status: 'ready',
          data: {
            mastery,
            k,
            // Brand-new students (no evaluation, no attempts) get a first-time welcome.
            isNew: tests.evaluation === 0 && attempts.length === 0,
            metrics: {
              knowledge: k?.overall ?? null,
              started: k ? k.topics.filter((t) => t.level !== 'unassessed').length : null,
              strong: k?.summary?.strong ?? null,
              topicCount,
              tests: tests.evaluation + tests.topic,
              testsBreakdown: `${tests.evaluation} evaluation · ${tests.topic} topic`,
              studyTime: formatDuration(mastery.study_time_seconds ?? 0),
            },
            topicKnowledge: (k?.topics ?? [])
              .filter((t) => t.level !== 'unassessed' && t.knowledge != null)
              .sort((a, b) => a.knowledge - b.knowledge)
              .map((t) => ({ topic: t.topic_name, subject: t.subject_name, level: t.level, knowledge: Math.floor(t.knowledge) })),
            recommendations: recs.map((r) => {
              const tk = topicKnowledge(k, r.topic_id);
              return {
                id: r.id.toString(),
                title: r.topic_name,
                subject: r.subject_name,
                status: knowledgeLabel(tk.knowledge, tk.level),
                reason: r.reason,
                topicId: r.topic_id.toString(),
              };
            }),
            recent: [...attempts].reverse().slice(0, 5).map((a) => ({
              id: a.attempt_id.toString(),
              title: attemptLabel(a),
              type: `${a.kind === 'evaluation' ? 'Evaluation' : 'Topic test'} · Test score ${Math.round(a.score_pct ?? 0)}%`,
              date: a.completed_at ? new Date(a.completed_at).toLocaleDateString() : 'N/A',
            })),
          },
        });
      })
      .catch((err) => {
        if (!alive || err.response?.status === 401) return;
        setState({ status: 'error', data: null });
      });
    return () => { alive = false; };
  }, [attempt]);

  const retry = useCallback(() => {
    setState({ status: 'loading', data: null });
    setAttempt((n) => n + 1);
  }, []);

  const handleDismiss = async (recId) => {
    try {
      await api.post(`/recommendations/${recId}/dismiss`);
      setState((prev) => ({ ...prev, data: { ...prev.data, recommendations: prev.data.recommendations.filter((r) => r.id !== recId) } }));
    } catch (err) {
      console.error('Failed to dismiss recommendation', err);
    }
  };

  if (state.status === 'loading') {
    return (
      <div className="max-w-7xl mx-auto space-y-6" aria-busy="true">
        <div className="h-9 w-64 rounded-xl bg-card-bg motion-safe:animate-pulse" />
        <div className="grid grid-cols-1 gap-6 xl:grid-cols-[23rem_1fr]">
          <div className="h-72 rounded-[1.75rem] bg-card-bg motion-safe:animate-pulse" />
          <div className="h-72 rounded-[1.75rem] bg-card-bg motion-safe:animate-pulse" />
        </div>
      </div>
    );
  }

  if (state.status === 'error') {
    return (
      <div className="flex flex-col items-center justify-center min-h-[50vh] text-center">
        <AlertCircle className="h-12 w-12 text-red-500 mb-4" />
        <h2 className="text-xl font-semibold mb-2 text-text-main">Oops! Something went wrong</h2>
        <p className="text-text-muted mb-6">Failed to load dashboard data. Please try again later.</p>
        <button onClick={retry} className="game-surface game-btn">
          <RefreshCcw className="h-4 w-4" /> Try again
        </button>
      </div>
    );
  }

  const data = state.data;
  const firstName = user?.name?.trim().split(/\s+/)[0];
  const greeting = data.isNew
    ? `Welcome to LearnifyX${firstName ? `, ${firstName}` : ''}!`
    : `Welcome back${firstName ? `, ${firstName}` : ''}!`;

  return (
    <div className="max-w-7xl mx-auto animate-in fade-in slide-in-from-bottom-4">
      <Direction dir={dir} mastery={data.mastery} k={data.k} greeting={greeting}
        stats={<DashboardStats data={data} onDismiss={handleDismiss} />} />
    </div>
  );
}

/** Knowledge, tests, study time, knowledge per topic, recommendations and recent tests. */
function DashboardStats({ data, onDismiss }) {
  const m = data.metrics;
  return (
    <section aria-labelledby="your-stats" className="space-y-6">
      <h2 id="your-stats" className="text-xl font-black text-text-main">Your stats</h2>

      <div className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,13rem),1fr))] gap-4">
        <MetricCard title="Knowledge" value={m.knowledge === null ? '—' : fmtKnowledge(m.knowledge)}
          hint={m.started ? `Average over your ${m.topicCount} topics` : 'Starts with your first test'}
          icon={<Activity />} tone="from-pub-blue to-pub-violet" />
        <MetricCard title="Strong topics" value={m.strong === null ? '—' : `${m.strong}/${m.topicCount}`}
          hint={`Knowledge ${data.k?.bands?.strong_from ?? 80} and above`} icon={<Target />} tone="from-cyan-600 to-teal-700" />
        <MetricCard title="Tests completed" value={m.tests} hint={m.testsBreakdown} icon={<BookOpen />} tone="from-violet-600 to-fuchsia-700" />
        <MetricCard title="Study time" value={m.studyTime} hint="Time spent in tests" icon={<Clock />} tone="from-amber-600 to-orange-700" />
      </div>

      <div className="game-card p-5 sm:p-6">
        <div className="mb-4 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
          <h3 className="text-lg font-extrabold text-text-main">Knowledge by topic</h3>
          <Link to="/progress" className="text-sm font-bold text-accent-ink hover:underline underline-offset-4">Test scores are on your Progress report</Link>
        </div>
        <div className="h-60">
          {data.topicKnowledge.length > 0 ? (
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data.topicKnowledge}>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--color-card-border)" vertical={false} />
                <XAxis dataKey="topic" axisLine={false} tickLine={false} tick={false} height={8} />
                <YAxis axisLine={false} tickLine={false} tick={{ fill: 'var(--color-text-muted)', fontSize: 12 }} domain={[0, 100]} width={36} />
                <RechartsTooltip
                  cursor={{ fill: 'color-mix(in srgb, var(--color-sage-accent) 8%, transparent)' }}
                  contentStyle={{ backgroundColor: 'var(--color-card-bg)', borderColor: 'var(--color-card-border)', color: 'var(--color-text-main)', borderRadius: '0.75rem' }}
                  labelFormatter={(topic, payload) => (payload?.[0] ? `${topic} (${payload[0].payload.subject})` : topic)}
                  formatter={(value, _name, item) => [knowledgeLabel(value, item.payload.level), '']} separator="" />
                <Bar dataKey="knowledge" radius={[6, 6, 0, 0]}>
                  {data.topicKnowledge.map((t) => <Cell key={t.topic} fill={LEVEL_COLORS[t.level] ?? 'var(--color-sage-accent)'} />)}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          ) : (
            <div className="grid h-full place-items-center text-center text-text-muted">
              {data.k === null ? 'Knowledge estimates are unavailable right now.' : 'Your knowledge per topic shows here after your first test.'}
            </div>
          )}
        </div>
        {data.topicKnowledge.length > 0 && (
          <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-text-muted">
            {Object.entries(LEVEL_COLORS).map(([level, color]) => (
              <span key={level} className="inline-flex items-center gap-1.5 capitalize">
                <span className="h-2.5 w-2.5 rounded-sm" style={{ backgroundColor: color }} /> {level}
              </span>
            ))}
            <span>Weakest first · hover a bar for the topic</span>
          </div>
        )}
      </div>

      <div className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,22rem),1fr))] gap-6 items-start">
        <div className="game-card p-5 sm:p-6">
          <h3 className="mb-4 flex items-center gap-2 text-lg font-extrabold text-text-main">
            <Award className="h-5 w-5 text-accent-ink" /> Recommended for you
          </h3>
          {data.recommendations.length === 0 ? (
            <p className="text-sm text-text-muted">No recommendations at this time.</p>
          ) : (
            <ul className="space-y-3">
              {data.recommendations.map((rec) => (
                <li key={rec.id} className="@container rounded-2xl border-2 border-card-border bg-app-bg/40 p-3">
                  <div className="flex flex-col gap-2 @md:flex-row @md:items-center @md:justify-between">
                    <div className="min-w-0">
                      <p className="font-bold text-text-main">{rec.title}</p>
                      <p className="text-sm text-text-muted">{rec.subject} · {rec.status}</p>
                      <p className="text-xs italic text-text-muted">{rec.reason}</p>
                    </div>
                    <div className="flex shrink-0 items-center gap-4">
                      <Link to={`/topics/${rec.topicId}`} className="flex items-center text-sm font-bold text-accent-ink hover:underline underline-offset-4">
                        Start <ChevronRight className="ml-0.5 h-4 w-4" />
                      </Link>
                      <button onClick={() => onDismiss(rec.id)} aria-label={`Dismiss ${rec.title}`} className="text-sm text-text-muted hover:text-red-400 transition-colors">
                        Dismiss
                      </button>
                    </div>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="game-card p-5 sm:p-6">
          <h3 className="mb-4 flex items-center gap-2 text-lg font-extrabold text-text-main">
            <Clock className="h-5 w-5 text-accent-ink" /> Recent tests
          </h3>
          {data.recent.length === 0 ? (
            <p className="text-sm text-text-muted">No tests yet.</p>
          ) : (
            <ul className="space-y-3">
              {data.recent.map((item) => (
                <li key={item.id} className="flex items-start gap-3 rounded-2xl border-2 border-card-border bg-app-bg/40 p-3">
                  <span className="mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full border-2 border-sage-accent" />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-start justify-between gap-2">
                      <p className="text-sm font-bold leading-snug text-text-main">{item.title}</p>
                      <time className="shrink-0 text-xs font-medium text-accent-ink">{item.date}</time>
                    </div>
                    <p className="text-xs text-text-muted">{item.type}</p>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </section>
  );
}

function MetricCard({ title, value, hint, icon, tone }) {
  return (
    <div className="game-card flex items-start gap-4 p-4">
      <div className={`grid h-12 w-12 shrink-0 place-items-center rounded-2xl bg-gradient-to-br text-white ${tone}`}>{icon}</div>
      <div className="min-w-0 flex-1">
        <p className="text-sm font-semibold leading-snug text-text-muted">{title}</p>
        <p className="text-2xl font-black text-text-main tabular-nums">{value}</p>
        {hint && <p className="mt-0.5 text-xs leading-snug text-text-muted">{hint}</p>}
      </div>
    </div>
  );
}
