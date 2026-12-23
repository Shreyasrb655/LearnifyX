import { useCallback, useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router';
import { ArrowDown, ArrowUp, ChevronLeft, ChevronRight, Search } from 'lucide-react';
import { knowledgeService } from '../../../services/knowledgeService';
import { LevelPill, Loading, MonitorError, Panel } from '../../../components/admin/monitor/MonitorUI';
import { daysAgo, fmtKnowledge, levelOf } from '../../../components/knowledge/knowledgeUtils';
import { RiskBadge } from '../../../components/admin/monitor/RiskUI';
import { useLoad } from '../../../hooks/useLoad';
import SyntheticToggle from './SyntheticToggle';
import { useIncludeSynthetic } from './useIncludeSynthetic';
import StackTable from '../../../components/common/StackTable.jsx';
import { fmtIstWhen } from '../../../utils/ist';

const PAGE_SIZE = 25;

// Sortable columns. Missing values sort last whichever way the column is sorted.
const COLUMNS = [
  { key: 'name', label: 'Student', sortValue: (s) => s.name?.toLowerCase() },
  { key: 'knowledge', label: 'Overall knowledge', sortValue: (s) => s.knowledge },
  { key: 'weak_topics', label: 'Weak topics', sortValue: (s) => s.weak_topics },
  { key: 'engagement', label: 'Engagement', sortValue: (s) => s.engagement },
  { key: 'last_active', label: 'Last active', sortValue: (s) => (s.last_active ? new Date(s.last_active).getTime() : null) },
  { key: 'tests', label: 'Tests', sortValue: (s) => s.tests },
  { key: 'risk', label: 'Risk', sortValue: (s) => s.risk?.probability, title: 'At-risk probability from the early-warning model (#4)' },
];

function compare(a, b, dir) {
  if (a === null || a === undefined) return b === null || b === undefined ? 0 : 1;
  if (b === null || b === undefined) return -1;
  return (a < b ? -1 : a > b ? 1 : 0) * dir;
}

export default function StudentsPage() {
  const navigate = useNavigate();
  const [includeSynthetic] = useIncludeSynthetic();
  const [query, setQuery] = useState('');
  const [level, setLevel] = useState('all');
  const [riskFilter, setRiskFilter] = useState('all');
  const [searchParams] = useSearchParams();
  // ?sort=risk (the Overview's at-risk links) opens the list riskiest first.
  const [sort, setSort] = useState(searchParams.get('sort') === 'risk' ? { key: 'risk', dir: -1 } : { key: 'knowledge', dir: 1 });
  const [page, setPage] = useState(0);

  const load = useCallback(() => knowledgeService.cohort(includeSynthetic), [includeSynthetic]);
  const { data, error, reload } = useLoad(load);

  const rows = useMemo(() => {
    if (!data) return [];
    const q = query.trim().toLowerCase();
    const col = COLUMNS.find((c) => c.key === sort.key);
    return data.students
      .filter((s) => !q || [s.name, s.usn, s.email].some((v) => v?.toLowerCase().includes(q)))
      .filter((s) => level === 'all' || levelOf(s.knowledge, data.bands) === level)
      .filter((s) => riskFilter === 'all' || (riskFilter === 'at_risk' ? s.risk?.at_risk : s.risk?.level === riskFilter))
      .sort((a, b) => compare(col.sortValue(a), col.sortValue(b), sort.dir) || a.id - b.id);
  }, [data, query, level, riskFilter, sort]);

  if (error) return <MonitorError message="Failed to load students." onRetry={reload} />;
  if (!data) return <Loading label="students" />;

  const pages = Math.max(1, Math.ceil(rows.length / PAGE_SIZE));
  const shown = Math.min(page, pages - 1); // the list can shrink under the current page
  const visible = rows.slice(shown * PAGE_SIZE, (shown + 1) * PAGE_SIZE);
  // Any change to what's listed starts again from the first page.
  const toggleSort = (key) => {
    setSort((s) => (s.key === key ? { key, dir: -s.dir } : { key, dir: key === 'name' ? 1 : -1 }));
    setPage(0);
  };

  return (
    <Panel
      title="Students"
      subtitle={`${rows.length} of ${data.students.length} shown · your own account is not listed`}
      action={<SyntheticToggle />}
    >
      {data.ml_error && (
        <p className="mb-4 text-sm text-amber-700 dark:text-amber-300">Knowledge columns are unavailable: {data.ml_error}</p>
      )}
      {data.risk_error && (
        <p className="mb-4 text-sm text-amber-700 dark:text-amber-300">The risk column is unavailable: {data.risk_error}</p>
      )}
      {(data.ml_stale || data.risk_stale) && (
        <p className="mb-4 text-sm text-amber-700 dark:text-amber-300" data-testid="cohort-updating">
          Updating... showing the last saved knowledge{data.risk_stale ? ' and risk' : ''}{data.ml_saved_at ? ` (from ${fmtIstWhen(data.ml_saved_at)})` : ''} while the ML service wakes up.
        </p>
      )}
      <div className="flex flex-col sm:flex-row gap-3 mb-4">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-500 dark:text-slate-400" />
          <input
            type="search"
            value={query}
            onChange={(e) => { setQuery(e.target.value); setPage(0); }}
            placeholder="Search by name, USN or email"
            className="w-full pl-9 pr-3 py-2 rounded-lg border border-slate-200 dark:border-slate-600 bg-white dark:bg-slate-900 text-sm text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-brand-500"
          />
        </div>
        <select
          value={level}
          onChange={(e) => { setLevel(e.target.value); setPage(0); }}
          aria-label="Filter by overall knowledge"
          className="px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-600 bg-white dark:bg-slate-900 text-sm text-slate-900 dark:text-white"
        >
          <option value="all">All knowledge levels</option>
          <option value="weak">Weak overall</option>
          <option value="developing">Developing overall</option>
          <option value="strong">Strong overall</option>
          <option value="unassessed">Not assessed yet</option>
        </select>
        <select
          value={riskFilter}
          onChange={(e) => { setRiskFilter(e.target.value); setPage(0); }}
          aria-label="Filter by risk"
          className="px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-600 bg-white dark:bg-slate-900 text-sm text-slate-900 dark:text-white"
        >
          <option value="all">Any risk</option>
          <option value="at_risk">At risk (any)</option>
          <option value="high">High risk</option>
          <option value="low">Low risk</option>
          <option value="too_new">Too new to tell</option>
        </select>
      </div>

      <StackTable className="overflow-x-auto -mx-5 sm:-mx-6" keepHead>
        <table className="w-full text-sm text-left">
          <thead>
            <tr className="border-y border-slate-200 dark:border-slate-700 text-xs text-slate-500 dark:text-slate-400">
              {COLUMNS.map((c) => (
                <th key={c.key} title={c.title} className="px-4 first:pl-5 sm:first:pl-6 last:pr-5 sm:last:pr-6 py-2.5 font-semibold whitespace-nowrap">
                  <button type="button" onClick={() => toggleSort(c.key)} className="inline-flex items-center gap-1 hover:text-slate-900 dark:hover:text-white">
                    {c.label}
                    {sort.key === c.key && (sort.dir === 1 ? <ArrowUp className="w-3 h-3" /> : <ArrowDown className="w-3 h-3" />)}
                  </button>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {visible.map((s) => {
              const lvl = levelOf(s.knowledge, data.bands);
              return (
                <tr
                  key={s.id}
                  onClick={() => navigate(`/admin/monitor/students/${s.id}`)}
                  className="border-b border-slate-100 dark:border-slate-700/60 hover:bg-slate-50 dark:hover:bg-slate-700/30 cursor-pointer"
                >
                  <td className="px-4 pl-5 sm:pl-6 py-3">
                    <p className="font-medium text-slate-900 dark:text-white flex items-center gap-2">
                      {s.name}
                      {s.is_synthetic && <span className="px-1.5 py-0.5 rounded text-[10px] font-semibold uppercase tracking-wide bg-violet-50 text-violet-600 dark:bg-violet-500/15 dark:text-violet-300">synthetic</span>}
                    </p>
                    <p className="text-xs text-slate-500 dark:text-slate-400">{s.usn ?? s.email}</p>
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-2">
                      <span className="w-7 font-semibold tabular-nums text-slate-900 dark:text-white">{fmtKnowledge(s.knowledge)}</span>
                      <LevelPill level={lvl} />
                    </div>
                  </td>
                  <td className="px-4 py-3 tabular-nums text-slate-700 dark:text-slate-200">
                    {s.weak_topics === null ? '—' : s.weak_topics}
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-2">
                      <div className="w-16 h-1.5 rounded-full bg-slate-200 dark:bg-slate-700">
                        <div className="h-full rounded-full bg-violet-500" style={{ width: `${s.engagement}%` }} />
                      </div>
                      <span className="tabular-nums text-slate-700 dark:text-slate-200">{s.engagement}%</span>
                    </div>
                  </td>
                  <td className="px-4 py-3 whitespace-nowrap text-slate-700 dark:text-slate-200">{daysAgo(s.last_active)}</td>
                  <td className="px-4 py-3 tabular-nums text-slate-700 dark:text-slate-200">{s.tests}</td>
                  <td className="px-4 pr-5 sm:pr-6 py-3" title={s.risk?.top_factors?.length ? `Top factors: ${s.risk.top_factors.map((f) => f.label).join(', ')}` : undefined}>
                    <RiskBadge risk={s.risk} />
                  </td>
                </tr>
              );
            })}
            {!visible.length && (
              <tr><td colSpan={COLUMNS.length} className="py-10 text-center text-slate-500">No students match.</td></tr>
            )}
          </tbody>
        </table>
      </StackTable>

      <div className="flex items-center justify-between mt-4 text-sm text-slate-500 dark:text-slate-400">
        <p>Engagement is the share of the last {data.engagement_window_days} days with a test or a study session. Risk is the early-warning model's probability (#4); hover a badge for its top factors. Students registered less than 7 days ago read "Too new to tell".</p>
        {pages > 1 && (
          <div className="flex items-center gap-2 shrink-0 ml-4">
            <button type="button" disabled={shown === 0} onClick={() => setPage(shown - 1)} aria-label="Previous page"
              className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-600 disabled:opacity-40"><ChevronLeft className="w-4 h-4" /></button>
            <span className="tabular-nums">{shown + 1} / {pages}</span>
            <button type="button" disabled={shown >= pages - 1} onClick={() => setPage(shown + 1)} aria-label="Next page"
              className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-600 disabled:opacity-40"><ChevronRight className="w-4 h-4" /></button>
          </div>
        )}
      </div>
    </Panel>
  );
}
