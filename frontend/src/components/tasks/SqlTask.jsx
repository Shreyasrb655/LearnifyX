import { useState } from 'react';
import { Play } from 'lucide-react';
import { checkQuery, MAX_QUERY_LENGTH, MAX_RESULT_ROWS } from './logic/sqlTask.js';
import { ResetRow, btn, panel } from './taskUi.jsx';

// final-pass B5: queries run in a Web Worker with a timeout (sqlBrowserWorker.js), so a query that never
// ends cannot freeze the test page. The worker is replaced after a timeout.
export const BROWSER_SQL_TIMEOUT_MS = 3000;
const LOAD_TIMEOUT_MS = 60000; // first run downloads the SQL engine (slow networks)
let worker = null;
function runInWorker(schema, sql) {
  return new Promise((resolve) => {
    worker ??= new Worker(new URL('./sqlBrowserWorker.js', import.meta.url), { type: 'module' });
    const w = worker;
    const drop = () => { w.terminate(); if (worker === w) worker = null; };
    let timer = setTimeout(() => { drop(); resolve({ error: 'Could not load the SQL engine. Check your connection and press Run again.' }); }, LOAD_TIMEOUT_MS);
    w.onmessage = (e) => {
      clearTimeout(timer);
      if (e.data?.started) { timer = setTimeout(() => { drop(); resolve({ error: 'The query took too long.' }); }, BROWSER_SQL_TIMEOUT_MS); return; }
      resolve(e.data);
    };
    w.onerror = (e) => { e.preventDefault?.(); clearTimeout(timer); drop(); resolve({ error: 'The query could not be run.' }); };
    w.postMessage({ schema, sql, maxRows: MAX_RESULT_ROWS });
  });
}

/** Write a query and press Run against the sample database in the browser. Nothing here says if it is right. */
export default function SqlTask({ spec, value, onChange, disabled }) {
  const sql = value?.sql ?? '';
  const [out, setOut] = useState(null); // { columns, rows } | { error }
  const [busy, setBusy] = useState(false);
  const run = async () => {
    const problem = checkQuery(sql);
    if (problem) { setOut({ error: problem }); return; }
    setBusy(true);
    try {
      setOut(await runInWorker(spec.schema, sql.trim().replace(/;+\s*$/, '')));
    } finally { setBusy(false); }
  };
  return (
    <div className="space-y-4" data-task="sql_query">
      <div className={panel} data-testid="sql-schema">
        <p className="text-xs font-extrabold uppercase tracking-wide text-text-muted">Tables</p>
        <ul className="mt-1 space-y-0.5 font-mono text-sm">{spec.tables.map((t) => <li key={t.name}><strong>{t.name}</strong>({t.columns.join(', ')})</li>)}</ul>
        {spec.ordered && <p className="mt-2 text-sm font-semibold">The order of the rows matters for this query.</p>}
      </div>
      <label className="block">
        <span className="text-xs font-extrabold uppercase tracking-wide text-text-muted">Your query</span>
        <textarea value={sql} onChange={(e) => onChange(e.target.value.trim() === '' ? undefined : { task: 'sql_query', sql: e.target.value.slice(0, MAX_QUERY_LENGTH) })}
          disabled={disabled} rows={5} spellCheck={false} autoCapitalize="off" autoCorrect="off" data-testid="sql-input" maxLength={MAX_QUERY_LENGTH}
          placeholder="SELECT ..." className="mt-1 w-full rounded-xl border-2 border-card-border bg-app-bg p-3 font-mono text-base text-text-main focus:border-sage-accent focus:outline-none" />
      </label>
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" onClick={run} disabled={disabled || busy || !sql.trim()} className={`${btn} !border-sage-accent !bg-sage-accent/15`} data-testid="sql-run"><Play className="h-4 w-4" aria-hidden="true" /> Run</button>
        <ResetRow onReset={() => { setOut(null); onChange(undefined); }} disabled={disabled} hasAny={Boolean(sql) || Boolean(out)} canUndo={false} />
      </div>
      <div className={`${panel} overflow-x-auto`} aria-live="polite" data-testid="sql-output">
        {!out && <p className="text-sm text-text-muted">Press Run to see the rows your query returns.</p>}
        {out?.error && <p className="text-sm font-semibold text-amber-700">{out.error}</p>}
        {out && !out.error && (out.rows.length === 0 ? <p className="text-sm text-text-muted">The query returned no rows.</p> : (
          <table className="min-w-full text-left font-mono text-sm">
            <thead><tr>{out.columns.map((c) => <th key={c} className="border-b border-card-border px-2 py-1">{c}</th>)}</tr></thead>
            <tbody>{out.rows.map((r, i) => <tr key={i}>{r.map((v, j) => <td key={j} className="px-2 py-1">{v === null ? 'NULL' : String(v)}</td>)}</tr>)}</tbody>
          </table>
        ))}
      </div>
    </div>
  );
}
