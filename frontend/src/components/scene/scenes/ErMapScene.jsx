import { motion } from 'framer-motion';
import { Calculator, Plus, TriangleAlert } from 'lucide-react';
import { ToolButton } from './sceneUi';
import { ENTITIES, LIBRARY } from './ErMapScene.logic';

// Relational model ch3 "ER to tables": the diagram on the left, the growing schema on the right.
// Dept —1:N has— Student —M:N enrols— Course. config.case 'library' (Phase 4): two M:N relationships.

const COLS = {
  Dept: ['dept_id', 'dept_name'],
  Student: ['usn', 'name'],
  Course: ['course_id', 'title'],
};

// Phase 4: Member —M:N borrows— Book —M:N writes— Author, mapped to five tables.
function LibraryMap({ state, derived, dispatch }) {
  return (
    <div className="grid gap-4 lg:grid-cols-2 items-start">
      <div className="scene-card edge-controls p-4 space-y-3">
        <p className="text-xs font-semibold uppercase tracking-wide text-scene-ink-soft">The ER diagram</p>
        <div className="font-mono text-sm text-scene-ink leading-7">
          <p>Member <span className="text-scene-ink-soft">—M ─ borrows ─ N—</span> Book</p>
          <p>Author <span className="text-scene-ink-soft">—M ─ writes ─ N—</span> Book</p>
        </div>
        <div className="space-y-2">
          <p className="text-xs font-semibold uppercase tracking-wide text-scene-ink-soft">Map it</p>
          <div className="flex flex-wrap gap-2">
            {LIBRARY.entities.map((e) => (
              <ToolButton key={e} id={`make-${e}`} active={state.tables.includes(e)} onClick={() => dispatch({ type: 'makeTable', entity: e })}>
                <Plus className="h-4 w-4" /> {e} table
              </ToolButton>
            ))}
          </div>
          <div className="flex flex-wrap gap-2">
            {LIBRARY.rels.map((r) => (
              <ToolButton key={r.id} id={`make-junction-${r.id}`} active={state.junctions.includes(r.id)} onClick={() => dispatch({ type: 'makeJunction', rel: r.id })}>
                <Plus className="h-4 w-4" /> {r.id}({r.keys.join(', ')})
              </ToolButton>
            ))}
          </div>
          <ToolButton id="count-tables" active={state.counted} onClick={() => dispatch({ type: 'countTables' })}>
            <Calculator className="h-4 w-4" /> Count the tables
          </ToolButton>
          {state.counted && (
            <motion.p initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="text-sm font-semibold text-scene-accent-ink" data-scene-id="count-note">
              5 tables: three entities, plus one for each M:N relationship.
            </motion.p>
          )}
        </div>
      </div>
      <div className="scene-card p-4">
        <p className="text-xs font-semibold uppercase tracking-wide text-scene-ink-soft mb-3">The relational schema ({derived.tableCount} table{derived.tableCount === 1 ? '' : 's'})</p>
        <div className="space-y-2 min-h-40">
          {state.tables.map((e) => (
            <motion.div key={e} initial={{ opacity: 0, x: 12 }} animate={{ opacity: 1, x: 0 }} data-scene-id={`schema-${e}`}
              className="rounded-xl border border-scene-line bg-scene-panel px-4 py-2 font-mono text-sm text-scene-ink">
              {e}({LIBRARY.cols[e].join(', ')})
            </motion.div>
          ))}
          {LIBRARY.rels.filter((r) => state.junctions.includes(r.id)).map((r) => (
            <motion.div key={r.id} initial={{ opacity: 0, x: 12 }} animate={{ opacity: 1, x: 0 }} data-scene-id={`schema-${r.id}`}
              className="rounded-xl border border-scene-accent/50 bg-scene-accent/10 px-4 py-2 font-mono text-sm text-scene-ink">
              {r.id}(<span className="text-scene-special-ink">{r.keys[0]} → {r.a}</span>, <span className="text-scene-special-ink">{r.keys[1]} → {r.b}</span>)
            </motion.div>
          ))}
          {state.tables.length === 0 && state.junctions.length === 0 && <p className="text-sm text-scene-ink-soft">Nothing mapped yet.</p>}
        </div>
      </div>
    </div>
  );
}

