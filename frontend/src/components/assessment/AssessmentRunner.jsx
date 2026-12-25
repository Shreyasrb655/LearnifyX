import TestMessages from '../live/TestMessages';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Check, ChevronLeft, ChevronRight, Clock, Loader2 } from 'lucide-react';
import { assessmentService } from '../../services/assessmentService';
import { useElapsedTimer, formatSeconds } from '../../hooks/useElapsedTimer';
import { ProgressBar } from '../ui/ProgressBar';
import QuestionRenderer from './QuestionRenderer';
import SteveHintButton from './SteveHintButton';
import { hasVisual } from '../scene/visual/visualKinds';
import { isAnswered, readDraft, saveDraft, startingAnswers, clearDraft, cacheResult, savedAtStart, settledIds } from './assessmentUtils';
import { useEndedByAdmin, useLiveTest } from '../live/useLiveTest';
import { finishedElsewhere, useMovedHandIn } from '../live/movedTest';
import TestMoved from '../live/TestMoved';
import { LiveTestNotice } from '../live/LiveTestNotice';
import { TabWarningModal } from '../live/TabWarningModal';

/**
 * Runs an evaluation or topic test from the start endpoint's payload:
 * { attempt_id, kind, resumed, started_at, questions: [{ question_id, topic_id, qtype, prompt, options, ... }] }
 * Answers are kept by question_id and saved locally per attempt, so a resumed attempt rehydrates them.
 * onComplete(result) gets the submit response data. On 409 (already submitted) it fetches the stored result,
 * falling back to the locally cached one: onComplete(resultOrNull, { alreadySubmitted: true }).
 * vibrant: the page sits on a vibrant topic canvas (.scene-vibrant), so the header, progress, chips and
 * navigation use the chunky scene styles instead of the dark app cards.
 * onContinue opens the test here again after it was opened somewhere else (TestMoved).
 */
