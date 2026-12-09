import { BookOpen, Clock, Target } from 'lucide-react';
import { BarChart, Bar, CartesianGrid, Cell, ResponsiveContainer, Tooltip as RechartsTooltip, XAxis, YAxis } from 'recharts';
import { knowledgeLabel } from '../dashboard/useDashboardData';

// dash-v2 (2026-12-09): moved here from the dashboard. Your stats, knowledge by topic and recent
// tests. state = GET /ml/kt/me/state, mastery = GET /assessments/mastery (may be null).

const LEVEL_COLORS = { strong: 'var(--color-positive)', developing: '#FACC15', weak: '#F87171' };

const formatDuration = (seconds) => {
  if (!seconds) return '0m';
  if (seconds < 60) return `${seconds}s`;
  const minutes = Math.round(seconds / 60);
  return minutes < 60 ? `${minutes}m` : `${Math.floor(minutes / 60)}h ${minutes % 60}m`;
};

const attemptLabel = (a) => (a.kind === 'evaluation' ? 'Evaluation' : a.topic_name ?? 'Topic test');

/** Strong topics, tests completed, study time. Overall knowledge is the ring above it. */
export function YourStats({ state, mastery }) {
  const tests = mastery?.tests_completed ?? { evaluation: 0, topic: 0 };
  const topicCount = mastery ? (mastery.subjects ?? []).reduce((n, s) => n + s.topics.length, 0) : state.topics.length;
  return (
    <section aria-labelledby="your-stats">
      <h2 id="your-stats" className="mb-4 text-lg font-extrabold text-text-main">Your stats</h2>
      <div className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,13rem),1fr))] gap-4">
        <MetricCard title="Strong topics" value={`${state.summary?.strong ?? 0}/${topicCount}`}
          hint={`Knowledge ${state.bands?.strong_from ?? 80} and above`} icon={<Target />} tone="from-cyan-600 to-teal-700" />
        {mastery && (
          <>
            <MetricCard title="Tests completed" value={tests.evaluation + tests.topic}
              hint={`${tests.evaluation} evaluation · ${tests.topic} topic`} icon={<BookOpen />} tone="from-violet-600 to-fuchsia-700" />
            <MetricCard title="Study time" value={formatDuration(mastery.study_time_seconds ?? 0)}
              hint="Time spent in tests" icon={<Clock />} tone="from-amber-600 to-orange-700" />
          </>
        )}
      </div>
    </section>
  );
}

/** One bar per started topic, weakest first, coloured by level. */
export function KnowledgeByTopic({ state }) {
  const rows = (state.topics ?? [])
    .filter((t) => t.level !== 'unassessed' && t.knowledge != null)
    .sort((a, b) => a.knowledge - b.knowledge)
    .map((t) => ({ topic: t.topic_name, subject: t.subject_name, level: t.level, knowledge: Math.floor(t.knowledge) }));
  return (
    <section className="game-card p-5 sm:p-6" aria-labelledby="knowledge-by-topic">
      <h2 id="knowledge-by-topic" className="mb-4 text-lg font-extrabold text-text-main">Knowledge by topic</h2>
      <div className="h-60">
        {rows.length > 0 ? (
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={rows}>
              <CartesianGrid strokeDasharray="3 3" stroke="var(--color-card-border)" vertical={false} />
              <XAxis dataKey="topic" axisLine={false} tickLine={false} tick={false} height={8} />
              <YAxis axisLine={false} tickLine={false} tick={{ fill: 'var(--color-text-muted)', fontSize: 12 }} domain={[0, 100]} width={36} />
              <RechartsTooltip
                cursor={{ fill: 'color-mix(in srgb, var(--color-sage-accent) 8%, transparent)' }}
                contentStyle={{ backgroundColor: 'var(--color-card-bg)', borderColor: 'var(--color-card-border)', color: 'var(--color-text-main)', borderRadius: '0.75rem' }}
                labelFormatter={(topic, payload) => (payload?.[0] ? `${topic} (${payload[0].payload.subject})` : topic)}
                formatter={(value, _name, item) => [knowledgeLabel(value, item.payload.level), '']} separator="" />
              <Bar dataKey="knowledge" radius={[6, 6, 0, 0]}>
                {rows.map((t) => <Cell key={t.topic} fill={LEVEL_COLORS[t.level] ?? 'var(--color-sage-accent)'} />)}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        ) : (
          <div className="grid h-full place-items-center text-center text-text-muted">Your knowledge per topic shows here after your first test.</div>
        )}
      </div>
      {rows.length > 0 && (
        <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-text-muted">
          {Object.entries(LEVEL_COLORS).map(([level, color]) => (
            <span key={level} className="inline-flex items-center gap-1.5 capitalize">
              <span className="h-2.5 w-2.5 rounded-sm" style={{ backgroundColor: color }} /> {level}
            </span>
          ))}
          <span>Weakest first · hover a bar for the topic</span>
        </div>
      )}
    </section>
  );
}

/** The last five tests, newest first, each with its test score. */
export function RecentTests({ mastery }) {
  const recent = [...(mastery?.attempts ?? [])].reverse().slice(0, 5);
  return (
    <section className="game-card p-5 sm:p-6" aria-labelledby="recent-tests">
      <h2 id="recent-tests" className="mb-4 flex items-center gap-2 text-lg font-extrabold text-text-main">
        <Clock className="h-5 w-5 text-accent-ink" aria-hidden="true" /> Recent tests
      </h2>
      {recent.length === 0 ? (
        <p className="text-sm text-text-muted">No tests yet.</p>
      ) : (
        <ul className="divide-y divide-card-border/70">
          {recent.map((a) => (
            <li key={a.attempt_id} className="flex items-start justify-between gap-3 py-2.5">
              <div className="min-w-0">
                <p className="text-sm font-bold leading-snug text-text-main">{attemptLabel(a)}</p>
                <p className="text-xs text-text-muted">
                  {a.kind === 'evaluation' ? 'Evaluation' : 'Topic test'} · Test score {Math.round(a.score_pct ?? 0)}%
                </p>
              </div>
              <time className="shrink-0 text-xs font-medium text-accent-ink">
                {a.completed_at ? new Date(a.completed_at).toLocaleDateString() : 'N/A'}
              </time>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function MetricCard({ title, value, hint, icon, tone }) {
  return (
    <div className="game-card flex items-start gap-4 p-4">
      <div className={`grid h-12 w-12 shrink-0 place-items-center rounded-2xl bg-gradient-to-br text-white ${tone}`} aria-hidden="true">{icon}</div>
      <div className="min-w-0 flex-1">
        <p className="text-sm font-semibold leading-snug text-text-muted">{title}</p>
        <p className="text-2xl font-black text-text-main tabular-nums">{value}</p>
        {hint && <p className="mt-0.5 text-xs leading-snug text-text-muted">{hint}</p>}
      </div>
    </div>
  );
}
