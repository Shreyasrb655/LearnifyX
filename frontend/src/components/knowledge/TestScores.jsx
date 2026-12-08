import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip as RechartsTooltip, XAxis, YAxis } from 'recharts';
import { ClipboardCheck } from 'lucide-react';
import StackTable from '../common/StackTable.jsx';

// Phase 15 Part 2: topic-test scores live here, on the Progress report, always labelled
// "Test score". Everywhere else a topic shows its knowledge estimate. Data: /assessments/mastery.

const pct = (n) => (n == null ? '—' : `${Math.round(Number(n))}%`);
const attemptLabel = (a) => (a.kind === 'evaluation' ? 'Evaluation' : a.topic_name ?? 'Topic test');

export default function TestScores({ mastery }) {
  const attempts = mastery?.attempts ?? [];
  const trend = attempts.map((a, i) => ({ name: `#${i + 1}`, label: attemptLabel(a), score: Math.round(a.score_pct ?? 0) }));
  const topics = (mastery?.subjects ?? [])
    .flatMap((s) => s.topics.map((t) => ({ ...t, subject: s.subject })))
    .filter((t) => (t.attempts_count ?? 0) > 0 || t.best_topic_test_score != null);

  return (
    <section className="game-card p-5 sm:p-6" aria-labelledby="test-scores">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0">
          <h2 id="test-scores" className="flex items-center gap-2 text-lg font-extrabold text-text-main">
            <ClipboardCheck className="h-5 w-5 text-accent-ink" aria-hidden="true" /> Test scores
          </h2>
          <p className="mt-1 max-w-2xl text-sm text-text-muted">
            What you scored in your tests. Your knowledge numbers above come from every answer you've given, so they can differ from a single test score.
          </p>
        </div>
        <div className="shrink-0 rounded-2xl border-2 border-card-border bg-app-bg/40 px-4 py-2 text-right">
          <p className="text-xs font-semibold text-text-muted">Average test score</p>
          <p className="text-2xl font-black text-text-main tabular-nums">{pct(mastery?.avg_test_score)}</p>
        </div>
      </div>

      <div className="mt-5 h-56">
        {trend.length > 0 ? (
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={trend}>
              <CartesianGrid strokeDasharray="3 3" stroke="var(--color-card-border)" vertical={false} />
              <XAxis dataKey="name" axisLine={false} tickLine={false} tick={{ fill: 'var(--color-text-muted)', fontSize: 12 }} dy={8} />
              <YAxis axisLine={false} tickLine={false} tick={{ fill: 'var(--color-text-muted)', fontSize: 12 }} domain={[0, 100]} unit="%" width={44} />
              <RechartsTooltip
                contentStyle={{ backgroundColor: 'var(--color-card-bg)', borderColor: 'var(--color-card-border)', color: 'var(--color-text-main)', borderRadius: '0.75rem' }}
                labelFormatter={(name, payload) => (payload?.[0] ? `${name} · ${payload[0].payload.label}` : name)}
                formatter={(value) => [`${value}%`, 'Test score']} />
              <Line type="monotone" dataKey="score" stroke="var(--color-pub-blue-bright)" strokeWidth={3} dot={{ r: 4, fill: 'var(--color-pub-blue-bright)', strokeWidth: 0 }} />
            </LineChart>
          </ResponsiveContainer>
        ) : (
          <div className="grid h-full place-items-center text-center text-text-muted">No tests yet. Take the evaluation or a topic test to see your scores.</div>
        )}
      </div>

      {topics.length > 0 && (
        <StackTable className="mt-5 overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b-2 border-card-border text-text-muted">
                <th className="py-2 pr-4 font-semibold">Topic</th>
                <th className="py-2 pr-4 font-semibold">Subject</th>
                <th className="py-2 pr-4 font-semibold text-right">Best test score</th>
                <th className="py-2 pr-4 font-semibold text-right">Last test score</th>
                <th className="py-2 font-semibold text-right">Tests</th>
              </tr>
            </thead>
            <tbody>
              {topics.map((t) => (
                <tr key={t.topic_id} className="border-b border-card-border/60 last:border-0">
                  <td className="py-2.5 pr-4 font-bold text-text-main">{t.name}</td>
                  <td className="py-2.5 pr-4 text-text-muted">{t.subject}</td>
                  <td className="py-2.5 pr-4 text-right font-bold text-text-main tabular-nums">{pct(t.best_topic_test_score)}</td>
                  <td className="py-2.5 pr-4 text-right text-text-main tabular-nums">{pct(t.last_topic_test_score)}</td>
                  <td className="py-2.5 text-right text-text-muted tabular-nums">{t.attempts_count ?? 0}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </StackTable>
      )}
    </section>
  );
}
