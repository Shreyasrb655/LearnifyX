import { useCallback, useEffect, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router';
import { AlertCircle, ClipboardCheck, Loader2, RotateCw, Sparkles } from 'lucide-react';
import { assessmentService } from '../../services/assessmentService';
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

const COPY = {
  evaluation: {
    title: 'Evaluation test',
    blurb: 'A short mixed test across your semester\'s topics: tap, drag, slide and fill in, one question at a time. It finds your weak and strong topics so Steve knows where to start. Steve keeps you company but gives no hints, and you see how each answer went only at the end: it\'s a map, not a grade.',
  },
  topic: {
    title: 'Topic test',
    blurb: 'Five questions on this topic. Your score updates your mastery for the topic. Steve can give you a hint on any question, never the answer.',
  },
  visual: {
    title: 'Visual test',
    blurb: "Hands-on questions drawn like the lesson's scenes: tap, drag, order and pick right on the picture. It is graded like any topic test, so your score updates your mastery and earns XP. Steve can give you a hint, never the answer.",
  },
};

/**
 * Hosts both test types: /assessments/evaluation and /assessments/topic/:topicId.
 * Phases: intro -> running -> results. Starting is an explicit click so a page view never creates an attempt.
 */
export default function AssessmentPage({ kind }) {
  const { topicId } = useParams();
  const [searchParams] = useSearchParams();
  // A topic with a visual pool opens its visual test by default (same grader, its own question pool);
  // ?pool=standard keeps the text test and ?pool=visual forces the visual one.
  const asked = searchParams.get('pool');
  const [hasVisual, setHasVisual] = useState(null);
  useEffect(() => {
    if (kind !== 'topic' || asked === 'standard' || asked === 'visual') return undefined;
    let alive = true;
    setHasVisual(null);
    assessmentService.getTopicTestPools(topicId)
      .then((res) => { if (alive) setHasVisual(res.data.visual > 0); })
      .catch(() => { if (alive) setHasVisual(false); });
    return () => { alive = false; };
  }, [kind, topicId, asked]);
  const visual = kind === 'topic' && (asked === 'visual' || (asked !== 'standard' && hasVisual === true));
  const poolPending = kind === 'topic' && !asked && hasVisual === null;
  const [phase, setPhase] = useState('intro');
  const [attempt, setAttempt] = useState(null);
  const [result, setResult] = useState(null);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const { addToast } = useToast();
  // No chatting with Steve mid-test (topic tests still get hints, the evaluation doesn't); once a
  // topic test is done, his chat is grounded in that topic so "walk me through it" teaches from the lesson.
  useSteveChatLock((phase === 'starting' || phase === 'running') && kind);
  const resultTopic = kind === 'topic' && phase === 'results' && result?.topics?.[0];
  useSteveTopic(resultTopic ? { id: resultTopic.topic_id, name: resultTopic.name } : null);

  const start = async () => {
    setPhase('starting');
    setError('');
    try {
      const res = kind === 'evaluation'
        ? await assessmentService.startEvaluation()
        : await assessmentService.startTopicTest(topicId, visual ? 'visual' : 'standard');
      setAttempt(res.data);
      setPhase('running');
    } catch (err) {
      setError(err.response?.data?.message ?? 'Could not start the test. Please try again.');
      setPhase('intro');
    }
  };

  const handleComplete = useCallback((data, { alreadySubmitted = false, endedByAdmin = false } = {}) => {
    setResult(data);
    setNotice(endedByAdmin ? 'Your teacher ended this test. Your answers so far were submitted.'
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
    setPhase('results');
  }, [addToast]);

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
          <p className="text-text-muted leading-relaxed">{copy.blurb}</p>
          {visual && (
            <p className="text-sm text-text-muted mt-3">
              Prefer plain questions? <Link to="?pool=standard" data-testid="standard-test-link" className="text-accent-ink hover:underline">Take the standard topic test</Link> instead.
            </p>
          )}
          <p className="flex items-center gap-2 text-sm text-text-muted mt-4">
            <Sparkles className="h-4 w-4 text-accent-ink" /> If you left a test unfinished, you'll pick up where you stopped.
          </p>
          {error && (
            <p className="flex items-center gap-2 text-sm text-red-400 mt-4" role="alert"><AlertCircle className="h-4 w-4" /> {error}</p>
          )}
          <button type="button" onClick={start} disabled={phase === 'starting' || poolPending} data-testid="start-test" data-pool={visual ? 'visual' : 'standard'}
            className="scene-primary mt-6 inline-flex items-center gap-2 px-6 py-2.5 rounded-full bg-sage-accent text-btn-primary-text font-medium hover:bg-sage-accent/90 disabled:opacity-60">
            {phase === 'starting' && <Loader2 className="h-4 w-4 animate-spin" />}
            {phase === 'starting' ? 'Starting…' : 'Start test'}
          </button>
        </div>
      )}

      {phase === 'running' && attempt && (
        <>
          {attempt.resumed && (
            <p className="text-sm font-semibold text-accent-ink">Welcome back - your test is resumed where you left it.</p>
          )}
          {evaluation
            ? <EvaluationRunner attempt={attempt} onComplete={handleComplete} />
            : <AssessmentRunner attempt={attempt} onComplete={handleComplete} vibrant={vibrant} />}
        </>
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
          {visual && suggestState && <SteveSuggests topicId={topicId} state={suggestState} />}
          <div className="flex flex-wrap justify-center gap-6">
            {kind === 'topic' && (
              <Link to={`/topics/${topicId}`} className="inline-flex items-center gap-2 text-sm font-medium text-accent-ink hover:underline">
                Back to the lesson
              </Link>
            )}
            <button type="button" onClick={() => { setAttempt(null); setResult(null); setPhase('intro'); }}
              className="inline-flex items-center gap-2 text-sm text-text-muted hover:text-text-main">
              <RotateCw className="h-4 w-4" /> Take another {kind === 'evaluation' ? 'evaluation' : visual ? 'visual test' : 'topic test'}
            </button>
          </div>
        </>
      )}
    </div>
  );
}
