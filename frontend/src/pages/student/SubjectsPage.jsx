import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router';
import { AlertCircle, ArrowRight, BookOpen, RefreshCcw } from 'lucide-react';
import { useNoScore } from '../../components/evaluation/evaluationGateContext';
import { subjectService } from '../../services/subjectService';
import { loadMyKnowledge, summarizeKnowledge } from '../../components/knowledge/useMyKnowledge';
import KnowledgeUpdating from '../../components/knowledge/KnowledgeUpdating';
import { LEVEL_STYLES } from '../../components/knowledge/knowledgeUtils';
import { topicVars } from '../../components/scene/topicTheme';
import { Ring } from '../../components/dashboard/gameBits';

/**
 * /subjects - the student's branch + semester subjects. Phase 15 Part 2: game-style cards on the
 * subject's topic gradient, with the average knowledge estimate over the topics they have started
 * and the weak / developing / strong counts (the knowledge estimate, as on the dashboard).
 */
export default function SubjectsPage() {
  const [state, setState] = useState({ status: 'loading', data: null });
  const [retries, setRetries] = useState(0);

  useEffect(() => {
    let cancelled = false;
    Promise.all([subjectService.getMine(), loadMyKnowledge()])
      .then(([mine, k]) => {
        if (cancelled) return;
        const subjects = mine.subjects
          .map((s) => ({ ...s, summary: summarizeKnowledge(s.topics, k) }))
          .sort((a, b) => (b.topics.length > 0) - (a.topics.length > 0)); // subjects with content first
        setState({ status: 'ready', data: { ...mine, subjects, kAvailable: k !== null, kStale: Boolean(k?.stale) } });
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
      <div className="max-w-7xl mx-auto space-y-6" aria-busy="true">
        <div className="h-9 w-48 bg-card-bg motion-safe:animate-pulse rounded-xl" />
        <div className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,20rem),1fr))] gap-6">
          {[1, 2, 3].map((i) => (
            <div key={i} className="h-64 bg-card-bg motion-safe:animate-pulse rounded-3xl" />
          ))}
        </div>
      </div>
    );
  }

  if (state.status === 'error') {
    return (
      <div className="game-surface flex flex-col items-center justify-center min-h-[50vh] text-center">
        <AlertCircle className="h-12 w-12 text-red-500 mb-4" />
        <h2 className="text-xl font-semibold mb-2 text-text-main">Couldn't load your subjects</h2>
        <button onClick={retry} className="game-btn">
          <RefreshCcw className="h-4 w-4" /> Try again
        </button>
      </div>
    );
  }

  const { branch, semester, subjects, kAvailable, kStale } = state.data;

  return (
    <div className="game-surface max-w-7xl mx-auto space-y-8 animate-in fade-in slide-in-from-bottom-4">
      <div>
        <h1 className="text-2xl sm:text-3xl font-black text-text-main tracking-tight">My Subjects</h1>
        {branch && <p className="text-text-muted mt-1">{branch} · Semester {semester}</p>}
        {!kAvailable && <p className="mt-2 text-sm text-text-muted">Knowledge estimates are unavailable right now.</p>}
        <KnowledgeUpdating stale={kStale} className="mt-2" />
      </div>

      {subjects.length > 0 ? (
        <div className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,20rem),1fr))] gap-6">
          {subjects.map((s) => (
            <SubjectCard key={s.id} subject={s} />
          ))}
        </div>
      ) : (
        <div className="game-card text-center py-16 px-6">
          <BookOpen className="h-12 w-12 text-text-muted mx-auto mb-4" />
          <h3 className="text-lg font-bold text-text-main">No subjects yet</h3>
          <p className="text-text-muted mt-2">
            {branch ? `No subjects are set up for ${branch} semester ${semester} yet.` : (
              'Your branch and semester are set when you sign up; if your subjects look wrong, contact your admin.'
            )}
          </p>
        </div>
      )}
    </div>
  );
}

function SubjectCard({ subject }) {
  const noScore = useNoScore();
  const { summary } = subject;
  const empty = summary.topicCount === 0;
  const head = subject.topics[0]?.id;

  return (
    <Link
      to={`/subjects/${subject.id}`}
      style={empty ? undefined : topicVars(head)}
      className="game-card group flex flex-col overflow-hidden hover:border-pub-blue/60 transition-colors"
    >
      <div className={`p-5 ${empty ? 'bg-card-border/60 text-text-main' : 'game-grad'}`}>
        <h3 className="text-lg font-black leading-snug">{subject.name}</h3>
        <p className="mt-1 text-sm font-semibold">
          {empty ? 'No content yet' : `${summary.topicCount} ${summary.topicCount === 1 ? 'topic' : 'topics'}`}
          {subject.is_elective ? ' · Elective' : ''}
        </p>
      </div>

      {!empty && (
        <div className="flex items-center gap-4 p-5">
          <Ring value={summary.avg ?? 0} size={76} stroke={8}
            label={summary.avg == null ? noScore() : `Knowledge ${summary.avg} on average`}>
            <span className="text-xl font-black text-text-main tabular-nums">{summary.avg ?? '–'}</span>
          </Ring>
          <div className="min-w-0">
            <p className="text-sm font-bold text-text-main">
              {summary.avg == null ? noScore() : `Knowledge ${summary.avg} avg`}
            </p>
            <p className="text-xs text-text-muted">{summary.started}/{summary.topicCount} topics started</p>
            <div className="mt-2 flex flex-wrap gap-1.5 text-xs font-bold">
              {['weak', 'developing', 'strong'].map((lvl) => (
                <span key={lvl} className={`px-2 py-0.5 rounded-full ${LEVEL_STYLES.student[lvl].pill}`}>
                  {summary[lvl]} {(lvl === 'unassessed' ? noScore() : LEVEL_STYLES.student[lvl].label).toLowerCase()}
                </span>
              ))}
            </div>
          </div>
        </div>
      )}

      <span className="mt-auto flex items-center gap-1 px-5 pb-5 text-sm font-bold text-accent-ink">
        View topics <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5 motion-reduce:transition-none" />
      </span>
    </Link>
  );
}
