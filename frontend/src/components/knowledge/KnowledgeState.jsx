import { LEVEL_STYLES, LEVELS, fmtKnowledge } from './knowledgeUtils';

const TONE = {
  student: { tile: 'bg-card-bg border-card-border', value: 'text-text-main', label: 'text-text-muted',
    row: 'border-card-border', name: 'text-text-main', meta: 'text-text-muted', track: 'bg-app-bg' },
  admin: { tile: 'bg-white border-slate-200 dark:bg-slate-800 dark:border-slate-700', value: 'text-slate-900 dark:text-white',
    label: 'text-slate-500 dark:text-slate-400', row: 'border-slate-100 dark:border-slate-700/60',
    name: 'text-slate-900 dark:text-slate-100', meta: 'text-slate-500 dark:text-slate-400', track: 'bg-slate-200 dark:bg-slate-700' },
};

/** Strong / developing / weak / not-assessed counts as small tiles. */
export function KnowledgeSummary({ summary, tone = 'student' }) {
  const t = TONE[tone];
  const styles = LEVEL_STYLES[tone];
  return (
    <div className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,7rem),1fr))] sm:grid-cols-4 gap-3">
      {['strong', 'developing', 'weak', 'unassessed'].map((lvl) => (
        <div key={lvl} className={`rounded-xl border p-3 ${t.tile}`}>
          <span className={`inline-flex px-2 py-0.5 rounded-full text-xs font-semibold ${styles[lvl].pill}`}>{styles[lvl].label}</span>
          <p className={`mt-2 text-2xl font-bold tabular-nums ${t.value}`}>{summary?.[lvl] ?? 0}</p>
          <p className={`text-xs ${t.label}`}>topic{summary?.[lvl] === 1 ? '' : 's'}</p>
        </div>
      ))}
    </div>
  );
}

/** Every topic with its knowledge level, grouped weak -> developing -> strong -> not assessed. */
export function TopicLevels({ topics, tone = 'student', bars = true }) {
  const t = TONE[tone];
  const styles = LEVEL_STYLES[tone];
  const ordered = LEVELS.flatMap((lvl) => topics.filter((x) => x.level === lvl));
  return (
    <ul>
      {ordered.map((topic) => (
        <li key={topic.topic_id} className={`flex items-center gap-3 py-2.5 border-b last:border-0 ${t.row}`}>
          <div className="flex-1 min-w-0">
            <p className={`text-sm font-medium truncate ${t.name}`}>{topic.topic_name}</p>
            <p className={`text-xs truncate ${t.meta}`}>{topic.subject_name}{topic.answers ? ` · ${topic.answers} answers` : ''}</p>
          </div>
          {bars && (
            <div className={`hidden sm:block w-28 h-1.5 rounded-full ${t.track}`}>
              <div className={`h-full rounded-full ${styles[topic.level].bar}`} style={{ width: `${topic.knowledge}%` }} />
            </div>
          )}
          <span className={`w-8 text-right text-sm font-semibold tabular-nums ${t.name}`}>
            {topic.level === 'unassessed' ? '—' : fmtKnowledge(topic.knowledge)}
          </span>
          <span className={`shrink-0 min-w-[5.5rem] text-center px-2 py-0.5 rounded-full text-xs font-semibold ${styles[topic.level].pill}`}>
            {styles[topic.level].label}
          </span>
        </li>
      ))}
    </ul>
  );
}
