import { displayPrompt } from '../scene/visual/visualKinds';
import { useState } from 'react';
import { Link } from 'react-router';
import { BookOpen, Check, CheckCircle2, Flame, ListChecks, Medal, Minus, Sparkles, Target, TrendingUp, Trophy, X } from 'lucide-react';
import { steveEvents } from '../steve/steveBus';
import { ProgressBar } from '../ui/ProgressBar';
import { MASTERY_STYLES } from './masteryStyles';

const fmtScore = (n) => `${Math.round(Number(n) * 10) / 10}%`;
// Topic-test buckets are decided by mastery, so show mastery next to them (older cached results only have score).
const masteryOf = (t) => Number(t.mastery_score ?? t.score);
// Final pass A2: an evaluation topic shows its starting knowledge and level (t.start from the server),
// the same number and label the dashboard shows until a topic test gives more evidence.
const startOf = (t) => t.start ?? null;
const fmtKnowledgeValue = (v) => (v == null ? '—' : `Knowledge ${Math.floor(Number(v))}`);
const correctText = (t) => (t.count ? `${t.correct ?? 0}/${t.count} correct${t.answered < t.count ? ` · ${t.count - t.answered} not answered` : ''}` : null);

/** An evaluation topic's starting knowledge level (a knowledge word, like the dashboard's). */
function EvaluationLevel({ state }) {
  const s = MASTERY_STYLES[state] ?? MASTERY_STYLES.unassessed;
  return <span className={`inline-flex px-2.5 py-0.5 rounded-full text-xs font-semibold ${s.badge}`}>{s.label}</span>;
}