export default function AssessmentRunner({ attempt, onComplete, onContinue, timeLimitSeconds = null, vibrant = false }) {
  const { attempt_id: attemptId, questions } = attempt;
  const [draft] = useState(() => readDraft(attemptId));

  const [index, setIndex] = useState(() => Math.min(draft?.index ?? 0, questions.length - 1));
  const [answers, setAnswers] = useState(() => startingAnswers(attempt, draft));
  const [firstSaved] = useState(() => savedAtStart(attempt));
  const saved = useRef(firstSaved); // what the server confirmed last (useLiveTest)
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

  const opening = useRef(true); // the first save of this page takes the place of the draft it started from
  const keepDraft = useCallback(() => {
    saveDraft(attemptId, { index, answers, times: times.current ?? draft?.times ?? {}, saved: saved.current, page: attempt.page, seen: attempt.written_by ?? {} }, { opening: opening.current });
    opening.current = false;
  }, [attemptId, attempt.page, attempt.written_by, index, answers, draft]);
  useEffect(() => { keepDraft(); }, [keepDraft]);

  const goTo = (next) => {
    if (next < 0 || next >= questions.length || next === index) return;
    flushTime();
    setIndex(next);
    setConfirming(false);
  };

  // final-pass B4: a ref, not only state, so a double tap in one frame sends one request.
  const sending = useRef(false);
  // Phase 13 C: a monitored test (topic visual test) is timed and watched live by admins.
  const live = useLiveTest({ attempt, index, answers, saved, onConfirmed: () => { if (!sending.current) keepDraft(); } });
  const { stop, moved, extend, handsIn, resend } = live;
  const limitSeconds = live.limitSeconds ?? timeLimitSeconds;
  // Handed in here, ended by a teacher, handed in somewhere else: whichever is first, once.
  const over = useRef(false);
  const complete = useCallback((...args) => { if (!over.current) { over.current = true; onComplete(...args); } }, [onComplete]);
  const expired = useRef(false); // the timer handed in; also when that failed and the student presses the button
  const submit = useCallback(async ({ timedOut = false } = {}) => {
    if (submitting || sending.current || moved) return; // paused: useMovedHandIn asks for what is saved
    if (timedOut === true) expired.current = true;
    sending.current = true;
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
      const res = await assessmentService.submit(attemptId, payload, expired.current ? settledIds(questions, answers, null, saved.current) : null, { page: attempt.page, timeLimit: expired.current ? limitSeconds : null, no: handsIn() });
      clearDraft(attemptId);
      cacheResult(attemptId, res.data);
      complete(res.data, { timedOut: timedOut === true });
    } catch (err) {
      const refused = err.response?.data?.code === 'TEST_MOVED'; // open somewhere else since: nothing from here was handed in
      const goesOn = err.response?.data?.code === 'TEST_RUNNING'; // a teacher added time at the moment it ran out
      if (err.response?.status === 409 && !refused && !goesOn) { await finishedElsewhere(attemptId, complete); return; }
      if (refused) stop();
      else if (goesOn) { expired.current = false; extend(err.response.data.time_limit_seconds); }
      else setError(err.response?.data?.message ?? 'Could not submit. Check your connection and try again.');
      sending.current = false;
      setSubmitting(false);
      if (!refused) resend();
    }
  }, [submitting, moved, flushTime, questions, answers, attemptId, attempt.page, limitSeconds, extend, complete, stop, handsIn, resend]);

  // Latest submit for the timer's expiry callback without restarting the timer.
  const submitRef = useRef(submit);
  useEffect(() => {
    submitRef.current = submit;
  }, [submit]);
  const onExpire = useCallback(() => submitRef.current({ timedOut: true }), []);
  useEndedByAdmin(live.ended, attemptId, complete);
  const { elapsedSeconds, remainingSeconds } = useElapsedTimer({
    startedAt: attempt.started_at,
    serverTime: attempt.server_time,
    limitSeconds,
    onExpire,
    running: !submitting,
  });
  useMovedHandIn({ moved: live.moved, timeIsUp: remainingSeconds === 0, attempt, extend, onComplete: complete });

  const question = questions[index];
  const answeredCount = questions.filter((q) => isAnswered(answers[q.question_id])).length;
  const unanswered = questions.length - answeredCount;
  const isLast = index === questions.length - 1;
  // While the test is being handed in nothing changes: the question is inert, and this is for a change in the same moment.
  const setAnswer = (value) => { if (!sending.current) setAnswers((prev) => ({ ...prev, [question.question_id]: value })); };
  const lowTime = remainingSeconds !== null && remainingSeconds <= 60;
  // The evaluation is a diagnostic and a class test is an exam, so they run without help; topic
  // tests keep Steve's hints.
  // logic-fixes 1.2: no hints in any monitored test (class tests, visual topic tests, evaluation).
  const hintsAllowed = attempt.kind === 'topic' && attempt.test_pool !== 'visual';

  if (live.moved) return <TestMoved attemptId={attemptId} remainingSeconds={remainingSeconds} vibrant={vibrant} onContinue={onContinue} onComplete={complete} />;
  return (
    // data-steve-avoid: the wandering Steve never sits on the running test.
    <div className="space-y-6" data-steve-avoid>
      <TabWarningModal warning={live.warning} onClose={live.dismissWarning} />
      <TestMessages messages={live.messages} onSeen={live.markSeen} />
      {/* Header: progress + timer */}
      <div className={vibrant ? 'scene-card edge-result p-5' : 'bg-card-bg border border-card-border rounded-2xl p-5'} data-testid="test-header">
        <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
          <div>
            <p className="text-sm text-text-muted">{question.subject_name} · {question.topic_name}</p>
            <p className="font-semibold text-text-main">Question {index + 1} of {questions.length}</p>
          </div>
          <div className={`flex items-center gap-2 font-mono text-lg px-3 py-1 rounded-lg tabular-nums ${lowTime ? 'bg-red-500/15 text-red-400' : 'bg-sage-accent/10 text-accent-ink'}`}
            aria-label={remainingSeconds === null ? 'Time elapsed' : 'Time remaining'} data-testid="test-timer">
            <Clock className="h-4 w-4" />
            {formatSeconds(remainingSeconds ?? elapsedSeconds)}
          </div>
        </div>
        {vibrant ? (
          <div className="h-4 w-full rounded-full bg-scene-line/70 overflow-hidden" role="progressbar" aria-valuenow={Math.round((answeredCount / questions.length) * 100)} aria-valuemin="0" aria-valuemax="100">
            <div className="topic-progress h-full rounded-full transition-all duration-300 ease-out" style={{ width: `${Math.max(answeredCount ? 4 : 0, (answeredCount / questions.length) * 100)}%` }} />
          </div>
        ) : (
          <ProgressBar progress={(answeredCount / questions.length) * 100} color="bg-sage-accent" className="!bg-card-border" />
        )}
        <p className={`text-xs mt-2 ${vibrant ? 'font-semibold text-scene-ink-soft' : 'text-text-muted'}`}>{answeredCount} of {questions.length} answered
          {live.policy && (
            <span className={`ml-2 font-bold ${live.policy.count ? 'text-red-500' : ''}`} data-testid="tab-policy">
              · Leaving the window: {live.policy.count} of {live.policy.max} warnings used
            </span>
          )}
        </p>
        <LiveTestNotice added={live.addedMinutes} />
        <div className="flex flex-wrap gap-1.5 mt-3" aria-label="Jump to question">
          {questions.map((q, i) => {
            const done = isAnswered(answers[q.question_id]);
            return (
              <button key={q.question_id} type="button" onClick={() => goTo(i)} aria-label={`Question ${i + 1}${done ? ', answered' : ''}`}
                aria-current={i === index ? 'step' : undefined}
                className={vibrant
                  ? `h-9 w-9 !p-0 text-sm ${i === index ? 'scene-primary' : done ? 'scene-tool tone-mint' : 'scene-tool tone-topic chip-todo'}`
                  : `h-7 w-7 rounded-md text-xs font-semibold transition-colors ${
                    i === index ? 'bg-sage-accent text-btn-primary-text'
                      : done ? 'bg-sage-accent/20 text-accent-ink' : 'bg-app-bg text-text-muted hover:text-text-main border border-card-border'}`}
                aria-pressed={vibrant && done && i !== index ? true : undefined}>
                {i + 1}
              </button>
            );
          })}
        </div>
      </div>

      {/* Question */}
      <div inert={submitting} data-testid="question-card" className={vibrant
        ? 'scene-card p-5 sm:p-8'
        : hasVisual(question)
        ? 'scene-surface bg-scene-canvas rounded-scene shadow-scene p-5 sm:p-8'
        : 'bg-card-bg border border-card-border rounded-2xl p-6 sm:p-8'}>
        <QuestionRenderer key={question.question_id} question={question} value={answers[question.question_id]} onChange={setAnswer} />
        {hintsAllowed && (
          <SteveHintButton key={`hint-${question.question_id}`} topicId={question.topic_id} questionId={question.question_id} />
        )}
      </div>

      {/* Navigation. Phase 15: two equal columns on phones so both buttons fit. */}
      <div className="grid grid-cols-2 gap-3 [&>*]:justify-center [&>*]:min-w-0 sm:flex sm:items-center sm:justify-between">
        <button type="button" onClick={() => goTo(index - 1)} disabled={index === 0}
          className={`${vibrant ? 'scene-tool tone-topic' : ''} inline-flex items-center gap-1.5 px-5 py-2.5 rounded-full border border-card-border text-text-main font-medium hover:border-sage-accent/50 disabled:opacity-40 disabled:hover:border-card-border`}>
          <ChevronLeft className="h-4 w-4" /> Previous
        </button>
        {isLast ? (
          <button type="button" onClick={() => (unanswered ? setConfirming(true) : submit())} disabled={submitting}
            className={`${vibrant ? 'scene-primary' : ''} inline-flex items-center gap-1.5 px-6 py-2.5 rounded-full bg-sage-accent text-btn-primary-text font-medium hover:bg-sage-accent/90 disabled:opacity-60`}>
            {submitting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />}
            {submitting ? 'Submitting…' : 'Submit test'}
          </button>
        ) : (
          <button type="button" onClick={() => goTo(index + 1)}
            className={`${vibrant ? 'scene-primary' : ''} inline-flex items-center gap-1.5 px-6 py-2.5 rounded-full bg-sage-accent text-btn-primary-text font-medium hover:bg-sage-accent/90`}>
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
        <div className={vibrant ? 'scene-card edge-formula p-5' : 'bg-card-bg border border-yellow-500/40 rounded-2xl p-5'} role="alertdialog" aria-label="Confirm submit">
          <p className="text-text-main font-medium">Submit with {unanswered} unanswered question{unanswered === 1 ? '' : 's'}?</p>
          <p className="text-sm text-text-muted mt-1">{unanswered === 1 ? 'It counts' : 'They count'} as 0 marks.</p>
          <div className="flex justify-end gap-3 mt-4">
            <button type="button" onClick={() => setConfirming(false)} className="px-4 py-2 rounded-full text-text-muted hover:text-text-main">
              Keep going
            </button>
            <button type="button" onClick={submit} disabled={submitting}
              className="scene-primary inline-flex items-center gap-1.5 px-5 py-2 rounded-full bg-sage-accent text-btn-primary-text font-medium disabled:opacity-60">
              {submitting && <Loader2 className="h-4 w-4 animate-spin" />} Submit anyway
            </button>
          </div>
        </div>
      )}

      {error && <p className="text-sm text-red-400 text-right" role="alert">{error}</p>}
    </div>
  );
}
