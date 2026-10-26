import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { ArrowRight, BookOpen, ClipboardCheck, RotateCw, Sparkles, Target, Trophy } from 'lucide-react';
import { assessmentService } from '../../services/assessmentService';

const MAX_LISTED = 4;

const fmtScore = (n) => `${Math.round(Number(n))}%`;

/**
 * Dashboard nudge for the evaluation test, driven by GET /assessments/mastery:
 * before a completed evaluation it links to /assessments/evaluation; after, it
 * shows the topics to focus on and the strong ones. The evaluation is a diagnostic,
 * not mastery: focus topics are the not-yet-strong ones ranked by evaluation_score
 * (weakest first). Untested topics read "Not started", never a mastery %.
 */
export default function EvaluationGateCard() {
  const [mastery, setMastery] = useState(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let alive = true;
    assessmentService.getMastery()
      .then((res) => { if (alive) setMastery(res.data); })
      .catch(() => { if (alive) setFailed(true); });
    return () => { alive = false; };
  }, []);

  // The rest of the dashboard still works without mastery, so fail quietly.
  if (failed) return null;
  if (!mastery) return <div className="h-32 rounded-2xl bg-card-bg border border-card-border animate-pulse" />;

  const completed = (mastery.tests_completed?.evaluation ?? 0) > 0;

  if (!completed) {
    return (
      <div className="relative overflow-hidden rounded-2xl border border-sage-accent/40 bg-card-bg p-6 sm:p-7">
        <div aria-hidden="true" className="absolute -top-16 -right-16 h-48 w-48 rounded-full bg-sage-accent/15 blur-3xl" />
        <div className="relative flex flex-col md:flex-row md:items-center gap-5">
          <span className="shrink-0 h-12 w-12 rounded-xl flex items-center justify-center bg-sage-accent/15 text-accent-ink">
            <ClipboardCheck className="h-6 w-6" />
          </span>
          <div className="flex-1">
            <h2 className="text-lg font-bold text-text-main">Take your evaluation to unlock your personalized path</h2>
            <p className="mt-1 text-sm text-text-muted">
              A short mixed test across your semester's topics. It finds your weak and strong topics so Steve knows where to start.
            </p>
          </div>
          <Link
            to="/assessments/evaluation"
            className="shrink-0 inline-flex items-center justify-center gap-2 px-6 py-2.5 rounded-full bg-sage-accent text-btn-primary-text font-medium hover:bg-sage-accent/90"
          >
            Start your evaluation <ArrowRight className="h-4 w-4" />
          </Link>
        </div>
      </div>
    );
  }

  const topics = (mastery.subjects ?? []).flatMap((s) => s.topics.map((t) => ({ ...t, subject: s.subject })));
  // Topics without a diagnostic (skipped or added since) sort after diagnosed ones.
  const diagnostic = (t) => t.evaluation_score ?? Infinity;
  const focus = topics
    .filter((t) => t.state !== 'strong' && (t.evaluation_score !== null || t.state !== 'unassessed'))
    .sort((a, b) => diagnostic(a) - diagnostic(b) || a.mastery_score - b.mastery_score)
    .slice(0, MAX_LISTED);
  const strong = topics.filter((t) => t.state === 'strong');

  return (
    <div className="rounded-2xl border border-card-border bg-card-bg p-6 sm:p-7">
      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 text-lg font-bold text-text-main">
            <Trophy className="h-5 w-5 text-accent-ink" /> Topics to focus on
          </h2>
          <p className="mt-1 text-sm text-text-muted">Ranked by your evaluation, weakest first. Start with these, Steve will teach them first.</p>
        </div>
        <Link to="/assessments/evaluation" className="shrink-0 inline-flex items-center gap-1.5 text-sm text-text-muted hover:text-text-main">
          <RotateCw className="h-4 w-4" /> Retake evaluation
        </Link>
      </div>

      {focus.length > 0 ? (
        <ul className="mt-5 grid gap-3 xl:grid-cols-2">
          {focus.map((t) => {
            const status = t.state === 'unassessed'
              ? 'Not started · start here'
              : `${fmtScore(t.mastery_score)} mastery`;
            return (
            <li key={t.topic_id} className="flex items-center justify-between gap-3 rounded-xl border border-card-border p-4">
              <div className="min-w-0">
                <p className="font-medium text-text-main truncate" title={t.name}>{t.name}</p>
                <p className="text-xs text-text-muted truncate" title={`${t.subject} · ${status}`}>
                  {t.subject} · {status}
                </p>
              </div>
              <Link
                to={`/topics/${t.topic_id}`}
                className="shrink-0 inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-sage-accent text-btn-primary-text text-sm font-medium hover:bg-sage-accent/90"
              >
                <BookOpen className="h-4 w-4" /> Learn
              </Link>
            </li>
            );
          })}
        </ul>
      ) : (
        <p className="mt-5 flex items-center gap-2 text-sm text-text-muted">
          <Sparkles className="h-4 w-4 text-positive" /> Every topic you've tested is strong, nice work.
        </p>
      )}

      {strong.length > 0 && (
        <div className="mt-5">
          <p className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-text-muted">
            <Target className="h-3.5 w-3.5 text-positive" /> Strong ({strong.length})
          </p>
          <div className="mt-2 flex flex-wrap gap-2">
            {strong.map((t) => (
              <span key={t.topic_id} className="px-2.5 py-1 rounded-full text-xs font-medium bg-sage-accent/15 text-accent-ink">{t.name}</span>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