function ErMapScene({ state, derived, dispatch }) {
  if (state.case === 'library') return <LibraryMap state={state} derived={derived} dispatch={dispatch} />;
  return (
    <div className="grid gap-4 lg:grid-cols-2 items-start">
      {/* the ER side */}
      <div className="scene-card edge-controls p-4 space-y-3">
        <p className="text-xs font-semibold uppercase tracking-wide text-scene-ink-soft">The ER diagram</p>
        <div className="font-mono text-sm text-scene-ink leading-7">
          <p>Dept <span className="text-scene-ink-soft">—1 ─── has ─── N—</span> Student</p>
          <p>Student <span className="text-scene-ink-soft">—M ─ enrols ─ N—</span> Course</p>
        </div>
        <div className="space-y-2">
          <p className="text-xs font-semibold uppercase tracking-wide text-scene-ink-soft">Map it</p>
          <div className="flex flex-wrap gap-2">
            {ENTITIES.map((e) => (
              <ToolButton key={e} id={`make-${e}`} active={state.tables.includes(e)} onClick={() => dispatch({ type: 'makeTable', entity: e })}>
                <Plus className="h-4 w-4" /> {e} table
              </ToolButton>
            ))}
          </div>
          <div className="flex flex-wrap gap-2">
            <ToolButton id="fk-on-Dept" onClick={() => dispatch({ type: 'placeFk', table: 'Dept' })}>
              1:N — put usn list on Dept
            </ToolButton>
            <ToolButton id="fk-on-Student" active={derived.fkPlaced} onClick={() => dispatch({ type: 'placeFk', table: 'Student' })}>
              1:N — put dept_id on Student
            </ToolButton>
          </div>
          <div className="flex flex-wrap gap-2">
            <ToolButton id="mn-fk-student" tone="warn" onClick={() => dispatch({ type: 'tryMnFk', table: 'Student' })}>
              <TriangleAlert className="h-4 w-4" /> course_id on Student
            </ToolButton>
            <ToolButton id="mn-fk-course" tone="warn" onClick={() => dispatch({ type: 'tryMnFk', table: 'Course' })}>
              <TriangleAlert className="h-4 w-4" /> usn on Course
            </ToolButton>
            <ToolButton id="make-junction" active={state.junction} onClick={() => dispatch({ type: 'makeJunction' })}>
              <Plus className="h-4 w-4" /> enrols(usn, course_id)
            </ToolButton>
          </div>
          <ToolButton id="count-tables" active={state.counted} onClick={() => dispatch({ type: 'countTables' })}>
            <Calculator className="h-4 w-4" /> Count the tables
          </ToolButton>
          {state.counted && (
            <motion.p initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="text-sm font-semibold text-scene-accent-ink" data-scene-id="count-note">
              4 tables: three entities, plus one for the M:N relationship.
            </motion.p>
          )}
        </div>
      </div>

      {/* the schema side */}
      <div className="scene-card p-4">
        <p className="text-xs font-semibold uppercase tracking-wide text-scene-ink-soft mb-3">The relational schema ({derived.tableCount} table{derived.tableCount === 1 ? '' : 's'})</p>
        <div className="space-y-2 min-h-40">
          {state.tables.map((e) => (
            <motion.div key={e} initial={{ opacity: 0, x: 12 }} animate={{ opacity: 1, x: 0 }} data-scene-id={`schema-${e}`}
              className="rounded-xl border border-scene-line bg-scene-panel px-4 py-2 font-mono text-sm text-scene-ink">
              {e}({COLS[e].join(', ')}
              {e === 'Student' && derived.fkPlaced ? <span className="text-scene-special-ink">, dept_id → Dept</span> : null})
            </motion.div>
          ))}
          {state.junction && (
            <motion.div initial={{ opacity: 0, x: 12 }} animate={{ opacity: 1, x: 0 }} data-scene-id="schema-enrols"
              className="rounded-xl border border-scene-accent/50 bg-scene-accent/10 px-4 py-2 font-mono text-sm text-scene-ink">
              enrols(<span className="text-scene-special-ink">usn → Student</span>, <span className="text-scene-special-ink">course_id → Course</span>)
            </motion.div>
          )}
          {state.tables.length === 0 && <p className="text-sm text-scene-ink-soft">Nothing mapped yet.</p>}
        </div>
      </div>
    </div>
  );
}

export default ErMapScene;
