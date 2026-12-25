import TestMessages from '../live/TestMessages';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Check, ChevronLeft, ChevronRight, CircleHelp, Clock, Loader2, Pause } from 'lucide-react';
import { assessmentService } from '../../services/assessmentService';
import { useElapsedTimer, formatSeconds } from '../../hooks/useElapsedTimer';
import { useMediaQuery } from '../scene/engine/useMediaQuery';
import { topicVars } from '../scene/topicTheme';
import { readDraft, saveDraft, clearDraft, cacheResult, savedAtStart, settledIds } from '../assessment/assessmentUtils';
import { UNSURE, itemMark } from '../tasks/logic/selfReport.js';
import { attemptState, countsText, neededAnswers, notCountedHint, shortfallText, startingState } from './attemptState';
import EvalQuestion from './EvalInteractive';
import EvalCoach from './EvalCoach';
import { coachLine, IDLE_STEPS } from './coachLines';
import { useEndedByAdmin, useLiveTest } from '../live/useLiveTest';
import { finishedElsewhere, useMovedHandIn } from '../live/movedTest';
import TestMoved from '../live/TestMoved';
import { LiveTestNotice } from '../live/LiveTestNotice';

/**
 * Phase 13 B: the onboarding evaluation as an interactive, one-question-per-screen test on the vibrant
 * scene theme. Same attempt payload, same response shapes and same submit call as AssessmentRunner,
 * so grading (server-side) and the initial mastery it sets are unchanged.
 * Steve (EvalCoach) only hears progress, time and effort through coachLine; answers never reach him.
 * Phase 1A: a question counts only once it is a real attempt by the server's rule (attemptState); a
 * started one shows as in progress and stays in this device's draft.
 * Phase 1C: "I don't know this yet" is a fourth state. The work already done stays here and comes back when it is pressed
 * again; while it is chosen, only the choice is sent, never that work.
 * onContinue opens the test here again after it was opened somewhere else (TestMoved).
 */

/** The dots tell the four states apart by a sign too, not only by colour. */
const DOT = {
  counted: { sign: '✓', cls: 'topic-progress text-white', word: ', attempted' },
  in_progress: { sign: '…', cls: 'bg-white text-scene-ink', word: ', in progress' },
  unsure: { sign: '?', cls: 'border-dashed bg-white text-scene-ink', word: ", marked I don't know this yet" },
  untouched: { sign: '', cls: 'bg-scene-line', word: '' },
};

/** Subjects in the order the test serves them, each with its question indexes. */
function subjectGroups(questions) {
  const groups = [];
  const at = new Map();
  questions.forEach((q, i) => {
    const name = q.subject_name ?? 'Subject';
    if (!at.has(name)) { at.set(name, groups.length); groups.push({ name, indexes: [] }); }
    groups[at.get(name)].indexes.push(i);
  });
  return groups;
}

function SubjectProgress({ groups, states, index, onJump }) {
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-3 sm:grid-cols-2" data-testid="subject-progress">
      {groups.map((g) => {
        const done = g.indexes.filter((i) => states[i] === 'counted').length;
        const pct = Math.round((done / g.indexes.length) * 100);
        return (
          <div key={g.name} data-subject={g.name} data-answered={done} data-total={g.indexes.length}>
            <div className="flex items-baseline justify-between gap-2 text-sm">
              <span className="min-w-0 font-extrabold text-scene-ink break-words">{g.name}</span>
              <span className="font-bold tabular-nums text-scene-ink-soft">{done}/{g.indexes.length}</span>
            </div>
            <div className="mt-1.5 h-3 w-full overflow-hidden rounded-full bg-scene-line/70" role="progressbar" aria-label={`${g.name} attempted`}
              aria-valuenow={pct} aria-valuemin="0" aria-valuemax="100">
              <div className="topic-progress h-full rounded-full transition-all duration-300 ease-out" style={{ width: `${Math.max(done ? 4 : 0, pct)}%` }} />
            </div>
            <div className="mt-2 flex flex-wrap gap-1.5" aria-label={`${g.name} questions`}>
              {g.indexes.map((i) => {
                const st = states[i];
                const dot = DOT[st];
                return (
                  <button key={i} type="button" onClick={() => onJump(i)} aria-current={i === index ? 'step' : undefined}
                    aria-label={`Question ${i + 1}${dot.word}`} data-q-dot={i} data-state={st}
                    className={`grid h-6 w-6 place-items-center rounded-full border-2 text-xs font-black leading-none transition-transform ${i === index ? 'scale-110 border-scene-ink' : st === 'in_progress' || st === 'unsure' ? 'border-scene-ink-soft' : 'border-transparent'} ${dot.cls}`}><span aria-hidden="true">{dot.sign}</span></button>
                );
              })}
            </div>
          </div>
        );
      })}
    </div>
  );
}

