import { motion } from 'framer-motion';
import { KeyRound, Link2 } from 'lucide-react';
import { DEPARTMENTS, EMPLOYEES, EMP_COLUMNS, empById, fmt } from './sqlData';

// Ch1 Tables & relations: two real tables. Tap a row (a tuple), tap a column header (an attribute),
// mark a primary key with the key buttons, and follow a dept_id across to departments (a foreign key).

function SqlTablesScene({ state, dispatch }) {
  const followedDept = state.followed ? empById(state.followed)?.dept_id : null;
  const headerCell = (col) => {
    const isKey = state.key === col;
    return (
      <th key={col} className="px-2 py-1.5 text-left">
        <div className="flex items-center gap-1">
          <button type="button" data-scene-id={`emp-col-${col}`} onClick={() => dispatch({ type: 'tapCol', col })}
            className={`px-2 py-1 rounded-md font-mono text-xs sm:text-sm font-semibold transition-colors ${state.col === col ? 'bg-sky-400/25 text-text-main ring-2 ring-sky-400/60' : 'text-text-muted hover:text-text-main hover:bg-card-border/50'}`}>
            {col}
          </button>
          <button type="button" data-scene-id={`emp-key-${col}`} aria-label={`Make ${col} the primary key`} title={`Make ${col} the primary key`}
            onClick={() => dispatch({ type: 'pickKey', col })}
            className={`p-1 rounded-md transition-colors ${isKey ? 'text-amber-400 bg-amber-400/15' : 'text-text-muted/60 hover:text-amber-400'}`}>
            <KeyRound className="h-3.5 w-3.5" />
          </button>
        </div>
      </th>
    );
  };

  return (
    <div className="grid gap-5 md:grid-cols-[minmax(0,3fr)_minmax(0,2fr)] items-start">
      <section data-scene-id="table-employees" className="rounded-2xl border border-card-border bg-card-bg overflow-hidden">
        <header className="px-4 py-2 border-b border-card-border flex items-center justify-between">
          <span className="font-mono font-semibold text-text-main">employees</span>
          <span className="text-xs text-text-muted">{EMPLOYEES.length} rows</span>
        </header>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead><tr className="border-b border-card-border">{EMP_COLUMNS.map(headerCell)}</tr></thead>
            <tbody>
              {EMPLOYEES.map((e) => {
                const rowOn = state.row === e.id;
                return (
                  <tr key={e.id} data-scene-id={`emp-row-${e.id}`} onClick={() => dispatch({ type: 'tapRow', id: e.id })}
                    className={`cursor-pointer border-b border-card-border/60 last:border-0 transition-colors ${rowOn ? 'bg-sage-accent/20' : 'hover:bg-app-bg/60'}`}>
                    {EMP_COLUMNS.map((c) => {
                      const colOn = state.col === c;
                      const val = c === 'salary' ? fmt(e[c]) : e[c];
                      if (c === 'dept_id') {
                        return (
                          <td key={c} className={`px-4 py-2 font-mono ${colOn ? 'bg-sky-400/15' : ''}`}>
                            <button type="button" data-scene-id={`emp-fk-${e.id}`} aria-label={`Follow ${e.name}'s dept_id ${e.dept_id} to departments`}
                              onClick={(ev) => { ev.stopPropagation(); dispatch({ type: 'follow', id: e.id }); }}
                              className={`inline-flex items-center gap-1 px-1.5 rounded-md underline decoration-dotted underline-offset-4 ${state.followed === e.id ? 'bg-violet-400/25 text-text-main' : 'text-text-main hover:bg-violet-400/10'}`}>
                              {val} <Link2 className="h-3 w-3 opacity-60" />
                            </button>
                          </td>
                        );
                      }
                      return (
                        <td key={c} className={`px-4 py-2 font-mono ${colOn ? 'bg-sky-400/15' : ''} ${state.key === c ? 'font-bold text-amber-400' : 'text-text-main'}`}>{val}</td>
                      );
                    })}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      <section data-scene-id="table-departments" className="rounded-2xl border border-card-border bg-card-bg overflow-hidden">
        <header className="px-4 py-2 border-b border-card-border flex items-center justify-between">
          <span className="font-mono font-semibold text-text-main">departments</span>
          <span className="text-xs text-text-muted">{DEPARTMENTS.length} rows</span>
        </header>
        <table className="w-full text-sm">
          <thead><tr className="border-b border-card-border text-text-muted font-mono text-xs"><th className="px-4 py-2 text-left">id</th><th className="px-4 py-2 text-left">dept_name</th></tr></thead>
          <tbody>
            {DEPARTMENTS.map((d) => (
              <motion.tr key={d.id} data-scene-id={`dept-row-${d.id}`}
                animate={{ backgroundColor: followedDept === d.id ? 'rgba(167,139,250,0.22)' : 'rgba(0,0,0,0)' }}
                className="border-b border-card-border/60 last:border-0">
                <td className="px-4 py-2 font-mono text-amber-400 font-semibold">{d.id}</td>
                <td className="px-4 py-2 text-text-main">{d.name}</td>
              </motion.tr>
            ))}
          </tbody>
        </table>
        {followedDept && (
          <motion.p initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} className="px-4 py-2 text-xs text-text-muted border-t border-card-border">
            <span className="font-mono text-text-main">employees.dept_id = {followedDept}</span> points at <span className="font-mono text-text-main">departments.id = {followedDept}</span>
          </motion.p>
        )}
      </section>
    </div>
  );
}

export default SqlTablesScene;
