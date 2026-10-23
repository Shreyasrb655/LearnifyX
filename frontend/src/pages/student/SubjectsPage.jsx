import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router';
import { AlertCircle, BookOpen, ChevronRight, RefreshCcw } from 'lucide-react';
import { subjectService } from '../../services/subjectService';
import { assessmentService } from '../../services/assessmentService';
import { masteryByTopic, summarize, withMastery } from '../../components/assessment/subjectProgress';
import { MASTERY_STYLES } from '../../components/assessment/masteryStyles';

/**
 * /subjects - the student's branch + semester subjects with progress from /assessments/mastery:
 * average mastery over assessed topics, topic count, weak/strong counts.
 */
export default function SubjectsPage() {
  const [state, setState] = useState({ status: 'loading', data: null });
  const [retries, setRetries] = useState(0);

  useEffect(() => {
    let cancelled = false;
    Promise.all([subjectService.getMine(), assessmentService.getMastery()])
      .then(([mine, mastery]) => {
        if (cancelled) return;
        const byTopic = masteryByTopic(mastery.data);
        const subjects = mine.subjects
          .map((s) => ({ ...s, summary: summarize(withMastery(s.topics, byTopic)) }))
          .sort((a, b) => (b.topics.length > 0) - (a.topics.length > 0)); // subjects with content first
        setState({ status: 'ready', data: { ...mine, subjects } });
      })
      .catch(() => !cancelled && setState({ status: 'error', data: null }));
    return () => {
      cancelled = true;
    };
  }, [retries]);

  const retry = useCallback(() => {
    setState({ status: 'loading', data: null });
    setRetries((n) => n + 1);
  }, []);

  if (state.status === 'loading') {
    return (
      <div className="max-w-7xl mx-auto space-y-6">
        <div className="h-8 w-48 bg-card-bg animate-pulse rounded-lg" />
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {[1, 2, 3, 4, 5, 6].map((i) => (
            <div key={i} className="h-56 bg-card-bg border border-card-border animate-pulse rounded-3xl" />
          ))}
        </div>
      </div>
    );
  }

  if (state.status === 'error') {
    return (
      <div className="flex flex-col items-center justify-center min-h-[50vh] text-center">
        <AlertCircle className="h-12 w-12 text-red-500 mb-4" />
        <h2 className="text-xl font-semibold mb-2 text-text-main">Couldn't load your subjects</h2>
        <button onClick={retry} className="flex items-center gap-2 px-4 py-2 bg-sage-accent text-btn-primary-text rounded-full font-medium">
          <RefreshCcw className="h-4 w-4" /> Try Again
        </button>
      </div>
    );
  }

  const { branch, semester, subjects } = state.data;

  return (
    <div className="max-w-7xl mx-auto space-y-8 animate-in fade-in slide-in-from-bottom-4">
      <div>
        <h1 className="text-3xl font-extrabold text-text-main tracking-tight">My Subjects</h1>
        {branch && <p className="text-text-muted mt-1">{branch} · Semester {semester}</p>}
      </div>

      {subjects.length > 0 ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {subjects.map((s) => (
            <SubjectProgressCard key={s.id} subject={s} />
          ))}
        </div>
      ) : (
        <div className="text-center py-16 bg-card-bg border border-card-border rounded-3xl">
          <BookOpen className="h-12 w-12 text-text-muted mx-auto mb-4" />
          <h3 className="text-lg font-semibold text-text-main">No subjects yet</h3>
          <p className="text-text-muted mt-2">
            {branch ? `No subjects are set up for ${branch} semester ${semester} yet.` : (
              <>Set your branch and semester in your <Link to="/profile" className="text-sage-accent underline">profile</Link> to see your subjects.</>
            )}
          </p>
        </div>
      )}
    </div>
  );
}

function SubjectProgressCard({ subject }) {
  const { summary } = subject;
  const empty = summary.topicCount === 0;

  return (
    <Link
      to={`/subjects/${subject.id}`}
      className={`bg-card-bg border border-card-border p-6 rounded-3xl flex flex-col hover:border-sage-accent/50 transition-colors group ${empty ? 'opacity-70' : ''}`}
    >
      <h3 className="text-lg font-bold text-text-main">{subject.name}</h3>
      <p className="text-sm text-text-muted mt-1 mb-5">
        {empty ? 'No content yet' : `${summary.topicCount} ${summary.topicCount === 1 ? 'topic' : 'topics'}`}
        {subject.is_elective ? ' · Elective' : ''}
      </p>

      {!empty && (
        <>
          <div className="flex items-baseline justify-between mb-2">
            <span className="text-xs text-text-muted">Avg mastery</span>
            <span className="text-xl font-bold text-text-main">{summary.avgMastery !== null ? `${summary.avgMastery}%` : 'Not assessed'}</span>
          </div>
          <div className="w-full h-1.5 bg-app-bg rounded-full overflow-hidden mb-4">
            <div className="h-full bg-sage-accent rounded-full transition-all duration-700" style={{ width: `${summary.avgMastery ?? 0}%` }} />
          </div>
          <div className="flex flex-wrap gap-2 text-xs font-semibold mb-6">
            <span className={`px-2.5 py-0.5 rounded-full ${MASTERY_STYLES.weak.badge}`}>{summary.weak} weak</span>
            <span className={`px-2.5 py-0.5 rounded-full ${MASTERY_STYLES.developing.badge}`}>{summary.developing} developing</span>
            <span className={`px-2.5 py-0.5 rounded-full ${MASTERY_STYLES.strong.badge}`}>{summary.strong} strong</span>
            {summary.assessedCount < summary.topicCount && (
              <span className={`px-2.5 py-0.5 rounded-full ${MASTERY_STYLES.unassessed.badge}`}>
                {summary.topicCount - summary.assessedCount} not assessed
              </span>
            )}
          </div>
        </>
      )}

      <span className="mt-auto inline-flex items-center gap-1 text-sm font-semibold text-sage-accent">
        View topics <ChevronRight className="h-4 w-4 group-hover:translate-x-0.5 transition-transform" />
      </span>
    </Link>
  );
}
