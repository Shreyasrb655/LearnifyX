import { Suspense, lazy, useCallback, useEffect, useState } from 'react';
import { AlertCircle, RefreshCcw } from 'lucide-react';
import { assessmentService } from '../../services/assessmentService';
import { knowledgeService } from '../../services/knowledgeService';
import { useAuth } from '../../hooks/useAuth';
import PathDashboard from '../../components/dashboard/PathDashboard';
import { UP_NEXT, useDashboardData } from '../../components/dashboard/useDashboardData';
import { currentSubjects } from '../../components/dashboard/upNext';
import { loadMyKnowledge } from '../../components/knowledge/useMyKnowledge';
import LiveTestCard from '../../components/classTests/LiveTestCard';
import { STORY_LESSONS } from '../../story/flag.js';
import StoryShelf from '../../story/StoryShelf.jsx';
import { NEW_DESIGN } from '../../newdesign/flag.js';
import EvaluationCard from '../../evaluation/EvaluationCard.jsx';
import { storyLevels } from '../../evaluation/levels.js';
import { useSubjectTests } from '../../evaluation/useSubjectTests.js';

// Phase 15 Part 2: the dashboard is direction A, the learning path (chosen 2026-12-08), decluttered
// on dash-v2 (2026-12-09): stats, knowledge by topic and recent tests moved to the Progress report;
// "Recommended for you" removed (the roadmap's "Up next" covers it). Every per-topic number here is
// the knowledge estimate ("Knowledge 54 · Weak").

const NewDashboard = NEW_DESIGN ? lazy(() => import('../../newdesign/NewDashboard.jsx')) : null;

function Dashboard({ mastery, k, reco, greeting }) {
  const d = useDashboardData(mastery, k, reco);
  // class-tests: a "Live test" card (countdown, Join, result) under the greeting when there is one.
  const tests = useSubjectTests(); // null unless the new evaluation is switched on
  if (NewDashboard) return <Suspense fallback={<p role="status">Loading your dashboard…</p>}><NewDashboard greeting={greeting} d={d} liveCard={<LiveTestCard />} evaluationCard={<EvaluationCard overview={tests} />} levels={storyLevels(tests)} /></Suspense>;
  const liveCard = STORY_LESSONS || tests ? <><LiveTestCard /><EvaluationCard overview={tests} />{STORY_LESSONS && <StoryShelf levels={storyLevels(tests)} />}</> : <LiveTestCard />;
  return <PathDashboard greeting={greeting} d={d} liveCard={liveCard} />;
}

export default function DashboardPage() {
  const { user } = useAuth();
  const [state, setState] = useState({ status: 'loading', data: null });
  const [reco, setReco] = useState(undefined); // undefined = loading, null = unavailable
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let alive = true;
    // Asked for together with the rest: one after the other, a hanging ML service was waited for twice.
    knowledgeService.myRecommendations(UP_NEXT)
      .then((r) => { if (alive) setReco(r.status === 'ok' && r.recommendations.length ? r : null); })
      .catch(() => { if (alive) setReco(null); });
    Promise.all([
      assessmentService.getMastery().then((res) => res.data),
      // The knowledge estimate is a nice-to-have; the dashboard renders without it.
      loadMyKnowledge(),
    ])
      .then(([mastery, k]) => {
        if (!alive) return;
        // Without the list of current topics nothing can be suggested safely: the error state with a retry.
        if (!currentSubjects(mastery)) throw new Error('current topics unavailable');
        const tests = mastery.tests_completed ?? { evaluation: 0, topic: 0 };
        // Brand-new students (no evaluation, no attempts) get a first-time welcome.
        const isNew = tests.evaluation === 0 && (mastery.attempts ?? []).length === 0;
        setState({ status: 'ready', data: { mastery, k, isNew } });
      })
      .catch((err) => {
        if (!alive || err.response?.status === 401) return;
        setState({ status: 'error', data: null });
      });
    return () => { alive = false; };
  }, [attempt]);

  const retry = useCallback(() => {
    setState({ status: 'loading', data: null });
    setReco(undefined);
    setAttempt((n) => n + 1);
  }, []);

  if (state.status === 'loading') {
    return (
      <div className="max-w-7xl mx-auto space-y-6" aria-busy="true">
        <div className="h-9 w-64 rounded-xl bg-card-bg motion-safe:animate-pulse" />
        <div className="grid grid-cols-1 gap-10 xl:grid-cols-[22rem_1fr] xl:gap-x-12">
          <div className="h-72 rounded-[1.75rem] bg-card-bg motion-safe:animate-pulse" />
          <div className="h-72 rounded-[1.75rem] bg-card-bg motion-safe:animate-pulse" />
        </div>
      </div>
    );
  }

  if (state.status === 'error') {
    return (
      <div className="flex flex-col items-center justify-center min-h-[50vh] text-center">
        <AlertCircle className="h-12 w-12 text-red-500 mb-4" />
        <h2 className="text-xl font-semibold mb-2 text-text-main">Oops! Something went wrong</h2>
        <p className="text-text-muted mb-6">Failed to load dashboard data. Please try again later.</p>
        <button onClick={retry} className="game-surface game-btn">
          <RefreshCcw className="h-4 w-4" /> Try again
        </button>
      </div>
    );
  }

  const data = state.data;
  const firstName = user?.name?.trim().split(/\s+/)[0];
  const greeting = data.isNew
    ? `Welcome to LearnifyX${firstName ? `, ${firstName}` : ''}!`
    : `Welcome back${firstName ? `, ${firstName}` : ''}!`;

  return (
    <div className="max-w-7xl mx-auto animate-in fade-in slide-in-from-bottom-4">
      <Dashboard mastery={data.mastery} k={data.k} reco={reco} greeting={greeting} />
    </div>
  );
}
