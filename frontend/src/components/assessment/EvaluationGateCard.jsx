import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { ArrowRight, BookOpen, ClipboardCheck, Map, Sparkles, Target } from 'lucide-react';
import { assessmentService } from '../../services/assessmentService';

const MAX_LISTED = 6;

const fmtScore = (n) => `${Math.round(Number(n))}%`;

/**
 * Dashboard card for the one-time evaluation, driven by GET /assessments/mastery. Until an
 * evaluation is completed it's the only way in (with the post-signup step; the sidebar has no
 * Evaluation entry). After, it becomes the student's personalized roadmap: the not-yet-strong
 * topics as an ordered path, ranked by evaluation_score (weakest first), each linking to its
 * lesson. The evaluation is a diagnostic, not mastery: untested topics read "Not started",
 * never a mastery %. Retaking lives in Profile.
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
  const path = topics
    .filter((t) => t.state !== 'strong' && (t.evaluation_score !== null || t.state !== 'unassessed'))
    .sort((a, b) => diagnostic(a) - diagnostic(b) || a.mastery_score - b.mastery_score);
  const steps = path.slice(0, MAX_LISTED);
  const strong = topics.filter((t) => t.state === 'strong');

  return (
    <div className="rounded-2xl border border-card-border bg-card-bg p-6 sm:p-7">
      <h2 className="flex items-center gap-2 text-lg font-bold text-text-main">
        <Map className="h-5 w-5 text-accent-ink" /> Your personalized roadmap
      </h2>
      <p className="mt-1 text-sm text-text-muted">
        Built from your evaluation, weakest topics first. Work through them in order, Steve will teach each one.
      </p>

      {steps.length > 0 ? (
        <ol className="mt-5 space-y-3" aria-label="Roadmap steps">
          {steps.map((t, i) => {
            const status = t.state === 'unassessed'
              ? 'Not started'
              : `${fmtScore(t.mastery_score)} mastery`;
            return (
              <li key={t.topic_id} className={`flex items-center gap-4 rounded-xl border p-4 ${
                i === 0 ? 'border-sage-accent/50 bg-sage-accent/5' : 'border-card-border'}`}>
                <span aria-hidden="true" className={`shrink-0 h-8 w-8 rounded-full flex items-center justify-center text-sm font-bold tabular-nums ${
                  i === 0 ? 'bg-sage-accent text-btn-primary-text' : 'bg-sage-accent/15 text-accent-ink'}`}>
                  {i + 1}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="font-medium text-text-main truncate" title={t.name}>
                    <span className="sr-only">Step {i + 1}: </span>{t.name}
                  </p>
                  <p className="text-xs text-text-muted truncate" title={`${t.subject} · ${status}`}>
                    {t.subject} · {status}{i === 0 ? ' · start here' : ''}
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
        </ol>
      ) : strong.length > 0 ? (
        <p className="mt-5 flex items-center gap-2 text-sm text-text-muted">
          <Sparkles className="h-4 w-4 text-positive" /> Every topic you've tested is strong, nice work.
        </p>
      ) : (
        <p className="mt-5 text-sm text-text-muted">
          Your evaluation didn't cover any topics yet, so there's no roadmap to show.{' '}
          <Link to="/subjects" className="text-accent-ink hover:underline underline-offset-4">Browse your subjects</Link> to start learning.
        </p>
      )}
      {path.length > steps.length && (
        <p className="mt-3 text-xs text-text-muted">
          +{path.length - steps.length} more after these. Finish a step's topic test and the next one moves up.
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