function TopicList({ title, icon: Icon, topics, empty, tone, valueOf, valueTitle, fmt = fmtScore }) {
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
              <span className="text-text-muted tabular-nums" title={valueTitle}>{fmt(valueOf(t))}</span>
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
 * Topic tests only: which questions were right or wrong (never the answer key). Tapping one gets
 * Steve's reaction; a wrong one offers to walk through it in his chat.
 */
function AnswerReview({ answers, questions = [] }) {
  const [selected, setSelected] = useState(null);
  const promptOf = new Map(questions.map((q) => [q.question_id, displayPrompt(q.prompt)]));
  const pick = (a) => {
    setSelected(a.question_id);
    if (a.is_correct) steveEvents.onAnswerCorrect({ questionId: a.question_id });
    else steveEvents.onAnswerWrong({ questionId: a.question_id, skipped: !a.answered, prompt: promptOf.get(a.question_id) });
  };
  const current = answers.find((a) => a.question_id === selected);

  return (
    <div className="bg-card-bg border border-card-border rounded-2xl p-5">
      <h3 className="font-semibold text-text-main">Your answers</h3>
      <p className="text-xs text-text-muted mb-3">Tap a question to hear what Steve thinks.</p>
      <div className="flex flex-wrap gap-2">
        {answers.map((a, i) => {
          const Icon = a.is_correct ? Check : a.answered ? X : Minus;
          const tone = a.is_correct
            ? 'border-positive/40 bg-positive/10 text-positive'
            : 'border-red-400/40 bg-red-500/10 text-red-400';
          return (
            <button key={a.question_id} type="button" onClick={() => pick(a)} aria-pressed={selected === a.question_id}
              aria-label={`Question ${i + 1}: ${a.is_correct ? 'correct' : a.answered ? 'incorrect' : 'skipped'}`}
              className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-sm font-semibold ${tone} ${selected === a.question_id ? 'ring-2 ring-sage-accent' : ''}`}>
              <Icon className="h-4 w-4" /> Q{i + 1}
            </button>
          );
        })}
      </div>
      {current && promptOf.get(current.question_id) && (
        <p className="mt-3 text-sm text-text-muted line-clamp-2">
          <span className="text-text-main font-medium">{current.is_correct ? 'Correct' : current.answered ? 'Not quite' : 'Skipped'}:</span>{' '}
          {promptOf.get(current.question_id)}
        </p>
      )}
    </div>
  );
}

/**
 * Renders POST /assessments/:attemptId/submit's data:
 * { attempt_id, kind, overall_pct, correct_count, total_questions, topics[], weak[], developing[], strong[], skipped[] }
 * Topic tests also carry answers[{ question_id, position, is_correct, answered }].
 * topics[].score is this test's score for the topic; mastery_score/state is the topic's mastery after it.
 */
export default function AssessmentResults({ result, questions }) {
  const isEvaluation = result.kind === 'evaluation';
  const valueOf = isEvaluation ? (t) => startOf(t)?.knowledge ?? Number(t.score) : masteryOf;
  const valueTitle = isEvaluation ? 'Starting knowledge, from this evaluation' : 'Topic mastery';
  const fmt = isEvaluation ? fmtKnowledgeValue : fmtScore;
  const weakest = [...result.weak].sort((a, b) => valueOf(a) - valueOf(b));
  const skipped = result.skipped ?? [];

  return (
    <div className="space-y-6">
      <div className="bg-card-bg border border-card-border rounded-2xl p-6 sm:p-8 text-center">
        <Trophy className="h-10 w-10 text-accent-ink mx-auto mb-3" />
        <p className="text-sm uppercase tracking-wide text-text-muted">{isEvaluation ? 'Evaluation result' : 'Topic test result'}</p>
        <p className="text-5xl font-bold text-text-main my-2 tabular-nums">{fmtScore(result.overall_pct)}</p>
        <p className="text-text-muted">
          {result.correct_count} of {result.total_questions} fully correct
          {' · '}partial credit counts toward your score
        </p>
        {result.xp_awarded != null && (
          <div className="mt-4 flex flex-wrap justify-center gap-2 text-sm font-semibold">
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-sage-accent/15 text-accent-ink">
              <Sparkles className="h-4 w-4" /> +{result.xp_awarded} XP
            </span>
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-orange-500/15 text-orange-400">
              <Flame className="h-4 w-4" /> {result.current_streak}-day streak
            </span>
            {result.quest_xp > 0 && (
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-positive/10 text-positive">
                <Target className="h-4 w-4" /> +{result.quest_xp} quest XP
              </span>
            )}
            {result.level && (
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-accent-2/15 text-pub-violet-bright">
                <Trophy className="h-4 w-4" /> Level {result.level.level}{result.level_up ? ' · level up!' : ''}
              </span>
            )}
          </div>
        )}
        {result.xp_awarded === 0 && (
          <p className="text-xs text-text-muted mt-2">
            {result.kind === 'topic'
              ? 'Retakes earn XP only when you beat your best score.'
              : 'Evaluation XP is paid on your first evaluation only; your diagnostic still updated.'}
          </p>
        )}
      </div>

      {result.newly_earned_badges?.length > 0 && (
        <div className="bg-card-bg border border-yellow-500/40 rounded-2xl p-5 flex items-start gap-4">
          <Medal className="h-8 w-8 text-yellow-400 shrink-0" />
          <div>
            <p className="font-semibold text-text-main">
              New badge{result.newly_earned_badges.length > 1 ? 's' : ''} earned!
            </p>
            <ul className="text-sm text-text-muted mt-1 space-y-0.5">
              {result.newly_earned_badges.map((b) => (
                <li key={b.key}><span className="text-text-main font-medium">{b.name}</span> · {b.description}</li>
              ))}
            </ul>
          </div>
        </div>
      )}

      {result.answers?.length > 0 && <AnswerReview answers={result.answers} questions={questions} />}

      {isEvaluation && weakest.length > 0 && (
        <div className="bg-card-bg border border-sage-accent/40 rounded-2xl p-6">
          <h3 className="flex items-center gap-2 text-lg font-semibold text-text-main mb-1">
            <Target className="h-5 w-5 text-accent-ink" /> Start with your weak topics
          </h3>
          <p className="text-sm text-text-muted mb-4">Steve will teach these first. Learn the lesson, then check yourself.</p>
          <div className="space-y-3">
            {weakest.map((t) => (
              <div key={t.topic_id} className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 rounded-xl border border-card-border">
                <div>
                  <p className="font-medium text-text-main">{t.name}</p>
                  <p className="text-xs text-text-muted">{t.subject} · {[correctText(t), fmt(valueOf(t))].filter(Boolean).join(' · ')}</p>
                </div>
                <div className="flex gap-2">
                  <Link to={`/topics/${t.topic_id}`}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-sage-accent text-btn-primary-text text-sm font-medium hover:bg-sage-accent/90">
                    <BookOpen className="h-4 w-4" /> Learn
                  </Link>
                  {result.topics_with_test?.includes(t.topic_id) && (
                    <Link to={`/assessments/topic/${t.topic_id}`}
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full border border-card-border text-sm font-medium text-text-main hover:border-sage-accent/50">
                      <ListChecks className="h-4 w-4" /> Topic test
                    </Link>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* decision #6: Weak / Developing / Strong describe knowledge, so only the evaluation groups topics by them;
          a topic or class test shows each topic's score as a number below. */}
      {isEvaluation && <div className="grid gap-4 md:grid-cols-3">
        <TopicList title="Weak" icon={Target} topics={result.weak} empty="No weak topics." tone="text-red-400" valueOf={valueOf} valueTitle={valueTitle} fmt={fmt} />
        <TopicList title="Developing" icon={TrendingUp} topics={result.developing ?? []} empty="Nothing in the middle." tone="text-yellow-400" valueOf={valueOf} valueTitle={valueTitle} fmt={fmt} />
        <TopicList title="Strong" icon={CheckCircle2} topics={result.strong} empty="Keep going - strong topics show here." tone="text-positive" valueOf={valueOf} valueTitle={valueTitle} fmt={fmt} />
      </div>}
      {skipped.length > 0 && (
        <p className="text-sm text-text-muted">
          {isEvaluation
            ? `Not answered, so not assessed yet: ${skipped.map((t) => t.name).join(', ')}.`
            : `Skipped, so not scored: ${skipped.map((t) => t.name).join(', ')}. Their mastery is unchanged.`}
        </p>
      )}

      <div className="bg-card-bg border border-card-border rounded-2xl p-6">
        <h3 className="font-semibold text-text-main mb-1">Per-topic breakdown</h3>
        <p className="text-xs text-text-muted mb-4">
          {isEvaluation
            ? 'Where you start. Knowledge here is your starting estimate from this evaluation, the same number your dashboard shows until a topic test tells us more. It does not count toward mastery; topic tests do.'
            : 'Your score in each topic on this test.'}
        </p>
        <ul className="space-y-4">
          {result.topics.map((t) => {
            const state = isEvaluation && !t.skipped ? (startOf(t)?.level ?? 'unassessed') : t.state;
            // a test score has no level word or level colour (decision #6)
            const style = isEvaluation ? (MASTERY_STYLES[state] ?? MASTERY_STYLES.unassessed) : { bar: 'bg-sage-accent' };
            return (
              <li key={t.topic_id}>
                <div className="flex flex-wrap items-center justify-between gap-2 mb-1.5">
                  <div>
                    <span className="text-text-main font-medium">{t.name}</span>
                    <span className="text-xs text-text-muted ml-2">{t.subject}</span>
                  </div>
                  <div className="flex items-center gap-3">
                    <span className="text-xs text-text-muted tabular-nums">
                      {isEvaluation
                        ? (t.skipped ? 'Not answered' : [correctText(t), fmtKnowledgeValue(startOf(t)?.knowledge)].filter(Boolean).join(' · '))
                        : t.skipped ? 'Skipped' : `Score ${fmtScore(t.score)}`}
                    </span>
                    {isEvaluation && <EvaluationLevel state={state} />}
                  </div>
                </div>
                <ProgressBar progress={isEvaluation ? (t.skipped ? 0 : Number(startOf(t)?.knowledge ?? 0)) : (t.skipped ? 0 : Number(t.score ?? 0))} color={style.bar} className="!bg-card-border" />
              </li>
            );
          })}
        </ul>
      </div>
    </div>
  );
}
