import { useCallback } from 'react';
import { Link } from 'react-router';
import { AlertCircle, ArrowRight, RefreshCcw, Sparkles } from 'lucide-react';
import { knowledgeService } from '../../services/knowledgeService';
import KnowledgeChart from '../../components/knowledge/KnowledgeChart';
import TopicsToStrengthen from '../../components/knowledge/TopicsToStrengthen';
import { KnowledgeSummary, TopicLevels } from '../../components/knowledge/KnowledgeState';
import { LEVEL_STYLES, fmtKnowledge, levelOf } from '../../components/knowledge/knowledgeUtils';
import { useLoad } from '../../hooks/useLoad';

const card = 'bg-card-bg border border-card-border rounded-2xl p-6';

/**
 * Progress Report: the student's knowledge dashboard, from the knowledge-tracing model.
 * Topics to strengthen (weakest first), knowledge over time, and a strong/developing/weak summary.
 */
export default function ProgressPage() {
  const load = useCallback(
    () => Promise.all([knowledgeService.myState(), knowledgeService.myTrajectory()]),
    []
  );
  const { data, error: failure, loading, reload } = useLoad(load);
  const [state, trajectory] = data ?? [];
  const error = failure && (failure.response?.status === 503
    ? 'Your knowledge report is temporarily unavailable. Please try again in a moment.'
    : 'Failed to load your progress report.');

  if (loading) {
    return (
      <div className="max-w-7xl mx-auto space-y-6">
        <div className="h-8 w-56 bg-card-bg animate-pulse rounded-lg" />
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="h-40 bg-card-bg animate-pulse rounded-2xl" />
          <div className="lg:col-span-2 h-40 bg-card-bg animate-pulse rounded-2xl" />
        </div>
        <div className="h-80 bg-card-bg animate-pulse rounded-2xl" />
      </div>
    );
  }

  if (error) {
    return (
      <div className="p-6 flex flex-col items-center justify-center min-h-[50vh] text-center">
        <AlertCircle className="h-12 w-12 text-red-500 mb-4" />
        <h2 className="text-xl font-semibold mb-2 text-text-main">Oops! Something went wrong</h2>
        <p className="text-text-muted mb-6">{error}</p>
        <button onClick={reload} className="flex items-center gap-2 px-4 py-2 bg-sage-accent text-btn-primary-text rounded-full font-medium">
          <RefreshCcw className="h-4 w-4" /> Try Again
        </button>
      </div>
    );
  }

  const bands = state.bands;
  const overall = state.overall?.knowledge ?? null;
  const overallLevel = levelOf(overall, bands);
  const started = state.answers > 0;

  return (
    <div className="max-w-7xl mx-auto space-y-6 animate-in fade-in slide-in-from-bottom-4">
      <div>
        <h1 className="text-3xl font-extrabold text-text-main tracking-tight">Progress Report</h1>
        <p className="text-text-muted mt-1">
          What you know, topic by topic. It updates after every topic test and study session.
        </p>
      </div>

      {!started && (
        <div className={`${card} flex flex-col sm:flex-row sm:items-center gap-4`}>
          <Sparkles className="h-8 w-8 text-accent-ink shrink-0" />
          <div className="flex-1">
            <h2 className="font-semibold text-text-main">Your knowledge map starts with your first test</h2>
            <p className="text-sm text-text-muted">
              Take a topic test and this page will show where you stand on each topic and what to strengthen next.
            </p>
          </div>
          <Link to="/subjects" className="btn-gradient inline-flex items-center gap-2 px-4 py-2 rounded-full text-sm font-semibold text-white">
            Browse subjects <ArrowRight className="h-4 w-4" />
          </Link>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className={`${card} flex flex-col justify-center`}>
          <p className="text-sm font-medium text-text-muted">Overall knowledge</p>
          <p className="mt-1 text-5xl font-extrabold text-text-main tabular-nums">
            {fmtKnowledge(overall)}<span className="text-xl font-semibold text-text-muted">{overall !== null ? '/100' : ''}</span>
          </p>
          <span className={`mt-3 self-start px-2.5 py-0.5 rounded-full text-xs font-semibold ${LEVEL_STYLES.student[overallLevel].pill}`}>
            {LEVEL_STYLES.student[overallLevel].label}
          </span>
          <p className="mt-3 text-xs text-text-muted">
            Your average chance of answering a medium question right, across your {state.topics.length} topics.
          </p>
        </div>
        <div className={`${card} lg:col-span-2`}>
          <h2 className="text-lg font-semibold text-text-main mb-4">Your topics at a glance</h2>
          <KnowledgeSummary summary={state.summary} />
          <p className="mt-4 text-xs text-text-muted">
            Strong is {bands.strong_from} and above. Weak is below {bands.weak_below}: the topics where practice pays off most.
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-5 gap-6 items-start">
        <section className={`${card} lg:col-span-3`}>
          <div className="flex items-baseline justify-between mb-4">
            <h2 className="text-lg font-semibold text-text-main">Topics to strengthen</h2>
            <span className="text-xs text-text-muted">weakest first</span>
          </div>
          {started
            ? <TopicsToStrengthen topics={state.to_strengthen} weakBelow={bands.weak_below} />
            : <p className="text-sm text-text-muted py-6 text-center">Appears after your first topic test.</p>}
        </section>
        <section className={`${card} lg:col-span-2`}>
          <h2 className="text-lg font-semibold text-text-main mb-2">All topics</h2>
          <TopicLevels topics={state.topics} bars={false} />
        </section>
      </div>

      <section className={card}>
        <h2 className="text-lg font-semibold text-text-main">Your knowledge over time</h2>
        <p className="text-sm text-text-muted mb-4">
          Pick a topic to highlight it. The shaded band is the weak range, below {bands.weak_below}.
        </p>
        <KnowledgeChart
          trajectory={trajectory}
          initialTopicId={state.topics.find((t) => t.level !== 'unassessed')?.topic_id ?? null /* weakest first */}
          weakBelow={bands.weak_below}
        />
      </section>
    </div>
  );
}
