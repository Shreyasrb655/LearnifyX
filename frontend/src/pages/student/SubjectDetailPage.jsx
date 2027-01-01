import { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router';
import { AlertCircle, ArrowLeft, BookOpen, Check, ClipboardCheck, RefreshCcw } from 'lucide-react';
import { useNoScore } from '../../components/evaluation/evaluationGateContext';
import { TopicIcon } from '../../components/dashboard/topicIcons';
import { subjectService } from '../../services/subjectService';
import { loadMyKnowledge, summarizeKnowledge, topicKnowledge } from '../../components/knowledge/useMyKnowledge';
import KnowledgeUpdating from '../../components/knowledge/KnowledgeUpdating';
import { LEVEL_STYLES } from '../../components/knowledge/knowledgeUtils';
import { topicVars } from '../../components/scene/topicTheme';
import { LevelPill, Ring } from '../../components/dashboard/gameBits';

const LEVEL_ORDER = { weak: 0, developing: 1, unassessed: 2, strong: 3 };

/**
 * /subjects/:subjectId - the subject's topics, weakest first by knowledge estimate, each linking to
 * its lesson (/topics/:id) and topic test (/assessments/topic/:id) when that content exists.
 * Phase 15 Part 2: game style, with the knowledge estimate as the topic's one number.
 */
export default function SubjectDetailPage() {
  const noScore = useNoScore();
  const { subjectId } = useParams();
  const [retries, setRetries] = useState(0);
  const [result, setResult] = useState({ key: null, status: 'loading', data: null });
  const requestKey = `${subjectId}:${retries}`;

  useEffect(() => {
    let cancelled = false;
    Promise.all([subjectService.getTopics(subjectId), loadMyKnowledge()])
      .then(([subject, k]) => {
        if (cancelled) return;
        const topics = subject.topics
          .map((t) => ({ ...t, ...topicKnowledge(k, t.id) }))
          .sort((a, b) => LEVEL_ORDER[a.level] - LEVEL_ORDER[b.level] || (a.knowledge ?? 0) - (b.knowledge ?? 0) || a.order_index - b.order_index || a.id - b.id);
        setResult({ key: requestKey, status: 'ready', data: { ...subject, topics, summary: summarizeKnowledge(subject.topics, k), kAvailable: k !== null, kStale: Boolean(k?.stale) } });
      })
      .catch((err) => !cancelled && setResult({ key: requestKey, status: err.response?.status === 404 ? 'not-found' : 'error', data: null }));
    return () => {
      cancelled = true;
    };
  }, [subjectId, requestKey]);

  const retry = useCallback(() => setRetries((n) => n + 1), []);
  const status = result.key === requestKey ? result.status : 'loading';

  if (status === 'loading') {
    return (
      <div className="max-w-5xl mx-auto space-y-6" aria-busy="true">
        <div className="h-40 bg-card-bg motion-safe:animate-pulse rounded-[1.75rem]" />
        {[1, 2, 3, 4].map((i) => (
          <div key={i} className="h-24 bg-card-bg motion-safe:animate-pulse rounded-3xl" />
        ))}
      </div>
    );
  }

  if (status !== 'ready') {
    return (
      <div className="game-surface flex flex-col items-center justify-center min-h-[50vh] text-center">
        <AlertCircle className="h-12 w-12 text-red-500 mb-4" />
        <h2 className="text-xl font-semibold mb-2 text-text-main">
          {status === 'not-found' ? 'Subject not found' : "Couldn't load this subject"}
        </h2>
        {status === 'error' ? (
          <button onClick={retry} className="game-btn">
            <RefreshCcw className="h-4 w-4" /> Try again
          </button>
        ) : (
          <Link to="/subjects" className="text-accent-ink font-bold">&larr; Back to Subjects</Link>
        )}
      </div>
    );
  }

  const subject = result.data;
  const { summary } = subject;
  const head = [...subject.topics].sort((a, b) => a.order_index - b.order_index)[0]?.id;

  return (
    <div className="game-surface max-w-5xl mx-auto space-y-8 animate-in fade-in slide-in-from-bottom-4">
      <div className="game-hero p-5 sm:p-8" style={head ? topicVars(head) : undefined}>
        <Link to="/subjects" className="relative mb-4 inline-flex items-center gap-1.5 text-sm font-bold text-white hover:underline underline-offset-4">
          <ArrowLeft className="h-4 w-4" aria-hidden="true" /> Back to Subjects
        </Link>
        <div className="relative flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
          <div className="min-w-0">
            <h1 className="text-2xl sm:text-3xl font-black break-words">{subject.name}</h1>
            {subject.description && <p className="mt-2 text-white">{subject.description}</p>}
            <div className="mt-4 flex flex-wrap gap-2 text-xs font-extrabold">
              {['weak', 'developing', 'strong'].map((lvl) => (
                <span key={lvl} className="rounded-full bg-black/25 px-2.5 py-1 text-white">
                  {summary[lvl]} {(lvl === 'unassessed' ? noScore() : LEVEL_STYLES.student[lvl].label).toLowerCase()}
                </span>
              ))}
            </div>
          </div>
          <div className="flex shrink-0 items-center gap-3">
            <Ring value={summary.avg ?? 0} size={92} stroke={9} className="rounded-full bg-black/20"
              label={summary.avg == null ? noScore() : `Knowledge ${summary.avg} on average`}>
              <span className="text-2xl font-black text-white tabular-nums">{summary.avg ?? '–'}</span>
            </Ring>
            <p className="text-sm font-semibold text-white">
              knowledge avg
              <span className="block text-xs">{summary.started}/{summary.topicCount} topics started</span>
            </p>
          </div>
        </div>
      </div>

      <div>
        <h2 className="text-xl font-black text-text-main mb-1">Topics</h2>
        <p className="text-sm text-text-muted mb-4">
          Weakest first, so you know where to start.{!subject.kAvailable && ' Knowledge estimates are unavailable right now.'}
        </p>
        <KnowledgeUpdating stale={subject.kStale} className="-mt-2 mb-4" />

        {subject.topics.length === 0 ? (
          <div className="game-card p-8 text-center text-text-muted">
            No topics have been added to this subject yet.
          </div>
        ) : (
          <ul className="space-y-4">
            {subject.topics.map((t) => (
              <TopicRow key={t.id} topic={t} />
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}

function TopicRow({ topic }) {
  const hasTest = topic.question_count > 0;
  const fresh = topic.knowledge == null;
  const off = 'inline-flex items-center justify-center gap-1.5 rounded-2xl border-2 border-card-border px-4 py-2 text-sm font-bold text-text-muted cursor-not-allowed';

  return (
    // Phase 15: stacks (buttons full width below the name) until the row itself is 36rem wide.
    <li className="@container game-card p-4 sm:p-5" style={topicVars(topic.id)}>
      <div className="flex flex-col gap-4 @xl:flex-row @xl:items-center @xl:gap-6">
        <div className="flex min-w-0 flex-1 items-center gap-4">
          <Ring value={fresh ? 0 : topic.knowledge} size={60} stroke={5}>
            <span className={`path-node h-12 w-12 !border-b-4 ${fresh ? 'bg-card-border' : 'game-grad'}`}>
              {topic.level === 'strong' ? <Check className="h-6 w-6 text-white" strokeWidth={3} aria-hidden="true" />
                : <TopicIcon topicId={topic.id} className={`h-5 w-5 ${fresh ? 'text-text-muted' : 'text-white'}`} aria-hidden="true" />}
            </span>
          </Ring>
          <div className="min-w-0">
            <h3 className="font-extrabold text-text-main break-words">{topic.name}</h3>
            <p className="mt-1"><LevelPill level={topic.level} knowledge={topic.knowledge} topicId={topic.id} /></p>
          </div>
        </div>
        <div className="grid grid-cols-1 @xs:grid-cols-2 gap-2 shrink-0 @xl:flex @xl:flex-wrap">
          {topic.has_lesson ? (
            <Link to={`/topics/${topic.id}`} className="game-btn !min-h-10 !py-2 text-sm">
              <BookOpen className="h-4 w-4" /> Learn
            </Link>
          ) : (
            <span className={off} aria-disabled="true" title="No lesson published for this topic yet">
              <BookOpen className="h-4 w-4" /> No content yet
            </span>
          )}
          {hasTest ? (
            <Link to={`/assessments/topic/${topic.id}`} className="inline-flex items-center justify-center gap-1.5 rounded-2xl border-2 border-b-4 border-card-border px-4 py-2 text-sm font-bold text-text-main hover:border-pub-blue/60 transition-colors">
              <ClipboardCheck className="h-4 w-4" /> Topic test
            </Link>
          ) : (
            <span className={off} aria-disabled="true" title="No test questions for this topic yet">
              <ClipboardCheck className="h-4 w-4" /> No test yet
            </span>
          )}
        </div>
      </div>
    </li>
  );
}
