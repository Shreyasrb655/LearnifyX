import { useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router';
import { AlertCircle, ClipboardCheck, Loader2, RotateCw, Sparkles } from 'lucide-react';
import { assessmentService } from '../../services/assessmentService';
import AssessmentRunner from '../../components/assessment/AssessmentRunner';
import AssessmentResults from '../../components/assessment/AssessmentResults';
import { useToast } from '../../components/ui/Toast';
import { steveEvents } from '../../components/steve/steveBus';
import { revealsFromResult } from '../../components/steve/steveReveals';
import { useSteveChatLock, useSteveTopic } from '../../components/steve/steveContext';

const COPY = {
  evaluation: {
    title: 'Evaluation test',
    blurb: 'A short mixed test across your semester\'s topics. It finds your weak and strong topics so Steve knows where to start. No hints on this one: just answer what you can, it\'s a map, not a grade.',
  },
  topic: {
    title: 'Topic test',
    blurb: 'Five questions on this topic. Your score updates your mastery for the topic. Steve can give you a hint on any question, never the answer.',
  },
  visual: {
    title: 'Visual test',
    blurb: 'Six hands-on questions, one per chapter: tap rows, order clauses, drag a bar, pick a region. It is graded like any topic test, so your score updates your mastery and earns XP. Steve can give you a hint, never the answer.',
  },
};

/**
 * Hosts both test types: /assessments/evaluation and /assessments/topic/:topicId.
 * Phases: intro -> running -> results. Starting is an explicit click so a page view never creates an attempt.
 */
export default function AssessmentPage({ kind }) {
  const { topicId } = useParams();
  const [searchParams] = useSearchParams();
  // /assessments/topic/:id?pool=visual runs the topic's visual test (its own question pool, same grader).
  const visual = kind === 'topic' && searchParams.get('pool') === 'visual';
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

  const handleComplete = (data, { alreadySubmitted = false } = {}) => {
    setResult(data);
    setNotice(alreadySubmitted ? 'This test was already submitted.' : '');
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
  };

  const copy = COPY[visual ? 'visual' : kind];

  return (
    <div className={`${visual ? 'max-w-5xl' : 'max-w-3xl'} mx-auto space-y-6`}>
      <div className="flex items-center gap-3">
        <ClipboardCheck className="h-7 w-7 text-accent-ink" />
        <div>
          <h1 className="text-2xl font-bold text-text-main">{copy.title}</h1>
          {attempt?.questions?.[0] && kind === 'topic' && <p className="text-sm text-text-muted">{attempt.questions[0].topic_name}</p>}
        </div>
      </div>

      {(phase === 'intro' || phase === 'starting') && (
        <div className="bg-card-bg border border-card-border rounded-2xl p-6 sm:p-8">
          <p className="text-text-muted leading-relaxed">{copy.blurb}</p>
          <p className="flex items-center gap-2 text-sm text-text-muted mt-4">
            <Sparkles className="h-4 w-4 text-accent-ink" /> If you left a test unfinished, you'll pick up where you stopped.
          </p>
          {error && (
            <p className="flex items-center gap-2 text-sm text-red-400 mt-4" role="alert"><AlertCircle className="h-4 w-4" /> {error}</p>
          )}
          <button type="button" onClick={start} disabled={phase === 'starting'}
            className="mt-6 inline-flex items-center gap-2 px-6 py-2.5 rounded-full bg-sage-accent text-btn-primary-text font-medium hover:bg-sage-accent/90 disabled:opacity-60">
            {phase === 'starting' && <Loader2 className="h-4 w-4 animate-spin" />}
            {phase === 'starting' ? 'Starting…' : 'Start test'}
          </button>
        </div>
      )}

      {phase === 'running' && attempt && (
        <>
          {attempt.resumed && (
            <p className="text-sm text-accent-ink">Welcome back - your test is resumed where you left it.</p>
          )}
          <AssessmentRunner attempt={attempt} onComplete={handleComplete} />
        </>
      )}

      {phase === 'results' && (
        <>
          {notice && <p className="text-sm text-text-muted">{notice}</p>}
          {result ? (
            <AssessmentResults result={result} questions={attempt?.questions} />
          ) : (
            <div className="bg-card-bg border border-card-border rounded-2xl p-6 text-center">
              <p className="text-text-main font-medium">Your answers for this test are already in.</p>
              <p className="text-sm text-text-muted mt-1">See your updated topic mastery on the Progress page.</p>
              <Link to="/progress" className="mt-4 inline-flex px-5 py-2 rounded-full bg-sage-accent text-btn-primary-text font-medium">
                Go to Progress
              </Link>
            </div>
          )}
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
