import { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router';
import { AlertCircle, BookOpen, ClipboardCheck, RefreshCcw } from 'lucide-react';
import { subjectService } from '../../services/subjectService';
import { assessmentService } from '../../services/assessmentService';
import { masteryByTopic, sortWeakFirst, summarize, withMastery } from '../../components/assessment/subjectProgress';
import { MasteryBadge } from '../../components/assessment/MasteryBadge';
import { MASTERY_STYLES } from '../../components/assessment/masteryStyles';

/**
 * /subjects/:subjectId - the subject's topics with mastery badges, weak-first, each linking to its
 * lesson (/topics/:id) and topic test (/assessments/topic/:id) when that content exists.
 */
export default function SubjectDetailPage() {
  const { subjectId } = useParams();
  const [retries, setRetries] = useState(0);
  const [result, setResult] = useState({ key: null, status: 'loading', data: null });
  const requestKey = `${subjectId}:${retries}`;

  useEffect(() => {
    let cancelled = false;
    Promise.all([subjectService.getTopics(subjectId), assessmentService.getMastery()])
      .then(([subject, mastery]) => {
        if (cancelled) return;
        const topics = withMastery(subject.topics, masteryByTopic(mastery.data));
        setResult({ key: requestKey, status: 'ready', data: { ...subject, topics: sortWeakFirst(topics), summary: summarize(topics) } });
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
      <div className="max-w-5xl mx-auto space-y-6">
        <div className="h-32 bg-card-bg animate-pulse rounded-3xl" />
        {[1, 2, 3, 4].map((i) => (
          <div key={i} className="h-20 bg-card-bg animate-pulse rounded-2xl" />
        ))}
      </div>
    );
  }

  if (status !== 'ready') {
    return (
      <div className="flex flex-col items-center justify-center min-h-[50vh] text-center">
        <AlertCircle className="h-12 w-12 text-red-500 mb-4" />
        <h2 className="text-xl font-semibold mb-2 text-text-main">
          {status === 'not-found' ? 'Subject not found' : "Couldn't load this subject"}
        </h2>
        {status === 'error' ? (
          <button onClick={retry} className="flex items-center gap-2 px-4 py-2 bg-sage-accent text-btn-primary-text rounded-full font-medium">
            <RefreshCcw className="h-4 w-4" /> Try Again
          </button>
        ) : (
          <Link to="/subjects" className="text-accent-ink font-medium">&larr; Back to Subjects</Link>
        )}
      </div>
    );
  }

  const subject = result.data;
  const { summary } = subject;

  return (
    <div className="max-w-5xl mx-auto space-y-8 animate-in fade-in slide-in-from-bottom-4">
      <div className="bg-card-bg border border-card-border rounded-3xl p-5 sm:p-8">
        <Link to="/subjects" className="text-sm font-medium text-accent-ink mb-4 inline-block">
          &larr; Back to Subjects
        </Link>
        <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-4">
          <div className="min-w-0">
            <h1 className="text-2xl sm:text-3xl font-bold text-text-main break-words">{subject.name}</h1>
            {subject.description && <p className="text-text-muted mt-2">{subject.description}</p>}
          </div>
          <div className="sm:text-right shrink-0">
            <span className="text-3xl font-bold text-text-main">{summary.avgMastery !== null ? `${summary.avgMastery}%` : '-'}</span>
            <p className="text-xs text-text-muted">
              avg mastery · {summary.assessedCount}/{summary.topicCount} topics assessed
            </p>
          </div>
        </div>
        <div className="flex flex-wrap gap-2 text-xs font-semibold mt-4">
          <span className={`px-2.5 py-0.5 rounded-full ${MASTERY_STYLES.weak.badge}`}>{summary.weak} weak</span>
          <span className={`px-2.5 py-0.5 rounded-full ${MASTERY_STYLES.developing.badge}`}>{summary.developing} developing</span>
          <span className={`px-2.5 py-0.5 rounded-full ${MASTERY_STYLES.strong.badge}`}>{summary.strong} strong</span>
        </div>
      </div>

      <div>
        <h2 className="text-xl font-bold text-text-main mb-1">Topics</h2>
        <p className="text-sm text-text-muted mb-4">Weakest first, so you know where to start.</p>

        {subject.topics.length === 0 ? (
          <div className="bg-card-bg border border-card-border rounded-2xl p-8 text-center text-text-muted">
            No topics have been added to this subject yet.
          </div>
        ) : (
          <ul className="space-y-3">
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
  const linkBase = 'inline-flex items-center gap-1.5 px-4 py-2 rounded-full text-sm font-semibold transition-colors';

  return (
    // Phase 15: stacks (buttons full width below the name) until the row itself is 36rem wide.
    <li className="@container bg-card-bg border border-card-border rounded-2xl p-4 sm:p-5">
      <div className="flex flex-col gap-3 @xl:flex-row @xl:items-center @xl:gap-6">
      <div className="flex-1 min-w-0">
        <div className="flex flex-wrap items-center gap-2">
          <h3 className="font-semibold text-text-main break-words min-w-0">{topic.name}</h3>
          <MasteryBadge state={topic.state} />
          {topic.mastery_score !== null && <span className="text-xs text-text-muted">{Math.round(topic.mastery_score)}%</span>}
        </div>
      </div>
      <div className="grid grid-cols-1 @xs:grid-cols-2 gap-2 shrink-0 @xl:flex @xl:flex-wrap [&>*]:justify-center">
        {topic.has_lesson ? (
          <Link to={`/topics/${topic.id}`} className={`${linkBase} bg-btn-primary text-btn-primary-text hover:bg-btn-primary/90`}>
            <BookOpen className="h-4 w-4" /> Learn
          </Link>
        ) : (
          <span className={`${linkBase} bg-card-border text-text-muted cursor-not-allowed`} aria-disabled="true" title="No lesson published for this topic yet">
            <BookOpen className="h-4 w-4" /> No content yet
          </span>
        )}
        {hasTest ? (
          <Link to={`/assessments/topic/${topic.id}`} className={`${linkBase} border border-card-border text-text-main hover:border-sage-accent/50`}>
            <ClipboardCheck className="h-4 w-4" /> Topic test
          </Link>
        ) : (
          <span className={`${linkBase} border border-card-border text-text-muted cursor-not-allowed`} aria-disabled="true" title="No test questions for this topic yet">
            <ClipboardCheck className="h-4 w-4" /> No test yet
          </span>
        )}
      </div>
      </div>
    </li>
  );
}
