import { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router';
import { AlertCircle, ArrowRight, ClipboardCheck, Info, Loader2, Pause, Play, RotateCw, Sparkles, UserRound } from 'lucide-react';
import { assessmentService } from '../../services/assessmentService';
import { openingOf } from '../../components/assessment/assessmentUtils';
import { finishedElsewhere } from '../../components/live/movedTest';
import AssessmentRunner from '../../components/assessment/AssessmentRunner';
import AssessmentResults from '../../components/assessment/AssessmentResults';
import EvaluationRunner, { EVAL_THEME_TOPIC } from '../../components/evaluation/EvaluationRunner';
import EvaluationReview from '../../components/evaluation/EvaluationReview';
import { useToast } from '../../components/ui/Toast';
import { steveEvents } from '../../components/steve/steveBus';
import { revealsFromResult } from '../../components/steve/steveReveals';
import { useSteve, useSteveChatLock, useSteveTopic } from '../../components/steve/steveContext';
import { isVibrant, topicVars } from '../../components/scene/topicTheme';
import SteveSuggests from '../../components/videos/SteveSuggests';
import NextSteps from '../../components/scene/approach/NextSteps';
import { useEvaluationGate } from '../../components/evaluation/evaluationGateContext';
import EvaluationNotAccepted from '../../components/evaluation/EvaluationNotAccepted';
import { GATE_MESSAGE, ONCE_MORE } from '../../components/evaluation/evaluationGatePaths';

const COPY = {
  evaluation: {
    title: 'Evaluation test',
    blurb: 'Hands-on tasks across your semester\'s topics, one at a time: you solve each one on the picture. Answer at least 60% of them so Steve can personalise your lessons. If you haven\'t learned something, choose "I don\'t know this yet": that is an honest answer, not a wrong one. There are no hints, and you see how each one went only at the end: it\'s a map, not a grade.',
  },
  visual: {
    title: 'Topic test',
    blurb: 'Hands-on tasks on this topic: you solve each one on the picture. Your score updates your mastery and earns XP. There are no hints during the test.',
  },
};

/**
 * Hosts both test types: /assessments/evaluation and /assessments/topic/:topicId.
 * Phases: intro -> running -> results. Starting is an explicit click so a page view never creates an attempt.
 */
export default function AssessmentPage({ kind }) {
  const { topicId } = useParams();
  // logic-fixes: a topic test is always the interactive one (no text test any more).
  const visual = kind === 'topic';
  const [phase, setPhase] = useState('intro');
  const [attempt, setAttempt] = useState(null);
  const [result, setResult] = useState(null);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const { addToast } = useToast();
  // eval-gate: until the evaluation is done it's the only way into the learning pages.
  const { status: gate, refresh: refreshGate } = useEvaluationGate();
  const gated = kind === 'evaluation' && Boolean(gate?.required);
  const needsProfile = gated && gate.reason === 'profile_incomplete';
  const beginner = kind === 'evaluation' && gate?.reason === 'beginner';
  const noContent = kind === 'evaluation' && gate?.reason === 'no_content';
  // No chatting with Steve mid-test (topic tests still get hints, the evaluation doesn't); once a
  // topic test is done, his chat is grounded in that topic so "walk me through it" teaches from the lesson.
  useSteveChatLock((phase === 'starting' || phase === 'running') && kind);
  const resultTopic = kind === 'topic' && phase === 'results' && result?.topics?.[0];
  useSteveTopic(resultTopic ? { id: resultTopic.topic_id, name: resultTopic.name } : null);

  /** Opens the test on this page; from then on another page that has it open is paused. attemptId: that one again. */
  const open = async (attemptId = null) => {
    const res = kind === 'evaluation'
      ? await assessmentService.startEvaluation(openingOf(attemptId))
      : await assessmentService.startTopicTest(topicId, 'visual', openingOf(attemptId));
    setAttempt(res.data);
  };

  const start = async () => {
    setPhase('starting');
    setError('');
    try {
      await open();
      setPhase('running');
    } catch (err) {
      setError(err.response?.data?.message ?? 'Could not start the test. Please try again.');
      setPhase('intro');
    }
  };

  const handleComplete = useCallback((data, { alreadySubmitted = false, endedByAdmin = false, timedOut = false } = {}) => {
    setResult(data);
    // logic-fixes 2.2: an evaluation with too few answers is saved but not accepted: no XP, gate stays locked.
    if (data?.accepted === false) {
      setNotice(endedByAdmin || data.ended_by_teacher ? 'Your teacher ended this test.' : timedOut ? "Time's up." : '');
      setPhase('rejected');
      return;
    }
    setNotice(endedByAdmin ? 'Your teacher ended this test. Your answers so far were submitted.'
      : timedOut ? (kind === 'evaluation'
        ? "Time's up. The answers you gave were submitted; topics with no answer stay Not assessed."
        : "Time's up. The answers you gave were submitted; unanswered questions count as 0 marks.")
      : alreadySubmitted ? 'This test was already submitted.' : '');
    if (!alreadySubmitted && data) {
      steveEvents.onTestComplete(data.overall_pct, { kind: data.kind });
      (data.newly_earned_badges ?? []).forEach((b) => steveEvents.onBadgeEarned(b));
      if (data.level_up) steveEvents.onLevelUp(data.level_up);
      steveEvents.reveal(revealsFromResult(data));
    }
    if (!alreadySubmitted && data?.xp_awarded != null) {
      const badges = data.newly_earned_badges ?? [];
      addToast({
        type: 'success',
        title: data.xp_awarded > 0 ? `+${data.xp_awarded} XP` : 'Test complete',
        message: badges.length
          ? `Badge earned: ${badges.map((b) => b.name).join(', ')}`
          : `Streak: ${data.current_streak} day${data.current_streak === 1 ? '' : 's'}`,
        duration: 5000,
      });
    }
    // eval-gate: a submitted evaluation (also one the timer or a teacher ended) unlocks the learning pages.
    if (kind === 'evaluation') refreshGate();
    setPhase('results');
  }, [addToast, kind, refreshGate]);

  // eval-gate: resuming a paused evaluation asks the server again (same attempt, resumed = true),
  // so the timer and questions come from the server and the draft restores the answers.
  const resume = async () => {
    setPhase('resuming');
    setError('');
    try {
      await open(attempt.attempt_id);
      setPhase('running');
    } catch (err) {
      if (err.response?.data?.code === 'TEST_FINISHED') { await finishedElsewhere(attempt.attempt_id, handleComplete); return; }
      setError(err.response?.data?.message ?? 'Could not resume the test. Please try again.');
      setPhase('paused');
    }
  };

  const copy = COPY[visual ? 'visual' : kind];
  // Phase 8: a vibrant topic's visual test sits wholly on the scene canvas (header, progress, question, nav).
  // Phase 13 B: the evaluation is interactive on the vibrant theme too, in one fixed indigo/sky palette
  // (EVAL_THEME_TOPIC): no green or red topic colours that could read as right or wrong.
  const evaluation = kind === 'evaluation';
  const vibrant = (visual && isVibrant(topicId)) || evaluation;
  const themeTopic = evaluation ? EVAL_THEME_TOPIC : topicId;
  // B2: on a vibrant visual test the wandering Steve stays off the page until results (his hints live
  // in the question card), so he can never sit on the title band or the questions at any width.
  const setEmbedded = useSteve()?.setEmbedded;
  // The evaluation has its own calm Steve beside the question (EvalCoach), so the wandering one hides too.
  const hideSteve = vibrant && phase !== 'results';
  useEffect(() => {
    if (!hideSteve) return undefined;
    setEmbedded?.(true);
    return () => setEmbedded?.(false);
  }, [hideSteve, setEmbedded]);

  const suggestState = (() => {
    const st = result?.topics?.find((t) => Number(t.topic_id) === Number(topicId))?.state;
    return st === 'weak' || st === 'developing' ? st : null;
  })();

  return (
    <div className={`${visual || evaluation ? 'max-w-5xl' : 'max-w-3xl'} mx-auto space-y-6 ${vibrant ? 'scene-surface scene-vibrant topic-wash rounded-[28px] p-3 sm:p-6' : ''}`}
      style={vibrant ? topicVars(themeTopic) : undefined} data-theme={vibrant ? 'vibrant' : undefined} data-testid="assessment-page">
      <div className={`flex items-center gap-3 ${vibrant ? 'topic-band rounded-scene shadow-scene px-5 py-4' : ''}`} data-testid="test-title">
        <ClipboardCheck className={`h-7 w-7 ${vibrant ? 'text-white' : 'text-accent-ink'}`} />
        <div>
          <h1 className={`text-2xl font-bold ${vibrant ? 'text-white font-extrabold' : 'text-text-main'}`}>{copy.title}</h1>
          {attempt?.questions?.[0] && kind === 'topic' && <p className={`text-sm ${vibrant ? 'text-white font-semibold' : 'text-text-muted'}`}>{attempt.questions[0].topic_name}</p>}
        </div>
      </div>

      {(phase === 'intro' || phase === 'starting') && (
        <div className={vibrant ? 'scene-card edge-result p-6 sm:p-8' : 'bg-card-bg border border-card-border rounded-2xl p-6 sm:p-8'}>
          {gated && (
            <p className="mb-4 flex items-start gap-2 rounded-xl bg-scene-line/40 px-4 py-3 font-bold text-scene-ink" role="status" data-testid="gate-notice">
              <Sparkles className="h-5 w-5 mt-0.5 shrink-0 text-accent-ink" aria-hidden="true" /> {GATE_MESSAGE}.
              {' '}Your lessons, videos and roadmap open as soon as you submit it.
            </p>
          )}
          {gated && gate.qualifying_attempts > 0 && (
            <p className="mb-4 rounded-xl bg-scene-line/40 px-4 py-3 text-scene-ink" data-testid="gate-once-more">{ONCE_MORE}</p>
          )}
          {beginner && (
            <p className="mb-4 flex items-start gap-2 rounded-xl bg-scene-line/40 px-4 py-3 text-scene-ink" role="status" data-testid="beginner-notice">
              <Info className="h-5 w-5 mt-0.5 shrink-0 text-accent-ink" aria-hidden="true" /> Your lessons are open and stay open. Take this whenever you&apos;re ready, so Steve can fit them to you.
            </p>
          )}
          {noContent && (
            <p className="mb-4 flex items-start gap-2 rounded-xl bg-scene-line/40 px-4 py-3 text-scene-ink" role="status" data-testid="no-eval-notice">
              <Info className="h-5 w-5 mt-0.5 shrink-0 text-accent-ink" aria-hidden="true" /> {gate.notice}
            </p>
          )}
          <p className="text-text-muted leading-relaxed">{copy.blurb}</p>
          <p className="flex items-center gap-2 text-sm text-text-muted mt-4">
            <Sparkles className="h-4 w-4 text-accent-ink" /> If you left a test unfinished, you'll pick up where you stopped.
          </p>
          {error && (
            <p className="flex items-center gap-2 text-sm text-red-400 mt-4" role="alert"><AlertCircle className="h-4 w-4" /> {error}</p>
          )}
          {needsProfile ? (
            <div className="mt-6" data-testid="gate-profile">
              <p className="text-sm text-text-muted">Steve needs your branch and semester to pick the right questions.</p>
              <Link to="/profile" className="scene-primary mt-3 inline-flex items-center gap-2 px-6 py-2.5 rounded-full bg-sage-accent text-btn-primary-text font-medium">
                <UserRound className="h-4 w-4" /> Add them in your profile
              </Link>
            </div>
          ) : noContent ? (
            <Link to="/dashboard" className="scene-primary mt-6 inline-flex items-center gap-2 px-6 py-2.5 rounded-full bg-sage-accent text-btn-primary-text font-medium" data-testid="no-eval-continue">
              Go to your dashboard <ArrowRight className="h-4 w-4" />
            </Link>
          ) : (
            <button type="button" onClick={start} disabled={phase === 'starting'} data-testid="start-test"
              className="scene-primary mt-6 inline-flex items-center gap-2 px-6 py-2.5 rounded-full bg-sage-accent text-btn-primary-text font-medium hover:bg-sage-accent/90 disabled:opacity-60">
              {phase === 'starting' && <Loader2 className="h-4 w-4 animate-spin" />}
              {phase === 'starting' ? 'Starting…' : gate?.in_progress && kind === 'evaluation' ? 'Resume test' : 'Start test'}
            </button>
          )}
        </div>
      )}

      {(phase === 'paused' || phase === 'resuming') && (
        <div className="scene-card edge-result p-6 sm:p-8" data-testid="eval-paused">
          <p className="flex items-center gap-2 text-lg font-extrabold text-scene-ink"><Pause className="h-5 w-5" aria-hidden="true" /> Test paused</p>
          <p className="mt-2 text-scene-ink-soft leading-relaxed">
            Your answers are saved on this device. The timer keeps running while you're away; if it runs out,
            the answers you gave are submitted when you come back.{gated && ' Finish it to open your lessons.'}
          </p>
          {error && (
            <p className="flex items-center gap-2 text-sm text-red-400 mt-4" role="alert"><AlertCircle className="h-4 w-4" /> {error}</p>
          )}
          <button type="button" onClick={resume} disabled={phase === 'resuming'} data-testid="resume-test"
            className="scene-primary mt-6 inline-flex items-center gap-2 px-6 py-2.5 rounded-full bg-sage-accent text-btn-primary-text font-medium">
            {phase === 'resuming' ? <Loader2 className="h-4 w-4 animate-spin" /> : <Play className="h-4 w-4" />} Resume test
          </button>
        </div>
      )}

      {phase === 'running' && attempt && (
        <>
          {attempt.resumed && (
            <p className="text-sm font-semibold text-accent-ink">Welcome back - your test is resumed where you left it.</p>
          )}
          {evaluation
            ? <EvaluationRunner key={attempt.page} attempt={attempt} onComplete={handleComplete} onPause={() => setPhase('paused')} onContinue={() => open(attempt.attempt_id)} />
            : <AssessmentRunner key={attempt.page} attempt={attempt} onComplete={handleComplete} onContinue={() => open(attempt.attempt_id)} vibrant={vibrant} />}
        </>
      )}

      {phase === 'rejected' && result && (
        <EvaluationNotAccepted key={result.attempt_id} result={result} notice={notice} refreshGate={refreshGate}
          onRetake={() => { setAttempt(null); setResult(null); setPhase('intro'); }} />
      )}

      {phase === 'results' && (
        <>
          {notice && <p className="text-sm font-semibold text-text-muted" data-testid="result-notice">{notice}</p>}
          {result ? (
            <>
              <AssessmentResults result={result} questions={attempt?.questions} />
              {result.review?.length > 0 && <EvaluationReview review={result.review} />}
            </>
          ) : (
            <div className="bg-card-bg border border-card-border rounded-2xl p-6 text-center">
              <p className="text-text-main font-medium">Your answers for this test are already in.</p>
              <p className="text-sm text-text-muted mt-1">See your updated topic mastery on the Progress page.</p>
              <Link to="/progress" className="mt-4 inline-flex px-5 py-2 rounded-full bg-sage-accent text-btn-primary-text font-medium">
                Go to Progress
              </Link>
            </div>
          )}
          {/* Phase 12: a Weak or Developing visual test score gets 1-2 videos from Steve. */}
          {visual && <NextSteps topicId={topicId} />}
          {visual && suggestState && <SteveSuggests topicId={topicId} state={suggestState} />}
          <div className="flex flex-wrap items-center justify-center gap-6">
            {kind === 'evaluation' && (
              <Link to="/dashboard" data-testid="eval-to-dashboard"
                className="inline-flex items-center gap-2 px-6 py-2.5 rounded-full bg-sage-accent text-btn-primary-text font-medium hover:bg-sage-accent/90">
                See your personalised dashboard <ArrowRight className="h-4 w-4" />
              </Link>
            )}
            {kind === 'topic' && (
              <Link to={`/topics/${topicId}`} className="inline-flex items-center gap-2 text-sm font-medium text-accent-ink hover:underline">
                Back to the lesson
              </Link>
            )}
            <button type="button" onClick={() => { setAttempt(null); setResult(null); setPhase('intro'); }}
              className="inline-flex items-center gap-2 text-sm text-text-muted hover:text-text-main">
              <RotateCw className="h-4 w-4" /> Take another {kind === 'evaluation' ? 'evaluation' : 'topic test'}
            </button>
          </div>
        </>
      )}
    </div>
  );
}
