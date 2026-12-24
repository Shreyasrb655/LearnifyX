import { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router';
import { AlertCircle, ArrowLeft, CalendarClock, CheckCircle2, Clock, EyeOff, Loader2, Radio, Trophy } from 'lucide-react';
import { classTestStudent, fmtCountdown, fmtTime, fmtWhen } from '../../services/classTestService';
import { openingOf } from '../../components/assessment/assessmentUtils';
import AssessmentRunner from '../../components/assessment/AssessmentRunner';
import { ProgressBar } from '../../components/ui/ProgressBar';
import { useSteveChatLock } from '../../components/steve/steveContext';
import { CLASS_TESTS_CHANGED, liveState, useNow } from '../../components/classTests/useClassTests';

/**
 * class-tests: a teacher-hosted class test. Before the start: a countdown. In the window: Join
 * (once; a reload resumes the same attempt) runs the normal test runner: same grader and timer,
 * monitored live (focus, idle, answers), no pause and no hints; the timer runs to the end of the
 * window. Results open when the window closes (the bell says so). Mastery is not changed.
 */
export default function ClassTestPage() {
  const { id } = useParams();
  const [test, setTest] = useState(null);
  const [offset, setOffset] = useState(0);
  const [error, setError] = useState('');
  const [phase, setPhase] = useState('info'); // info | joining | running | submitted
  const [attempt, setAttempt] = useState(null);
  const [notice, setNotice] = useState('');
  const [result, setResult] = useState(null);
  const now = useNow() + offset;
  useSteveChatLock((phase === 'joining' || phase === 'running') && 'class_test');

  const load = useCallback(() => classTestStudent.get(id)
    .then((r) => { setTest(r.data); setOffset(new Date(r.data.server_time).getTime() - Date.now()); setError(''); return r.data; })
    .catch((e) => { setError(e.response?.data?.message ?? 'Could not load this class test'); return null; }), [id]);
  const loadResult = useCallback(() => classTestStudent.result(id)
    .then((r) => setResult(r.data)).catch(() => {}), [id]);

  useEffect(() => { load(); }, [load]);
  const done = test?.my_attempt?.status === 'completed' || phase === 'submitted';
  // A finished attempt: fetch the result (pending until the window closes), and poll until it is ready.
  useEffect(() => {
    if (!done || result?.ready) return undefined;
    loadResult();
    const t = setInterval(loadResult, 15000);
    window.addEventListener(CLASS_TESTS_CHANGED, loadResult);
    return () => { clearInterval(t); window.removeEventListener(CLASS_TESTS_CHANGED, loadResult); };
  }, [done, result?.ready, loadResult]);

  /** Opens the test on this page; from then on another page that has it open is paused. */
  const open = async (attemptId = null) => { const r = await classTestStudent.join(id, openingOf(attemptId)); setAttempt(r.data); };
  const join = async () => {
    setPhase('joining');
    setError('');
    try {
      await open();
      setPhase('running');
    } catch (e) {
      setError(e.response?.data?.message ?? 'Could not join. Try again.');
      setPhase('info');
      load();
    }
  };

  const onComplete = useCallback((data, { endedByAdmin = false, timedOut = false, alreadySubmitted = false, leftWindow = null } = {}) => {
    setNotice(leftWindow ? `Your test was submitted automatically because you left the test window ${leftWindow.count} times (you had ${leftWindow.max} warning${leftWindow.max === 1 ? '' : 's'}). Your answers so far were submitted.`
      : endedByAdmin ? 'Your teacher ended your test. Your answers so far were submitted.'
      : timedOut ? "Time's up. Your answers were submitted."
      : alreadySubmitted ? 'This test was already submitted.' : 'Your answers are in.');
    setPhase('submitted');
    setResult(null);
    load();
  }, [load]);

  if (!test) {
    return (
      <div className="mx-auto max-w-3xl">
        {error ? <p className="flex items-center gap-2 text-red-400" role="alert"><AlertCircle className="h-5 w-5" /> {error}</p>
          : <p className="flex items-center gap-2 text-text-muted"><Loader2 className="h-4 w-4 animate-spin" /> Loading the class test…</p>}
      </div>
    );
  }

  const state = liveState(test, now);
  const mine = test.my_attempt;
  return (
    <div className="mx-auto max-w-3xl space-y-6" data-testid="class-test-page" data-state={state}>
      <Link to="/dashboard" className="inline-flex items-center gap-1.5 text-sm font-bold text-accent-ink hover:underline">
        <ArrowLeft className="h-4 w-4" /> Dashboard
      </Link>
      <header className="flex items-start gap-3">
        <Radio className="mt-1 h-7 w-7 shrink-0 text-accent-ink" aria-hidden="true" />
        <div>
          <h1 className="text-2xl font-bold text-text-main">{test.title}</h1>
          <p className="text-sm text-text-muted">Class test · {test.subject_name} · {test.question_count} questions · {fmtWhen(test.starts_at)} to {fmtTime(test.ends_at)}</p>
        </div>
      </header>

      {phase === 'running' && attempt ? (
        <>
          {attempt.resumed && <p className="text-sm font-semibold text-accent-ink">Welcome back: your test is resumed where you left it.</p>}
          <AssessmentRunner key={attempt.page} attempt={attempt} onComplete={onComplete} onContinue={() => open(attempt.attempt_id)} />
        </>
      ) : done ? (
        <ResultView notice={notice || (mine?.ended_reason === 'left_window' ? 'Your test was submitted automatically because you left the test window too many times.' : '')} result={result} test={test} />
      ) : (
        <section className="rounded-2xl border border-card-border bg-card-bg p-6 sm:p-8" data-testid="class-test-info">
          {state === 'cancelled' ? (
            <p className="font-semibold text-text-main">Your teacher cancelled this class test.</p>
          ) : state === 'finished' && !(mine?.status === 'in_progress') ? (
            <p className="font-semibold text-text-main">This class test has finished{mine ? '' : ' and you did not take it'}.</p>
          ) : (
            <>
              <ul className="space-y-2 text-sm text-text-muted">
                <li className="flex items-start gap-2"><Clock className="mt-0.5 h-4 w-4 shrink-0 text-accent-ink" /> Join any time until {fmtTime(test.ends_at)}. Your timer runs to the end of the test, so join on time.</li>
                <li className="flex items-start gap-2"><CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-accent-ink" /> One attempt. No pause and no hints. Unanswered questions count as 0 marks.</li>
                <li className="flex items-start gap-2"><EyeOff className="mt-0.5 h-4 w-4 shrink-0 text-accent-ink" /> Your teacher sees your progress live, including when you leave the test window. Leaving it for more than 2 seconds gives a warning; after {test.max_warnings ?? 2} warning{(test.max_warnings ?? 2) === 1 ? '' : 's'}, leaving again submits your test.</li>
                <li className="flex items-start gap-2"><Trophy className="mt-0.5 h-4 w-4 shrink-0 text-accent-ink" /> Results open when the test ends. This test does not change your topic mastery.</li>
              </ul>
              {state === 'scheduled' ? (
                <div className="mt-6 flex flex-wrap items-center gap-4">
                  <p className="flex items-center gap-2 text-lg font-extrabold text-text-main" data-testid="class-test-countdown">
                    <CalendarClock className="h-5 w-5 text-accent-ink" /> Starts in <span className="tabular-nums">{fmtCountdown(new Date(test.starts_at).getTime() - now)}</span>
                  </p>
                  <button type="button" disabled className="rounded-full bg-sage-accent px-6 py-2.5 font-medium text-btn-primary-text opacity-50">Join test</button>
                </div>
              ) : (
                <button type="button" onClick={join} disabled={phase === 'joining'} data-testid="class-test-join" data-toast-avoid
                  className="scene-primary mt-6 inline-flex items-center gap-2 rounded-full bg-sage-accent px-6 py-2.5 font-medium text-btn-primary-text hover:bg-sage-accent/90 disabled:opacity-60">
                  {phase === 'joining' ? <Loader2 className="h-4 w-4 animate-spin" /> : <Radio className="h-4 w-4" />}
                  {mine?.status === 'in_progress' ? 'Resume test' : 'Join test'}
                  <span className="tabular-nums opacity-90">· {fmtCountdown(new Date(test.ends_at).getTime() - now)} left</span>
                </button>
              )}
            </>
          )}
          {error && <p className="mt-4 flex items-center gap-2 text-sm text-red-400" role="alert"><AlertCircle className="h-4 w-4" /> {error}</p>}
        </section>
      )}
    </div>
  );
}

function ResultView({ notice, result, test }) {
  return (
    <section className="space-y-4" data-testid="class-test-result">
      {notice && <p className="text-sm font-semibold text-text-muted" data-testid="result-notice">{notice}</p>}
      {!result ? (
        <p className="flex items-center gap-2 text-text-muted"><Loader2 className="h-4 w-4 animate-spin" /> Checking your result…</p>
      ) : !result.ready ? (
        <div className="rounded-2xl border border-card-border bg-card-bg p-6" data-testid="result-pending">
          <p className="flex items-center gap-2 text-lg font-extrabold text-text-main"><CheckCircle2 className="h-5 w-5 text-accent-ink" /> Submitted</p>
          <p className="mt-1 text-text-muted">Your result opens when the test ends, at {fmtTime(result.ready_at ?? test.ends_at)}. You will get a notification.</p>
        </div>
      ) : (
        <div className="rounded-2xl border border-card-border bg-card-bg p-6 sm:p-8" data-testid="result-ready">
          <p className="text-sm font-bold uppercase tracking-wider text-text-muted">Your result · {result.outcome}</p>
          {result.answered_count === 0 ? (
            <p className="mt-1 text-3xl font-black tabular-nums text-text-main" data-testid="result-score">Not attempted · 0/{result.total_questions}</p>
          ) : (
            <p className="mt-1 text-5xl font-black tabular-nums text-text-main" data-testid="result-score">{Math.round(result.overall_pct)}%</p>
          )}
          <p className="mt-1 text-text-muted" data-testid="result-answered">Answered {result.answered_count} of {result.total_questions}{result.answered_count ? ` · ${result.correct_count} fully right` : ''}</p>
          <ul className="mt-6 space-y-3" aria-label="By topic">
            {result.topics.map((t) => (
              <li key={t.topic_id}>
                <p className="flex justify-between gap-3 text-sm"><span className="font-semibold text-text-main">{t.name}</span><span className="tabular-nums text-text-muted">{Math.round(t.score)}%</span></p>
                <ProgressBar progress={t.score} color="bg-sage-accent" className="!bg-card-border" />
              </li>
            ))}
          </ul>
          <p className="mt-6 text-sm text-text-muted">A class test is for your teacher: it does not change your topic mastery or your learning path.</p>
        </div>
      )}
    </section>
  );
}
