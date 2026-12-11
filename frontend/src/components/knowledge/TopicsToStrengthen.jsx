import { Link } from 'react-router';
import { ArrowRight, CheckCircle2 } from 'lucide-react';
import { LEVEL_STYLES, daysAgo, fmtKnowledge } from './knowledgeUtils';

const TONE = {
  student: {
    row: 'border-card-border bg-app-bg/40',
    name: 'text-text-main',
    meta: 'text-text-muted',
    track: 'bg-app-bg',
    marker: 'bg-text-muted/60',
    learn: 'bg-btn-primary text-btn-primary-text hover:bg-btn-primary/90',
    empty: 'text-text-muted',
  },
  admin: {
    row: 'border-slate-200 bg-slate-50 dark:border-slate-700 dark:bg-slate-900/40',
    name: 'text-slate-900 dark:text-white',
    meta: 'text-slate-500 dark:text-slate-400',
    track: 'bg-slate-200 dark:bg-slate-700',
    marker: 'bg-slate-500',
    learn: 'bg-brand-600 text-white hover:bg-brand-700',
    empty: 'text-slate-500 dark:text-slate-400',
  },
};

/**
 * Weak topics, weakest first, each with its knowledge level and (for students) a Learn button.
 * `topics` is the KT state's to_strengthen list; `weakBelow` marks the weak cut-off on each bar.
 */
export default function TopicsToStrengthen({ topics, tone = 'student', learn = true, weakBelow = 62 }) {
  const t = TONE[tone];
  const styles = LEVEL_STYLES[tone];
  if (!topics?.length) {
    return (
      <div className={`flex items-center gap-2 py-6 justify-center text-sm ${t.empty}`}>
        <CheckCircle2 className="h-4 w-4" /> No weak topics found so far.
      </div>
    );
  }
  return (
    <ol className="space-y-2">
      {topics.map((topic, i) => (
        <li key={topic.topic_id} className={`flex items-center gap-4 p-3 rounded-xl border ${t.row}`}>
          <span className={`w-5 text-sm font-semibold tabular-nums ${t.meta}`}>{i + 1}</span>
          <div className="flex-1 min-w-0">
            <div className="flex items-baseline justify-between gap-3">
              <p className={`text-sm font-semibold truncate ${t.name}`}>{topic.topic_name}</p>
              <span className={`shrink-0 text-xs font-bold tabular-nums ${t.name}`}>Knowledge {fmtKnowledge(topic.knowledge)} · Weak</span>
            </div>
            <div className={`relative mt-1.5 h-1.5 rounded-full ${t.track}`}>
              <div className={`h-full rounded-full ${styles.weak.bar}`} style={{ width: `${topic.knowledge}%` }} />
              <span className={`absolute -top-0.5 h-2.5 w-px ${t.marker}`} style={{ left: `${weakBelow}%` }} aria-hidden />
            </div>
            <p className={`mt-1 text-xs ${t.meta}`}>
              {topic.subject_name} · {topic.answers} answers · practised {daysAgo(topic.last_practiced)}
            </p>
          </div>
          {learn && (
            <Link
              to={`/topics/${topic.topic_id}`}
              className={`shrink-0 inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-sm font-semibold transition-colors ${t.learn}`}
            >
              Learn <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          )}
        </li>
      ))}
    </ol>
  );
}