// One palette for the whole test (SQL's indigo -> sky). Per-topic palettes include green (Normalization,
// ML) and pink/coral ones, and a selected card in green could read as "right"; nothing may hint at that.
export const EVAL_THEME_TOPIC = 42;

const unansweredText = (n) => (n === 1 ? '1 question is unanswered.' : `${n} questions are unanswered.`);
const unsureText = (n) => `${n === 1 ? '1 question is' : `${n} questions are`} marked "I don't know this yet".`;

export default function EvaluationRunner({ attempt, onComplete, onPause, onContinue }) {
  const { attempt_id: attemptId, questions } = attempt;
  const [draft] = useState(() => readDraft(attemptId));
  const [index, setIndex] = useState(() => Math.min(draft?.index ?? 0, questions.length - 1));
  const [starting] = useState(() => startingState(attempt, draft));
  const [answers, setAnswers] = useState(starting.answers);
  const [unsure, setUnsure] = useState(starting.unsure); // question id -> true, or false when taken back
  // What the server may hold of each question (useLiveTest keeps it up to date): an "unsure" says what it takes the place of.
  const marks = useRef(null);
  if (marks.current === null) marks.current = Object.fromEntries((attempt.saved_answers ?? []).map((a) => [a.question_id, [{ n: 0, mark: itemMark(a.response, a.self_report) }]]));
  const [firstSaved] = useState(() => savedAtStart(attempt));
  const saved = useRef(firstSaved); // what the server confirmed last (useLiveTest)
  const [confirming, setConfirming] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const wide = useMediaQuery('(min-width: 1024px)');
  const groups = useMemo(() => subjectGroups(questions), [questions]);

  const question = questions[index];

  // Seconds per question, as in AssessmentRunner (sent as time_taken).
  const times = useRef(draft?.times ?? {});
  const shownAt = useRef(0);
  const flushTime = useCallback(() => {
    const id = questions[index]?.question_id;
    if (id == null) return;
    times.current[id] = (times.current[id] ?? 0) + (Date.now() - shownAt.current) / 1000;
    shownAt.current = Date.now();
  }, [questions, index]);
  const opening = useRef(true); // the first save of this page takes the place of the draft it started from
  const keepDraft = useCallback(() => {
    saveDraft(attemptId, {
      index, answers, times: times.current, saved: saved.current, page: attempt.page, seen: attempt.written_by ?? {},
      unsure: Object.fromEntries(Object.entries(unsure).map(([id, on]) => [id, on ? { marks: (marks.current[id] ?? []).map((e) => e.mark) } : null])),
    }, { opening: opening.current });
    opening.current = false;
  }, [attemptId, attempt.page, attempt.written_by, index, answers, unsure]);
  useEffect(() => { keepDraft(); }, [keepDraft]);

  // ---------- Steve: progress, time and effort only ----------
  const states = questions.map((q) => attemptState(q, answers[q.question_id], unsure[q.question_id]));
  const counts = (q) => states[questions.indexOf(q)] === 'counted';
  const answeredCount = states.filter((x) => x === 'counted').length;
  const inProgress = states.filter((x) => x === 'in_progress').length;
  const unsureCount = states.filter((x) => x === 'unsure').length;
  const isUnsure = states[index] === 'unsure';
  const needed = neededAnswers(questions.length);
  // personalise-fixes 4: a topic is judged on the tasks answered in it; one with none stays Not assessed.
  const blankTopics = new Set(questions.filter((q) => !counts(q)).map((q) => q.topic_id));
  const partlyBlank = [...blankTopics].some((t) => questions.some((q) => q.topic_id === t && counts(q)));
  const [coach, setCoach] = useState(() => coachLine(attempt.resumed ? 'resume' : 'start', { index, total: questions.length, answered: answeredCount }));
  const cue = (event, extra = {}) => {
    const l = coachLine(event, { index, total: questions.length, answered: answeredCount, ...extra });
    if (l) setCoach(l);
  };
  const seenSubjects = useRef(new Set([question.subject_name]));
  const lastInput = useRef(0);
  const idleLevel = useRef(0);
  useEffect(() => {
    const t = Date.now();
    shownAt.current = t;
    lastInput.current = t;
  }, []);
  const onSeconds = () => (times.current[question.question_id] ?? 0) + (Date.now() - shownAt.current) / 1000;

  const goTo = (next) => {
    if (next < 0 || next >= questions.length || next === index) return;
    flushTime();
    const q = questions[next];
    const newSubject = !seenSubjects.current.has(q.subject_name);
    seenSubjects.current.add(q.subject_name);
    setIndex(next);
    setConfirming(false);
    lastInput.current = Date.now();
    idleLevel.current = 0;
    const l = coachLine('question', { index: next, total: questions.length, answered: answeredCount, subject: q.subject_name, newSubject });
    if (l) setCoach(l);
  };

  // While the test is being handed in nothing changes: the question is inert, and this is for a change in the same moment.
  const sending = useRef(false); // final-pass B4: a ref, not only state, so a double tap in one frame sends one request
  const setAnswer = (value) => {
    if (sending.current) return;
    const was = states[index] === 'counted';
    const now = attemptState(question, value) === 'counted';
    setAnswers((prev) => ({ ...prev, [question.question_id]: value }));
    if (isUnsure) setUnsure((prev) => ({ ...prev, [question.question_id]: false })); // working on it again
    lastInput.current = Date.now();
    idleLevel.current = 0;
    // Only the count of answered questions moves Steve, never what was answered.
    if (!was && now) cue('answered', { answered: answeredCount + 1, secondsOnQuestion: Math.round(onSeconds()) });
  };

  // A second press on the same question within a moment is a shaky finger, not a change of mind.
  const toggled = useRef({ id: null, at: 0 });
  const toggleUnsure = () => {
    if (sending.current) return;
    const now = Date.now();
    if (toggled.current.id === question.question_id && now - toggled.current.at < 400) return;
    toggled.current = { id: question.question_id, at: now };
    lastInput.current = now;
    idleLevel.current = 0;
    setUnsure((prev) => ({ ...prev, [question.question_id]: !isUnsure }));
  };

  // Idle: no input on this question for a while.
  useEffect(() => {
    const id = setInterval(() => {
      const quiet = (Date.now() - lastInput.current) / 1000;
      const lvl = quiet >= IDLE_STEPS[1] ? 2 : quiet >= IDLE_STEPS[0] ? 1 : 0;
      if (lvl > idleLevel.current) {
        idleLevel.current = lvl;
        const l = coachLine('idle', { index, total: questions.length, answered: answeredCount, idleLevel: lvl });
        if (l) setCoach(l);
      }
    }, 1000);
    return () => clearInterval(id);
  }, [index, questions.length, answeredCount]);

  // ---------- submit (same payload and fallbacks as AssessmentRunner) ----------
  // Phase 13 C: admins watch this test live (events only; nothing about answers comes back here).
  const live = useLiveTest({ attempt, index, answers, unsure, marks, saved, onConfirmed: () => { if (!sending.current) keepDraft(); } });
  const { stop, moved, extend, handsIn, resend } = live;
  const limitSeconds = live.limitSeconds;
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
    const payload = questions.flatMap((q) => {
      const st = attemptState(q, answers[q.question_id], unsure[q.question_id]);
      if (st === 'unsure') return [{ question_id: q.question_id, response: null, self_report: UNSURE }];
      return st === 'counted' ? [{ question_id: q.question_id, response: answers[q.question_id], time_taken: Math.round(times.current[q.question_id] ?? 0) }] : [];
    });
    try {
      const res = await assessmentService.submit(attemptId, payload, expired.current ? settledIds(questions, answers, unsure, saved.current) : null, { page: attempt.page, timeLimit: expired.current ? limitSeconds : null, no: handsIn() });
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
  }, [submitting, moved, flushTime, questions, answers, unsure, attemptId, attempt.page, limitSeconds, extend, complete, stop, handsIn, resend]);

  const submitRef = useRef(submit);
  useEffect(() => { submitRef.current = submit; }, [submit]);
  // Time's up: submit what's answered, no confirmation (unanswered topics stay Not assessed).
  const onExpire = useCallback(() => submitRef.current({ timedOut: true }), []);
  const { elapsedSeconds, remainingSeconds } = useElapsedTimer({
    startedAt: attempt.started_at, serverTime: attempt.server_time, limitSeconds, onExpire, running: !submitting,
  });
  useEndedByAdmin(live.ended, attemptId, complete);
  useMovedHandIn({ moved: live.moved, timeIsUp: remainingSeconds === 0, attempt, extend, onComplete: complete });
  const lowTime = remainingSeconds !== null && remainingSeconds <= 60;
  const unanswered = questions.length - answeredCount;
  const short = answeredCount < needed;
  const isLast = index === questions.length - 1;
  const finish = () => (unanswered ? setConfirming(true) : submit());
  // Back to unfinished work: the first question in progress, else the first untouched one.
  const unfinished = states.indexOf('in_progress') >= 0 ? states.indexOf('in_progress') : states.indexOf('untouched');
  const confirmRef = useRef(null);
  useEffect(() => { if (confirming) confirmRef.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); }, [confirming]);
  // eval-gate: the evaluation can be paused (answers stay in this device's draft) and resumed.
  const pause = () => {
    flushTime();
    keepDraft();
    onPause?.();
  };

  const coachEl = <EvalCoach line={coach} layout={wide ? 'side' : 'strip'} />;

  if (live.moved) return <TestMoved attemptId={attemptId} remainingSeconds={remainingSeconds} vibrant onContinue={onContinue} onComplete={complete} />;
  return (
    <div className="scene-surface scene-vibrant space-y-5" style={topicVars(EVAL_THEME_TOPIC)} data-steve-avoid data-testid="eval-runner"
      data-index={index} data-topic={question.topic_id}>
      <TestMessages messages={live.messages} onSeen={live.markSeen} />
      <div className="scene-card edge-result p-4 sm:p-5" data-testid="test-header">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-sm font-bold text-scene-ink-soft">{question.subject_name} · {question.topic_name}</p>
            <p className="text-lg font-extrabold text-scene-ink" data-testid="question-count">Question {index + 1} of {questions.length}</p>
          </div>
          <div className={`flex items-center gap-2 rounded-xl px-3 py-1 font-mono text-lg font-bold tabular-nums ${lowTime ? 'bg-scene-frontier-fill text-scene-frontier-ink' : 'bg-scene-line/40 text-scene-ink'}`}
            aria-label={remainingSeconds === null ? 'Time elapsed' : 'Time remaining'} data-testid="test-timer">
            <Clock className="h-4 w-4" /> {formatSeconds(remainingSeconds ?? elapsedSeconds)}
          </div>
        </div>
        <SubjectProgress groups={groups} states={states} index={index} onJump={goTo} />
        <p className="mt-3 text-sm font-bold tabular-nums text-scene-ink-soft" data-testid="eval-counts">{countsText({ counted: answeredCount, unsure: unsureCount, total: questions.length })}</p>
        <LiveTestNotice added={live.addedMinutes} />
      </div>

      {!wide && <div className="scene-card px-3 py-2">{coachEl}</div>}

      <div className={wide ? 'grid grid-cols-[minmax(0,1fr)_15rem] gap-5' : ''}>
        <div className="space-y-5 min-w-0">
          <div inert={submitting} data-testid="question-card" className="scene-card edge-result p-5 sm:p-8">
            <div className={isUnsure ? 'opacity-60' : ''}>
              <EvalQuestion key={question.question_id} question={question} value={answers[question.question_id]} onChange={setAnswer} />
            </div>
            {states[index] === 'in_progress' && (
              <p className="mt-4 text-sm font-semibold text-scene-ink-soft" role="status" data-testid="not-counted">{notCountedHint(question)}</p>
            )}
            <div className="mt-5 border-t-2 border-scene-line pt-4">
              <button type="button" onClick={toggleUnsure} disabled={submitting} aria-pressed={isUnsure} data-testid="unsure-toggle"
                className="scene-tool tone-topic min-h-11 px-4 py-2">
                {isUnsure ? <Check className="h-4 w-4" aria-hidden="true" /> : <CircleHelp className="h-4 w-4" aria-hidden="true" />} I don&apos;t know this yet
              </button>
              <div role="status">
                {isUnsure && (
                  <p className="mt-3 text-sm font-semibold text-scene-ink-soft" data-testid="unsure-note">
                    That&apos;s okay. This won&apos;t be marked as a wrong answer. You can learn it step by step. It does not count toward
                    completing the evaluation, but it can help you start from the basics. Press it again to go back to your answer.
                  </p>
                )}
              </div>
            </div>
          </div>

          {/* Phase 15: two equal columns, so both buttons fit a narrow phone */}
          <div className="grid grid-cols-2 gap-3 [&>*]:justify-center [&>*]:min-w-0 sm:flex sm:items-center sm:justify-between">
            <button type="button" onClick={() => goTo(index - 1)} disabled={index === 0} className="scene-tool tone-topic px-5 py-2.5">
              <ChevronLeft className="h-4 w-4" /> Previous
            </button>
            {isLast ? (
              <button type="button" onClick={finish} disabled={submitting} className="scene-primary" data-testid="submit-test">
                {submitting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />}
                {submitting ? 'Submitting…' : 'Submit test'}
              </button>
            ) : (
              <button type="button" onClick={() => goTo(index + 1)} className="scene-primary" data-testid="next-question">
                Next <ChevronRight className="h-4 w-4" />
              </button>
            )}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            {onPause ? (
              <button type="button" onClick={pause} disabled={submitting} data-testid="pause-test"
                className="inline-flex items-center gap-1.5 text-sm font-semibold text-scene-ink-soft underline-offset-4 hover:text-scene-ink hover:underline">
                <Pause className="h-4 w-4" aria-hidden="true" /> Pause test
              </button>
            ) : <span />}
            {!isLast && (answeredCount > 0 || inProgress > 0 || unsureCount > 0) && (
              <button type="button" onClick={finish} disabled={submitting} data-testid="finish-now"
                className="text-sm font-semibold text-scene-ink-soft underline-offset-4 hover:text-scene-ink hover:underline">
                Finish and submit now
              </button>
            )}
          </div>

          {confirming && (
            <div ref={confirmRef} className="scene-card edge-formula p-5" role="alertdialog" aria-labelledby="confirm-submit-title" aria-describedby="confirm-submit-body" data-testid="confirm-submit"
              data-unanswered={unanswered} data-attempted={answeredCount} data-needed={needed} data-in-progress={inProgress} data-unsure={unsureCount}>
              <p id="confirm-submit-title" className="font-bold text-scene-ink">{short && answeredCount + unsureCount < needed ? 'Not enough questions attempted yet' : 'Finish and submit now?'}</p>
              <p id="confirm-submit-body" className="mt-1 text-sm text-scene-ink-soft">
                {short ? (
                  // Phase 1A: the exact count and the minimum, without saying what is right or wrong.
                  <strong className="text-scene-ink" data-testid="shortfall">{shortfallText({ counted: answeredCount, total: questions.length, inProgress, unsure: unsureCount })}</strong>
                ) : (
                  <>
                    {/* personalise-fixes 4: an unanswered evaluation task is no evidence, not a wrong answer. */}
                    <strong className="text-scene-ink">{[unanswered - unsureCount ? unansweredText(unanswered - unsureCount) : '', unsureCount ? unsureText(unsureCount) : ''].filter(Boolean).join(' ')}</strong>{' '}
                    {partlyBlank ? 'Topics with no answer stay Not assessed; the others are judged on the tasks you answered.'
                      : unanswered === 1 ? 'That topic stays Not assessed.' : 'Those topics stay Not assessed.'}
                  </>
                )}
              </p>
              <div className="mt-4 flex flex-wrap justify-end gap-3">
                {short && unfinished >= 0 && (
                  <button type="button" onClick={() => { setConfirming(false); goTo(unfinished); }} className="scene-tool tone-topic px-4 py-2" data-testid="go-unfinished" autoFocus>
                    {inProgress ? 'Back to the unfinished answer' : 'Go to an unanswered question'}
                  </button>
                )}
                <button type="button" onClick={() => setConfirming(false)} className="scene-tool tone-topic px-4 py-2" autoFocus={!short}>Keep going</button>
                <button type="button" onClick={() => submit()} disabled={submitting} className="scene-primary" data-testid="submit-anyway">
                  {submitting && <Loader2 className="h-4 w-4 animate-spin" />} Submit anyway
                </button>
              </div>
            </div>
          )}
          {error && <p className="text-right text-sm font-semibold text-scene-wrong-ink" role="alert">{error}</p>}
        </div>
        {wide && coachEl}
      </div>
    </div>
  );
}
