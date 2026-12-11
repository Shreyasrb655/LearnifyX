import { useEffect, useRef, useState } from 'react';
import { Play } from 'lucide-react';
import { checkQuery, MAX_QUERY_LENGTH, MAX_RESULT_ROWS } from './logic/sqlTask.js';
import { ResetRow, btn, panel } from './taskUi.jsx';

let sqlPromise = null;
/** sql.js (same version as the server) is loaded once, only when a SQL task is opened. */
function loadSql() {
  sqlPromise ??= Promise.all([import('sql.js'), import('sql.js/dist/sql-wasm.wasm?url')])
    .then(([mod, wasm]) => (mod.default ?? mod)({ locateFile: () => wasm.default }));
  return sqlPromise;
}

/** Write a query and press Run against the sample database in the browser. Nothing here says if it is right. */
export default function SqlTask({ spec, value, onChange, disabled }) {
  const sql = value?.sql ?? '';
  const [out, setOut] = useState(null); // { columns, rows } | { error }
  const [busy, setBusy] = useState(false);
  const dbRef = useRef(null);
  useEffect(() => () => { dbRef.current?.close(); dbRef.current = null; }, []);
  const run = async () => {
    const problem = checkQuery(sql);
    if (problem) { setOut({ error: problem }); return; }
    setBusy(true);
    try {
      const SQL = await loadSql();
      if (!dbRef.current) { dbRef.current = new SQL.Database(); dbRef.current.run(spec.schema); }
      const res = dbRef.current.exec(sql.trim().replace(/;+\s*$/, ''));
      const first = res[0];
      const rows = first ? first.values : [];
      setOut(rows.length > MAX_RESULT_ROWS ? { error: `The query returns more than ${MAX_RESULT_ROWS} rows.` } : { columns: first ? first.columns : [], rows });
    } catch (e) { setOut({ error: String(e.message ?? e).slice(0, 200) }); } finally { setBusy(false); }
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
