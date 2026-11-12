import { useState } from 'react';
import { ControlRow, Slider, TableView, Toggle } from './primitives';
import { useNarration, WidgetFrame } from './WidgetFrame';
import { runSql, SALARY_MAX, SALARY_MIN, SQL_DEFAULTS } from './logic';

const fmt = (n) => Number(n).toLocaleString('en-IN');
const STEP = 1000;

const CHECK = {
  prompt: 'Slide WHERE to 50,000 with GROUP BY on. Which department vanishes completely?',
  options: [{ text: 'Sales', correct: true }, { text: 'Engineering' }, { text: 'Research' }],
  hint: 'WHERE runs before grouping. Look at which rows survive first, then see which groups have anyone left.',
  praise: 'Yes! Nobody in that department earns over 50,000, so no row reaches GROUP BY.',
};

export default function SqlExplorer({ topicId, hideCheck = false }) {
  const [params, setParams] = useState(SQL_DEFAULTS);
  const set = (patch) => setParams((p) => ({ ...p, ...patch }));
  const { threshold, join, groupBy, having } = params;
  const { rows, count, groups, sql } = runSql(params);
  const keptGroups = groups?.filter((g) => g.passes) ?? [];

  const summary = groupBy
    ? `${keptGroups.length} of ${groups.length} groups pass HAVING: ${keptGroups.map((g) => g.label).join(', ') || 'none'}.`
    : `${count} of ${rows.length} rows pass WHERE.`;
  const line = groupBy
    ? `WHERE kept ${count} rows, then HAVING kept ${keptGroups.length} of ${groups.length} groups. HAVING judges groups, WHERE judges rows.`
    : `WHERE kept ${count} of ${rows.length} rows. The grey ones failed salary > ${fmt(threshold)}.${join ? ' JOIN added dept_name.' : ''}`;
  useNarration(`${count}:${join}:${groupBy}:${keptGroups.length}`, line);

  const columns = [
    { key: 'id', label: 'id', numeric: true },
    { key: 'name', label: 'name' },
    join ? { key: 'dept_name', label: 'dept_name' } : { key: 'dept_id', label: 'dept_id', numeric: true },
    { key: 'salary', label: 'salary', numeric: true, render: (r) => fmt(r.salary) },
  ];

  return (
    <WidgetFrame title="SQL Explorer" topicId={topicId} hideCheck={hideCheck} onReset={() => setParams(SQL_DEFAULTS)} check={CHECK}
      intro="Change the query and watch the result. At the start it answers: which departments have an average salary over 50,000?"
      describe={() => `the query is ${sql} and the result is: ${summary}`}>
      <ControlRow>
        <Slider label="WHERE salary >" value={threshold} min={SALARY_MIN} max={SALARY_MAX} step={STEP} format={fmt} onChange={(v) => set({ threshold: v })} />
        <Slider label="HAVING AVG(salary) >" value={having} min={SALARY_MIN} max={SALARY_MAX} step={STEP} format={fmt} disabled={!groupBy} onChange={(v) => set({ having: v })} />
        <Toggle label="JOIN departments" checked={join} onChange={(v) => set({ join: v })} />
        <Toggle label="GROUP BY department" checked={groupBy} onChange={(v) => set({ groupBy: v })} />
      </ControlRow>

      <pre data-testid="sql-text" className="rounded-xl bg-app-bg border border-card-border p-3 mb-4 text-xs sm:text-sm text-text-main overflow-x-auto font-mono">{sql}</pre>

      <div className={`grid gap-4 ${groupBy ? 'md:grid-cols-2' : ''}`}>
        <TableView caption={`employees: ${count} of ${rows.length} rows pass`} columns={columns} rows={rows} rowKey={(r) => r.id}
          rowTone={(r) => (r.passes ? undefined : 'dim')} />
        {groupBy && (
          <TableView caption="groups after GROUP BY" rows={groups} rowKey={(g) => g.dept_id}
            columns={[
              { key: 'label', label: join ? 'dept_name' : 'dept_id' },
              { key: 'size', label: 'rows', numeric: true },
              { key: 'avg', label: 'AVG(salary)', numeric: true, render: (g) => fmt(g.avg) },
            ]}
            rowTone={(g) => (g.passes ? 'good' : 'dim')} />
        )}
      </div>
      <p data-testid="sql-result" className="mt-3 text-sm font-medium text-text-main" role="status">{summary}</p>
    </WidgetFrame>
  );
}
