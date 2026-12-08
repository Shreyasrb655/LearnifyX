import React, { useState, useEffect } from 'react';
import { Link, useSearchParams } from 'react-router';
import { 
  BookOpen, Clock, Award, Activity, 
  RefreshCcw, AlertCircle, ChevronRight 
} from 'lucide-react';
import {
  LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip as RechartsTooltip, ResponsiveContainer,
  BarChart, Bar, Cell
} from 'recharts';
import api from '../../services/api.js';
import { assessmentService } from '../../services/assessmentService';
import EvaluationGateCard from '../../components/assessment/EvaluationGateCard';
import RewardsStrip from '../../components/rewards/RewardsStrip';
import { useAuth } from '../../hooks/useAuth';
import PathDashboard from '../../components/dashboard/PathDashboard';
import TodayDashboard from '../../components/dashboard/TodayDashboard';
import { useDashboardData } from '../../components/dashboard/useDashboardData';

// Phase 15 Part 2 checkpoint: ?dir=a (learning path) and ?dir=b (today feed) preview the two
// redesign directions; without it the dashboard is unchanged. Both keep every section below.
function DashboardDirection({ dir, mastery, greeting }) {
  const d = useDashboardData(mastery);
  return dir === 'a' ? <PathDashboard greeting={greeting} d={d} /> : <TodayDashboard greeting={greeting} d={d} />;
}

const STATE_COLORS = { strong: 'var(--color-positive)', developing: '#FACC15', weak: '#F87171' };

const formatDuration = (seconds) => {
  if (!seconds) return '0m';
  if (seconds < 60) return `${seconds}s`;
  const minutes = Math.round(seconds / 60);
  return minutes < 60 ? `${minutes}m` : `${Math.floor(minutes / 60)}h ${minutes % 60}m`;
};

const attemptLabel = (a) => (a.kind === 'evaluation' ? 'Evaluation' : a.topic_name ?? 'Topic test');

