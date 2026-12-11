import { Plus, X } from 'lucide-react';
import { ResetRow, btn, panel } from './taskUi.jsx';

const fdText = ([l, r]) => `${l.join(', ')} → ${r.join(', ')}`;

/** Build new tables from the columns of the given table. Tap "+ column" or drag a column onto a table. */
export default function NormaliseTask({ spec, value, onChange, disabled }) {
  const tables = value?.tables ?? [];
  const emit = (next) => onChange(next.some((t) => t.length) ? { task: 'normalise', tables: next } : (next.length ? { task: 'normalise', tables: next } : undefined));
  const addTable = () => onChange({ task: 'normalise', tables: [...tables, []] });
  const add = (i, col) => { if (disabled || tables[i].includes(col)) return; emit(tables.map((t, j) => (j === i ? [...t, col] : t))); };
  const remove = (i, col) => { if (!disabled) emit(tables.map((t, j) => (j === i ? t.filter((c) => c !== col) : t))); };
  const dropTable = (i) => { if (!disabled) emit(tables.filter((_, j) => j !== i)); };
  const onDrop = (i) => (e) => { e.preventDefault(); const col = e.dataTransfer.getData('text/plain'); if (spec.attrs.includes(col)) add(i, col); };
  return (
    <div className="space-y-4" data-task="normalise">
      <div className={panel} data-testid="norm-original">
        <p className="text-xs font-extrabold uppercase tracking-wide text-text-muted">Table {spec.name}</p>
        <div className="mt-1 flex flex-wrap gap-1.5">
          {spec.attrs.map((a) => (
            <span key={a} draggable={!disabled} onDragStart={(e) => e.dataTransfer.setData('text/plain', a)}
              className="cursor-grab rounded-lg border border-card-border bg-card-bg px-2.5 py-1.5 font-mono text-sm font-bold">{a}</span>
          ))}
        </div>
        <p className="mt-3 text-xs font-extrabold uppercase tracking-wide text-text-muted">Dependencies</p>
        <ul className="mt-1 space-y-0.5 font-mono text-sm" data-testid="norm-fds">{spec.fds.map((f) => <li key={fdText(f)}>{fdText(f)}</li>)}</ul>
        <p className="mt-3 text-sm font-bold">Goal: every table in {spec.target}, and nothing lost when the tables are joined back.</p>
      </div>
      <div className="space-y-3">
        {tables.map((t, i) => (
          <div key={i} className={`${panel} border-2 border-dashed`} onDragOver={(e) => e.preventDefault()} onDrop={onDrop(i)} data-testid="norm-table">
            <div className="flex items-center justify-between gap-2">
              <p className="text-sm font-extrabold">New table {i + 1}</p>
              <button type="button" onClick={() => dropTable(i)} disabled={disabled} className={btn} aria-label={`Remove table ${i + 1}`}><X className="h-4 w-4" aria-hidden="true" /> Remove</button>
            </div>
            <div className="mt-2 flex min-h-11 flex-wrap gap-1.5" data-testid="norm-cols">
              {t.length === 0 && <span className="text-sm text-text-muted">Empty: add columns below.</span>}
              {t.map((c) => (
                <button key={c} type="button" onClick={() => remove(i, c)} disabled={disabled} aria-label={`Remove column ${c} from table ${i + 1}`}
                  className="inline-flex min-h-11 items-center gap-1 rounded-lg border-2 border-sage-accent bg-sage-accent/15 px-3 font-mono text-sm font-bold">{c} <X className="h-3.5 w-3.5" aria-hidden="true" /></button>
              ))}
            </div>
            <div className="mt-2 flex flex-wrap gap-1.5">
              {spec.attrs.filter((a) => !t.includes(a)).map((a) => (
                <button key={a} type="button" onClick={() => add(i, a)} disabled={disabled} data-add={a} aria-label={`Add column ${a} to table ${i + 1}`}
                  className={`${btn} font-mono`}><Plus className="h-3.5 w-3.5" aria-hidden="true" /> {a}</button>
              ))}
            </div>
          </div>
        ))}
        <button type="button" onClick={addTable} disabled={disabled || tables.length >= 6} className={btn} data-testid="norm-new-table"><Plus className="h-4 w-4" aria-hidden="true" /> New table</button>
      </div>
      <ResetRow onReset={() => onChange(undefined)} disabled={disabled} hasAny={tables.length > 0} canUndo={false} />
    </div>
  );
}
