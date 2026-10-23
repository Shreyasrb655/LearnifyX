import { Link } from 'react-router';
import { BookOpen, CheckCircle2, ListChecks, Target, TrendingUp, Trophy } from 'lucide-react';
import { ProgressBar } from '../ui/ProgressBar';
import { MasteryBadge } from './MasteryBadge';
import { MASTERY_STYLES } from './masteryStyles';

const fmtScore = (n) => `${Math.round(Number(n) * 10) / 10}%`;
// Buckets are decided by mastery, so show mastery next to them (older cached results only have score).
const masteryOf = (t) => Number(t.mastery_score ?? t.score);

function TopicList({ title, icon: Icon, topics, empty, tone }) {
  return (
    <div className="bg-card-bg border border-card-border rounded-2xl p-5">
      <h3 className={`flex items-center gap-2 font-semibold mb-3 ${tone}`}>
        <Icon className="h-4 w-4" /> {title} <span className="text-text-muted font-normal">({topics.length})</span>
      </h3>
      {topics.length ? (
        <ul className="space-y-2">
          {topics.map((t) => (
            <li key={t.topic_id} className="flex justify-between gap-3 text-sm">
              <span className="text-text-main">{t.name}</span>
              <span className="text-text-muted tabular-nums" title="Topic mastery">{fmtScore(masteryOf(t))}</span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-sm text-text-muted">{empty}</p>
      )}
    </div>
  );
}

/**
 * Renders POST /assessments/:attemptId/submit's data:
 * { attempt_id, kind, overall_pct, correct_count, total_questions, topics[], weak[], developing[], strong[], skipped[] }
 * topics[].score is this test's score for the topic; mastery_score/state is the topic's mastery after it.
 */
export default function AssessmentResults({ result }) {
  const isEvaluation = result.kind === 'evaluation';
  const weakest = [...result.weak].sort((a, b) => masteryOf(a) - masteryOf(b));
  const skipped = result.skipped ?? [];

  return (
    <div className="space-y-6">
      <div className="bg-card-bg border border-card-border rounded-2xl p-6 sm:p-8 text-center">
        <Trophy className="h-10 w-10 text-sage-accent mx-auto mb-3" />
        <p className="text-sm uppercase tracking-wide text-text-muted">{isEvaluation ? 'Evaluation result' : 'Topic test result'}</p>
        <p className="text-5xl font-bold text-text-main my-2 tabular-nums">{fmtScore(result.overall_pct)}</p>
        <p className="text-text-muted">
          {result.correct_count} of {result.total_questions} fully correct
          {' · '}partial credit counts toward your score
        </p>
      </div>

      {isEvaluation && weakest.length > 0 && (
        <div className="bg-card-bg border border-sage-accent/40 rounded-2xl p-6">
          <h3 className="flex items-center gap-2 text-lg font-semibold text-text-main mb-1">
            <Target className="h-5 w-5 text-sage-accent" /> Start with your weak topics
          </h3>
          <p className="text-sm text-text-muted mb-4">Koji will teach these first. Learn the lesson, then take the topic test.</p>
          <div className="space-y-3">
            {weakest.map((t) => (
              <div key={t.topic_id} className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 rounded-xl border border-card-border">
                <div>
                  <p className="font-medium text-text-main">{t.name}</p>
                  <p className="text-xs text-text-muted">{t.subject} · mastery {fmtScore(masteryOf(t))}</p>
                </div>
                <div className="flex gap-2">
                  <Link to={`/topics/${t.topic_id}`}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-sage-accent text-btn-primary-text text-sm font-medium hover:bg-sage-accent/90">
                    <BookOpen className="h-4 w-4" /> Learn
                  </Link>
                  <Link to={`/assessments/topic/${t.topic_id}`}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full border border-card-border text-sm font-medium text-text-main hover:border-sage-accent/50">
                    <ListChecks className="h-4 w-4" /> Topic test
                  </Link>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      <div className="grid gap-4 md:grid-cols-3">
        <TopicList title="Weak" icon={Target} topics={result.weak} empty="No weak topics." tone="text-red-400" />
        <TopicList title="Developing" icon={TrendingUp} topics={result.developing ?? []} empty="Nothing in the middle." tone="text-yellow-400" />
        <TopicList title="Strong" icon={CheckCircle2} topics={result.strong} empty="Keep going - strong topics show here." tone="text-sage-accent" />
      </div>
      {skipped.length > 0 && (
        <p className="text-sm text-text-muted">
          Skipped, so not scored: {skipped.map((t) => t.name).join(', ')}. Their mastery is unchanged.
        </p>
      )}

      <div className="bg-card-bg border border-card-border rounded-2xl p-6">
        <h3 className="font-semibold text-text-main mb-1">Per-topic breakdown</h3>
        <p className="text-xs text-text-muted mb-4">The badge and bar show your topic mastery; the test score is this attempt only.</p>
        <ul className="space-y-4">
          {result.topics.map((t) => {
            const style = MASTERY_STYLES[t.state] ?? MASTERY_STYLES.unassessed;
            return (
              <li key={t.topic_id}>
                <div className="flex flex-wrap items-center justify-between gap-2 mb-1.5">
                  <div>
                    <span className="text-text-main font-medium">{t.name}</span>
                    <span className="text-xs text-text-muted ml-2">{t.subject}</span>
                  </div>
                  <div className="flex items-center gap-3">
                    <span className="text-xs text-text-muted tabular-nums">
                      {t.skipped ? 'Skipped' : `Test ${fmtScore(t.score)}`}
                    </span>
                    <MasteryBadge state={t.state} score={masteryOf(t)} />
                  </div>
                </div>
                <ProgressBar progress={masteryOf(t)} color={style.bar} className="!bg-card-border" />
              </li>
            );
          })}
        </ul>
      </div>
    </div>
  );
}