const DashboardPage = () => {
  const { user } = useAuth();
  const [params] = useSearchParams();
  const dir = ['a', 'b'].includes(params.get('dir')) ? params.get('dir') : null;
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [data, setData] = useState(null);

  const loadData = async () => {
    setLoading(true);
    setError(null);
    try {
      const [mastery, recsRes] = await Promise.all([
        assessmentService.getMastery().then((res) => res.data),
        // Recommendations are a nice-to-have; the dashboard still renders without them.
        api.get('/recommendations').catch(() => ({ data: { data: [] } }))
      ]);
      const recsData = recsRes.data.data || [];

      const assessed = (mastery.subjects ?? [])
        .flatMap((s) => s.topics.map((t) => ({ ...t, subject: s.subject })))
        .filter((t) => t.state !== 'unassessed');
      const attempts = mastery.attempts ?? [];
      const tests = mastery.tests_completed ?? { evaluation: 0, topic: 0 };

      setData({
        mastery,
        // Brand-new students (no evaluation, no attempts) get a first-time welcome.
        isNew: tests.evaluation === 0 && attempts.length === 0,
        metrics: {
          progress: assessed.length
            ? Math.round(assessed.reduce((sum, t) => sum + t.mastery_score, 0) / assessed.length)
            : null,
          assessedTopics: assessed.length,
          avgScore: mastery.avg_test_score === null ? null : Math.round(mastery.avg_test_score),
          tests: tests.evaluation + tests.topic,
          testsBreakdown: `${tests.evaluation} evaluation · ${tests.topic} topic`,
          studyTime: formatDuration(mastery.study_time_seconds ?? 0)
        },
        performance: attempts.map((a, idx) => ({
          name: `#${idx + 1}`,
          label: attemptLabel(a),
          score: Math.round(a.score_pct ?? 0)
        })),
        topicPerformance: assessed
          .sort((a, b) => a.mastery_score - b.mastery_score)
          .map((t) => ({
            topic: t.name,
            subject: t.subject,
            state: t.state,
            score: Math.round(t.mastery_score)
          })),
        recommendations: recsData.map(r => ({
          id: r.id.toString(),
          title: r.topic_name,
          subject: r.subject_name,
          status: r.mastery_state === 'developing' ? `Developing · ${Math.round(r.mastery_score)}%` : 'Not started',
          reason: r.reason,
          topicId: r.topic_id.toString()
        })),
        recent: [...attempts].reverse().slice(0, 5).map(a => ({
          id: a.attempt_id.toString(),
          title: attemptLabel(a),
          type: `${a.kind === 'evaluation' ? 'Evaluation' : 'Topic test'} · ${Math.round(a.score_pct ?? 0)}%`,
          date: a.completed_at ? new Date(a.completed_at).toLocaleDateString() : 'N/A'
        }))
      });
      setLoading(false);
    } catch (err) {
      if (err.response?.status === 401) return;
      setError('Failed to load dashboard data. Please try again later.');
      setLoading(false);
    }
  };

  const handleDismiss = async (recId) => {
    try {
      console.log('Dismissing:', recId);
      await api.post(`/recommendations/${recId}/dismiss`);
      setData(prev => {
        const next = prev.recommendations.filter(r => r.id !== recId);
        console.log('Filtered:', next.length, 'from', prev.recommendations.length);
        return {
          ...prev,
          recommendations: next
        };
      });
    } catch (err) {
      console.error('Failed to dismiss recommendation', err);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  if (loading) {
    return (
      <div className="space-y-6">
        <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
          {[1, 2, 3, 4].map(i => (
            <div key={i} className="h-28 bg-slate-200 dark:bg-slate-700 animate-pulse rounded-xl" />
          ))}
        </div>
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="h-80 bg-slate-200 dark:bg-slate-700 animate-pulse rounded-xl" />
          <div className="h-80 bg-slate-200 dark:bg-slate-700 animate-pulse rounded-xl" />
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[50vh] text-center">
        <AlertCircle className="h-12 w-12 text-red-500 mb-4" />
        <h2 className="text-xl font-semibold mb-2 text-text-main">Oops! Something went wrong</h2>
        <p className="text-text-muted mb-6">{error}</p>
        <button 
          onClick={loadData}
          className="flex items-center gap-2 px-4 py-2 bg-sage-accent text-btn-primary-text rounded-full font-medium"
        >
          <RefreshCcw className="h-4 w-4" /> Try Again
        </button>
      </div>
    );
  }

  if (!data) return null;

  const firstName = user?.name?.trim().split(/\s+/)[0];
  const greeting = data.isNew
    ? `Welcome to LearnifyX${firstName ? `, ${firstName}` : ''}!`
    : `Welcome back${firstName ? `, ${firstName}` : ''}!`;

  if (dir) {
    return (
      <div className="space-y-8 max-w-7xl mx-auto">
        <DashboardDirection dir={dir} mastery={data.mastery} greeting={greeting} />
        <section aria-labelledby="your-stats" className="space-y-6">
          <h2 id="your-stats" className="text-xl font-black text-text-main">Your stats</h2>
          <DashboardDetails data={data} onDismiss={handleDismiss} />
        </section>
      </div>
    );
  }

  return (
    <div className="space-y-6 sm:space-y-8 max-w-7xl mx-auto animate-in fade-in slide-in-from-bottom-4">
      <div className="flex items-center justify-between">
        <h1 className="text-3xl font-extrabold text-text-main tracking-tight">{greeting}</h1>
      </div>

      <EvaluationGateCard />

      <RewardsStrip />

      <DashboardDetails data={data} onDismiss={handleDismiss} />
    </div>
  );
};

/** Metrics, charts, recommendations and recent activity (the same on every dashboard version). */
const DashboardDetails = ({ data, onDismiss: handleDismiss }) => (
    <>
      {/* Metrics Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <MetricCard
          title="Overall Progress"
          value={data.metrics.progress === null ? '—' : `${data.metrics.progress}%`}
          hint={data.metrics.assessedTopics
            ? `Avg mastery over ${data.metrics.assessedTopics} assessed topic${data.metrics.assessedTopics === 1 ? '' : 's'}`
            : 'No topics assessed yet'}
          icon={<Activity />} color="text-blue-500" />
        <MetricCard
          title="Average Score"
          value={data.metrics.avgScore === null ? '—' : `${data.metrics.avgScore}%`}
          hint="Across all completed tests"
          icon={<Award />} color="text-accent-ink" />
        <MetricCard
          title="Quizzes Completed"
          value={data.metrics.tests}
          hint={data.metrics.testsBreakdown}
          icon={<BookOpen />} color="text-purple-500" />
        <MetricCard
          title="Study Time"
          value={data.metrics.studyTime}
          hint="Time spent in tests only"
          icon={<Clock />} color="text-orange-500" />
      </div>

      {/* Charts Section */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-card-bg border border-card-border p-6 rounded-2xl">
          <h2 className="text-lg font-semibold mb-4 text-text-main">Quiz Score Trends</h2>
          <div className="h-64">
            {data.performance.length > 0 ? (
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={data.performance}>
                  <CartesianGrid strokeDasharray="3 3" stroke="var(--color-card-border)" vertical={false} />
                  <XAxis dataKey="name" axisLine={false} tickLine={false} tick={{ fill: 'var(--color-text-muted)', fontSize: 12 }} dy={10} />
                  <YAxis axisLine={false} tickLine={false} tick={{ fill: 'var(--color-text-muted)', fontSize: 12 }} domain={[0, 100]} unit="%" width={44} />
                  <RechartsTooltip
                    contentStyle={{ backgroundColor: 'var(--color-card-bg)', borderColor: 'var(--color-card-border)', color: 'var(--color-text-main)', borderRadius: '0.75rem' }}
                    labelFormatter={(name, payload) => payload?.[0] ? `${name} · ${payload[0].payload.label}` : name}
                    formatter={(value) => [`${value}%`, 'Score']} />
                  <Line type="monotone" dataKey="score" stroke="var(--color-sage-accent)" strokeWidth={3} dot={{r: 4, fill: 'var(--color-sage-accent)', strokeWidth: 0}} />
                </LineChart>
              </ResponsiveContainer>
            ) : (
              <div className="w-full h-full flex items-center justify-center text-center text-text-muted">
                No tests completed yet. Take the evaluation or a topic test to see your trend.
              </div>
            )}
          </div>
        </div>

        <div className="bg-card-bg border border-card-border p-6 rounded-2xl">
          <h2 className="text-lg font-semibold mb-4 text-text-main">Topic Performance</h2>
          <div className="h-64">
            {data.topicPerformance.length > 0 ? (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={data.topicPerformance}>
                  <CartesianGrid strokeDasharray="3 3" stroke="var(--color-card-border)" vertical={false} />
                  <XAxis dataKey="topic" axisLine={false} tickLine={false} tick={false} height={8} />
                  <YAxis axisLine={false} tickLine={false} tick={{ fill: 'var(--color-text-muted)', fontSize: 12 }} domain={[0, 100]} unit="%" width={44} />
                  <RechartsTooltip
                    cursor={{ fill: 'color-mix(in srgb, var(--color-sage-accent) 8%, transparent)' }}
                    contentStyle={{ backgroundColor: 'var(--color-card-bg)', borderColor: 'var(--color-card-border)', color: 'var(--color-text-main)', borderRadius: '0.75rem' }}
                    labelFormatter={(topic, payload) => payload?.[0] ? `${topic} (${payload[0].payload.subject})` : topic}
                    formatter={(value, _name, item) => [`${value}% · ${item.payload.state}`, 'Mastery']} />
                  <Bar dataKey="score" radius={[4, 4, 0, 0]}>
                    {data.topicPerformance.map((t) => (
                      <Cell key={t.topic} fill={STATE_COLORS[t.state] ?? 'var(--color-sage-accent)'} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            ) : (
              <div className="w-full h-full flex items-center justify-center text-center text-text-muted">
                No topics assessed yet. Your mastery per topic shows here after a test.
              </div>
            )}
          </div>
          {data.topicPerformance.length > 0 && (
            <div className="flex flex-wrap gap-4 mt-3 text-xs text-text-muted">
              {Object.entries(STATE_COLORS).map(([state, color]) => (
                <span key={state} className="inline-flex items-center gap-1.5 capitalize">
                  <span className="w-2.5 h-2.5 rounded-sm" style={{ backgroundColor: color }} /> {state}
                </span>
              ))}
              <span className="ml-auto">Weakest first · hover a bar for the topic</span>
            </div>
          )}
        </div>
      </div>

      {/* Bottom Section */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Recommendations */}
        <div className="lg:col-span-2 bg-card-bg border border-card-border p-6 rounded-2xl">
          <h2 className="text-lg font-semibold mb-4 text-text-main flex items-center gap-2">
            <Award className="h-5 w-5 text-accent-ink" /> Recommended For You
          </h2>
          {data.recommendations.length === 0 ? (
            <p className="text-text-muted text-sm">No recommendations at this time.</p>
          ) : (
            <div className="space-y-4">
              {data.recommendations.map(rec => (
                <div key={rec.id} className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 rounded-xl border border-card-border hover:border-sage-accent/50 hover:-translate-y-1 transition-all group">
                  <div className="flex items-center gap-3 min-w-0">
                    <BookOpen className="text-accent-2 shrink-0" />
                    <div>
                      <h4 className="font-medium text-text-main">{rec.title}</h4>
                      <p className="text-sm text-text-muted">{rec.subject} · {rec.status}</p>
                      <p className="text-xs text-text-muted opacity-70 italic">{rec.reason}</p>
                    </div>
                  </div>
                  <div className="flex items-center gap-4 self-end sm:self-auto shrink-0">
                    <Link to={`/topics/${rec.topicId}`} className="text-accent-ink hover:text-btn-primary text-sm font-medium flex items-center">
                      Start <ChevronRight className="h-4 w-4 ml-1" />
                    </Link>
                    <button 
                      onClick={() => handleDismiss(rec.id)}
                      aria-label="Dismiss recommendation"
                      className="text-text-muted hover:text-red-500 transition-colors"
                    >
                      Dismiss
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Recent Activity */}
        <div className="bg-card-bg border border-card-border p-6 rounded-2xl">
          <h2 className="text-lg font-semibold mb-4 text-text-main flex items-center gap-2">
            <Clock className="h-5 w-5 text-accent-ink" /> Recent Activity
          </h2>
          {data.recent.length === 0 ? (
            <p className="text-text-muted text-sm">No recent activity.</p>
          ) : (
            <ul className="space-y-3">
              {data.recent.map((item) => (
                <li key={item.id} className="flex items-start gap-3 p-3 rounded-lg border border-card-border bg-app-bg/50">
                  <span className="mt-1.5 w-2.5 h-2.5 rounded-full border-2 border-sage-accent shrink-0" />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-start justify-between gap-2">
                      <p className="font-semibold text-text-main text-sm leading-snug">{item.title}</p>
                      <time className="text-xs font-medium text-accent-ink shrink-0">{item.date}</time>
                    </div>
                    <p className="text-text-muted text-xs">{item.type}</p>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </>
);

const MetricCard = ({ title, value, hint, icon, color }) => (
  <div className="bg-card-bg border border-card-border p-5 rounded-2xl flex items-start gap-4 hover:-translate-y-1 relative overflow-hidden group transition-all">
    {/* Decorative gradient blob */}
    <div className={`absolute -right-6 -top-6 w-24 h-24 bg-current opacity-5 blur-2xl rounded-full ${color}`} />

    <div className={`p-3 rounded-xl bg-app-bg/50 shadow-sm shrink-0 ${color} transition-transform group-hover:scale-110`}>
      {icon}
    </div>
    {/* min-w-0 lets the text column shrink and wrap instead of being clipped by the card */}
    <div className="min-w-0 flex-1">
      <p className="text-sm text-text-muted font-medium leading-snug">{title}</p>
      <h3 className="text-2xl font-bold text-text-main tabular-nums">{value}</h3>
      {hint && <p className="text-xs text-text-muted mt-0.5 leading-snug">{hint}</p>}
    </div>
  </div>
);

export default DashboardPage;




