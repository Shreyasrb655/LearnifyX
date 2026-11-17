import { motion } from 'framer-motion';
import { KeyRound, Link2 } from 'lucide-react';
import { DEPARTMENTS, EMPLOYEES, EMP_COLUMNS, empById, fmt } from './sqlData';
import { tint } from './sceneColors';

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
            className={`px-2 py-1 rounded-md font-mono text-xs sm:text-sm font-semibold transition-colors ${state.col === col ? 'bg-scene-active-fill text-scene-ink ring-2 ring-scene-active/60' : 'text-scene-ink-soft hover:text-scene-ink hover:bg-scene-line/50'}`}>
            {col}
          </button>
          <button type="button" data-scene-id={`emp-key-${col}`} aria-label={`Make ${col} the primary key`} title={`Make ${col} the primary key`}
            onClick={() => dispatch({ type: 'pickKey', col })}
            className={`p-1 rounded-md transition-colors ${isKey ? 'text-scene-frontier-ink bg-scene-frontier-fill' : 'text-scene-ink-soft/60 hover:text-scene-frontier-ink'}`}>
            <KeyRound className="h-3.5 w-3.5" />
          </button>
        </div>
      </th>
    );
  };

  return (
    <div className="grid gap-5 md:grid-cols-[minmax(0,3fr)_minmax(0,2fr)] items-start">
      <section data-scene-id="table-employees" className="rounded-2xl border border-scene-line bg-scene-panel overflow-hidden">
        <header className="px-4 py-2 border-b border-scene-line flex items-center justify-between">
          <span className="font-mono font-semibold text-scene-ink">employees</span>
          <span className="text-xs text-scene-ink-soft">{EMPLOYEES.length} rows</span>
        </header>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead><tr className="border-b border-scene-line">{EMP_COLUMNS.map(headerCell)}</tr></thead>
            <tbody>
              {EMPLOYEES.map((e) => {
                const rowOn = state.row === e.id;
                return (
                  <tr key={e.id} data-scene-id={`emp-row-${e.id}`} onClick={() => dispatch({ type: 'tapRow', id: e.id })}
                    className={`cursor-pointer border-b border-scene-line/60 last:border-0 transition-colors ${rowOn ? 'bg-scene-accent/20' : 'hover:bg-scene-canvas/60'}`}>
                    {EMP_COLUMNS.map((c) => {
                      const colOn = state.col === c;
                      const val = c === 'salary' ? fmt(e[c]) : e[c];
                      if (c === 'dept_id') {
                        return (
                          <td key={c} className={`px-4 py-2 font-mono ${colOn ? 'bg-scene-active-fill' : ''}`}>
                            <button type="button" data-scene-id={`emp-fk-${e.id}`} aria-label={`Follow ${e.name}'s dept_id ${e.dept_id} to departments`}
                              onClick={(ev) => { ev.stopPropagation(); dispatch({ type: 'follow', id: e.id }); }}
                              className={`inline-flex items-center gap-1 px-1.5 rounded-md underline decoration-dotted underline-offset-4 ${state.followed === e.id ? 'bg-scene-special-fill text-scene-ink' : 'text-scene-ink hover:bg-scene-special/10'}`}>
                              {val} <Link2 className="h-3 w-3 opacity-60" />
                            </button>
                          </td>
                        );
                      }
                      return (
                        <td key={c} className={`px-4 py-2 font-mono ${colOn ? 'bg-scene-active-fill' : ''} ${state.key === c ? 'font-bold text-scene-frontier-ink' : 'text-scene-ink'}`}>{val}</td>
                      );
                    })}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      <section data-scene-id="table-departments" className="rounded-2xl border border-scene-line bg-scene-panel overflow-hidden">
        <header className="px-4 py-2 border-b border-scene-line flex items-center justify-between">
          <span className="font-mono font-semibold text-scene-ink">departments</span>
          <span className="text-xs text-scene-ink-soft">{DEPARTMENTS.length} rows</span>
        </header>
        <table className="w-full text-sm">
          <thead><tr className="border-b border-scene-line text-scene-ink-soft font-mono text-xs"><th className="px-4 py-2 text-left">id</th><th className="px-4 py-2 text-left">dept_name</th></tr></thead>
          <tbody>
            {DEPARTMENTS.map((d) => (
              <motion.tr key={d.id} data-scene-id={`dept-row-${d.id}`}
                style={{ backgroundColor: followedDept === d.id ? tint('special', 22) : 'transparent', transition: 'background-color .3s ease-out' }}
                className="border-b border-scene-line/60 last:border-0">
                <td className="px-4 py-2 font-mono text-scene-frontier-ink font-semibold">{d.id}</td>
                <td className="px-4 py-2 text-scene-ink">{d.name}</td>
              </motion.tr>
            ))}
          </tbody>
        </table>
        {followedDept && (
          <motion.p initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} className="px-4 py-2 text-xs text-scene-ink-soft border-t border-scene-line">
            <span className="font-mono text-scene-ink">employees.dept_id = {followedDept}</span> points at <span className="font-mono text-scene-ink">departments.id = {followedDept}</span>
          </motion.p>
        )}
      </section>
    </div>
  );
}

export default SqlTablesScene;
