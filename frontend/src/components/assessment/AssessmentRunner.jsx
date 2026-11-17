import { useCallback, useEffect, useRef, useState } from 'react';
import { Check, ChevronLeft, ChevronRight, Clock, Loader2 } from 'lucide-react';
import { assessmentService } from '../../services/assessmentService';
import { useElapsedTimer, formatSeconds } from '../../hooks/useElapsedTimer';
import { ProgressBar } from '../ui/ProgressBar';
import QuestionRenderer from './QuestionRenderer';
import SteveHintButton from './SteveHintButton';
import { hasVisual } from '../scene/visual/visualKinds';
import { isAnswered, readDraft, saveDraft, clearDraft, readCachedResult, cacheResult } from './assessmentUtils';

/**
 * Runs an evaluation or topic test from the start endpoint's payload:
 * { attempt_id, kind, resumed, started_at, questions: [{ question_id, topic_id, qtype, prompt, options, ... }] }
 * Answers are kept by question_id and saved locally per attempt, so a resumed attempt rehydrates them.
 * onComplete(result) gets the submit response data. On 409 (already submitted) it fetches the stored result,
 * falling back to the locally cached one: onComplete(resultOrNull, { alreadySubmitted: true }).
 */
export default function AssessmentRunner({ attempt, onComplete, timeLimitSeconds = null }) {
  const { attempt_id: attemptId, questions } = attempt;
  const [draft] = useState(() => readDraft(attemptId));

  const [index, setIndex] = useState(() => Math.min(draft?.index ?? 0, questions.length - 1));
  const [answers, setAnswers] = useState(() => draft?.answers ?? {});
  const [confirming, setConfirming] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  // Seconds spent per question, accumulated whenever the learner leaves a question.
  const times = useRef(null);
  const shownAt = useRef(null);
  useEffect(() => {
    times.current ??= draft?.times ?? {};
    shownAt.current = Date.now();
  }, [draft, index]);
  const flushTime = useCallback(() => {
    const id = questions[index]?.question_id;
    if (id == null || shownAt.current == null) return;
    times.current[id] = (times.current[id] ?? 0) + (Date.now() - shownAt.current) / 1000;
    shownAt.current = Date.now();
  }, [questions, index]);

  useEffect(() => {
    saveDraft(attemptId, { index, answers, times: times.current ?? draft?.times ?? {} });
  }, [attemptId, index, answers, draft]);

  const goTo = (next) => {
    if (next < 0 || next >= questions.length || next === index) return;
    flushTime();
    setIndex(next);
    setConfirming(false);
  };

  const submit = useCallback(async () => {
    if (submitting) return;
    flushTime();
    setSubmitting(true);
    setError('');
    const payload = questions
      .filter((q) => isAnswered(answers[q.question_id]))
      .map((q) => ({
        question_id: q.question_id,
        response: answers[q.question_id],
        time_taken: Math.round(times.current?.[q.question_id] ?? 0),
      }));
    try {
      const res = await assessmentService.submit(attemptId, payload);
      clearDraft(attemptId);
      cacheResult(attemptId, res.data);
      onComplete(res.data);
    } catch (err) {
      if (err.response?.status === 409) {
        clearDraft(attemptId);
        const stored = await assessmentService.getResult(attemptId).then((r) => r.data).catch(() => null);
        onComplete(stored ?? readCachedResult(attemptId), { alreadySubmitted: true });
        return;
      }
      setError(err.response?.data?.message ?? 'Could not submit. Check your connection and try again.');
      setSubmitting(false);
    }
  }, [submitting, flushTime, questions, answers, attemptId, onComplete]);

  // Latest submit for the timer's expiry callback without restarting the timer.
  const submitRef = useRef(submit);
  useEffect(() => {
    submitRef.current = submit;
  }, [submit]);
  const onExpire = useCallback(() => submitRef.current(), []);
  const { elapsedSeconds, remainingSeconds } = useElapsedTimer({
    startedAt: attempt.started_at,
    limitSeconds: timeLimitSeconds,
    onExpire,
    running: !submitting,
  });

  const question = questions[index];
  const answeredCount = questions.filter((q) => isAnswered(answers[q.question_id])).length;
  const unanswered = questions.length - answeredCount;
  const isLast = index === questions.length - 1;
  const setAnswer = (value) => setAnswers((prev) => ({ ...prev, [question.question_id]: value }));
  const lowTime = remainingSeconds !== null && remainingSeconds <= 60;
  // The evaluation is a diagnostic, so it runs without help; topic tests keep Steve's hints.
  const hintsAllowed = attempt.kind !== 'evaluation';

  return (
    // data-steve-avoid: the wandering Steve never sits on the running test.
    <div className="space-y-6" data-steve-avoid>
      {/* Header: progress + timer */}
      <div className="bg-card-bg border border-card-border rounded-2xl p-5">
        <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
          <div>
            <p className="text-sm text-text-muted">{question.subject_name} · {question.topic_name}</p>
            <p className="font-semibold text-text-main">Question {index + 1} of {questions.length}</p>
          </div>
          <div className={`flex items-center gap-2 font-mono text-lg px-3 py-1 rounded-lg tabular-nums ${lowTime ? 'bg-red-500/15 text-red-400' : 'bg-sage-accent/10 text-accent-ink'}`}
            aria-label={remainingSeconds === null ? 'Time elapsed' : 'Time remaining'}>
            <Clock className="h-4 w-4" />
            {formatSeconds(remainingSeconds ?? elapsedSeconds)}
          </div>
        </div>
        <ProgressBar progress={(answeredCount / questions.length) * 100} color="bg-sage-accent" className="!bg-card-border" />
        <p className="text-xs text-text-muted mt-2">{answeredCount} of {questions.length} answered</p>
        <div className="flex flex-wrap gap-1.5 mt-3" aria-label="Jump to question">
          {questions.map((q, i) => {
            const done = isAnswered(answers[q.question_id]);
            return (
              <button key={q.question_id} type="button" onClick={() => goTo(i)} aria-label={`Question ${i + 1}${done ? ', answered' : ''}`}
                aria-current={i === index ? 'step' : undefined}
                className={`h-7 w-7 rounded-md text-xs font-semibold transition-colors ${
                  i === index ? 'bg-sage-accent text-btn-primary-text'
                    : done ? 'bg-sage-accent/20 text-accent-ink' : 'bg-app-bg text-text-muted hover:text-text-main border border-card-border'}`}>
                {i + 1}
              </button>
            );
          })}
        </div>
      </div>

      {/* Question */}
      <div className={hasVisual(question)
        ? 'scene-surface bg-scene-canvas rounded-scene shadow-scene p-5 sm:p-8'
        : 'bg-card-bg border border-card-border rounded-2xl p-6 sm:p-8'}>
        <QuestionRenderer key={question.question_id} question={question} value={answers[question.question_id]} onChange={setAnswer} />
        {hintsAllowed && (
          <SteveHintButton key={`hint-${question.question_id}`} topicId={question.topic_id} questionId={question.question_id} />
        )}
      </div>

      {/* Navigation */}
      <div className="flex items-center justify-between gap-3">
        <button type="button" onClick={() => goTo(index - 1)} disabled={index === 0}
          className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-full border border-card-border text-text-main font-medium hover:border-sage-accent/50 disabled:opacity-40 disabled:hover:border-card-border">
          <ChevronLeft className="h-4 w-4" /> Previous
        </button>
        {isLast ? (
          <button type="button" onClick={() => (unanswered ? setConfirming(true) : submit())} disabled={submitting}
            className="inline-flex items-center gap-1.5 px-6 py-2.5 rounded-full bg-sage-accent text-btn-primary-text font-medium hover:bg-sage-accent/90 disabled:opacity-60">
            {submitting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />}
            {submitting ? 'Submitting…' : 'Submit test'}
          </button>
        ) : (
          <button type="button" onClick={() => goTo(index + 1)}
            className="inline-flex items-center gap-1.5 px-6 py-2.5 rounded-full bg-sage-accent text-btn-primary-text font-medium hover:bg-sage-accent/90">
            Next <ChevronRight className="h-4 w-4" />
          </button>
        )}
      </div>

      {!isLast && answeredCount > 0 && (
        <div className="text-right">
          <button type="button" onClick={() => (unanswered ? setConfirming(true) : submit())} disabled={submitting}
            className="text-sm text-text-muted hover:text-text-main underline-offset-4 hover:underline">
            Finish and submit now
          </button>
        </div>
      )}

      {confirming && (
        <div className="bg-card-bg border border-yellow-500/40 rounded-2xl p-5" role="alertdialog" aria-label="Confirm submit">
          <p className="text-text-main font-medium">Submit with {unanswered} unanswered question{unanswered === 1 ? '' : 's'}?</p>
          <p className="text-sm text-text-muted mt-1">Unanswered questions score 0.</p>
          <div className="flex justify-end gap-3 mt-4">
            <button type="button" onClick={() => setConfirming(false)} className="px-4 py-2 rounded-full text-text-muted hover:text-text-main">
              Keep going
            </button>
            <button type="button" onClick={submit} disabled={submitting}
              className="inline-flex items-center gap-1.5 px-5 py-2 rounded-full bg-sage-accent text-btn-primary-text font-medium disabled:opacity-60">
              {submitting && <Loader2 className="h-4 w-4 animate-spin" />} Submit anyway
            </button>
          </div>
        </div>
      )}

      {error && <p className="text-sm text-red-400 text-right" role="alert">{error}</p>}
    </div>
  );
}
