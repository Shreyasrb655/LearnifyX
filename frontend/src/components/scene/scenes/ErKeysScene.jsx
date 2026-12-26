import { KeyRound, Eraser } from 'lucide-react';
import { ToolButton } from './sceneUi';
import { caseOf } from './ErKeysScene.logic';

// Relational model ch1 "Keys": toggle columns into a key set and watch the table judge it.
// Rows that share the set's values light up red (not unique); a unique-but-fat set is a superkey;
// a unique one-column set that can't shrink is a candidate key. config.case 'timetable' (Phase 4): other data.

function ErKeysScene({ state, derived, dispatch }) {
  const { table, columns: KEY_COLUMNS, rows: KEY_ROWS } = caseOf(state);
  const verdict = !state.keySet.length
    ? { text: 'Tap column chips to propose a key.', cls: 'text-scene-ink-soft' }
    : !derived.unique
      ? { text: `{${state.keySet.join(', ')}} is NOT a key: highlighted rows collide.`, cls: 'text-scene-wrong-ink' }
      : derived.minimal
        ? { text: `{${state.keySet.join(', ')}} is a candidate key: unique and minimal${state.keySet.length > 1 ? ', no column can go' : ''}.`, cls: 'text-scene-accent-ink' }
        : { text: `{${state.keySet.join(', ')}} is a superkey: unique, but not minimal.`, cls: 'text-scene-frontier-ink' };
  return (
    <div className="space-y-4">
      <div className="scene-card p-3">
        <p className="text-xs font-semibold uppercase tracking-wide text-scene-ink-soft mb-2">Proposed key set</p>
        <div className="flex flex-wrap items-center gap-2">
          {KEY_COLUMNS.map((c) => (
            <ToolButton key={c} id={`key-col-${c}`} active={state.keySet.includes(c)} onClick={() => dispatch({ type: 'toggleCol', col: c })}>
              <KeyRound className={`h-4 w-4 ${state.keySet.includes(c) ? '' : 'opacity-40'}`} /> {c}
            </ToolButton>
          ))}
          <ToolButton id="key-clear" onClick={() => dispatch({ type: 'clearSet' })}>
            <Eraser className="h-4 w-4" /> Clear
          </ToolButton>
        </div>
        <p className={`mt-2 text-sm font-semibold ${verdict.cls}`} data-scene-id="key-verdict" data-testid="key-verdict">{verdict.text}</p>
      </div>

      <section className="scene-card overflow-hidden">
        <header className="px-4 py-2 border-b border-scene-line font-mono font-semibold text-scene-ink">{table}</header>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-scene-line">
                {KEY_COLUMNS.map((c) => (
                  <th key={c} data-scene-id={`key-head-${c}`}
                    className={`px-3 py-1.5 text-left font-mono text-xs transition-colors ${state.keySet.includes(c) ? 'text-scene-accent-ink' : 'text-scene-ink-soft'}`}>
                    {c}{state.keySet.includes(c) && ' 🔑'}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {KEY_ROWS.map((r) => {
                const clash = derived.clashes.includes(r.id);
                return (
                  <tr key={r.id} data-scene-id={`key-row-${r.id}`}
                    className={`border-b border-scene-line/60 last:border-0 transition-colors ${clash ? 'bg-scene-wrong-fill' : ''}`}>
                    {KEY_COLUMNS.map((c) => (
                      <td key={c} className={`px-3 py-2 font-mono ${state.keySet.includes(c) ? (clash ? 'text-scene-wrong-ink font-bold' : 'text-scene-ink font-semibold') : 'text-scene-ink'}`}>
                        {r[c]}
                      </td>
                    ))}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}

export default ErKeysScene;
