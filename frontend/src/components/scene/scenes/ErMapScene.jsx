import { motion } from 'framer-motion';
import { Calculator, Plus, TriangleAlert } from 'lucide-react';
import { ToolButton } from './sceneUi';
import { ENTITIES } from './ErMapScene.logic';

// Relational model ch3 "ER to tables": the diagram on the left, the growing schema on the right.
// Dept —1:N has— Student —M:N enrols— Course.

const COLS = {
  Dept: ['dept_id', 'dept_name'],
  Student: ['usn', 'name'],
  Course: ['course_id', 'title'],
};

function ErMapScene({ state, derived, dispatch }) {
  return (
    <div className="grid gap-4 lg:grid-cols-2 items-start">
      {/* the ER side */}
      <div className="rounded-2xl border border-card-border bg-card-bg p-4 space-y-3">
        <p className="text-xs font-semibold uppercase tracking-wide text-text-muted">The ER diagram</p>
        <div className="font-mono text-sm text-text-main leading-7">
          <p>Dept <span className="text-text-muted">—1 ─── has ─── N—</span> Student</p>
          <p>Student <span className="text-text-muted">—M ─ enrols ─ N—</span> Course</p>
        </div>
        <div className="space-y-2">
          <p className="text-xs font-semibold uppercase tracking-wide text-text-muted">Map it</p>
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
            <motion.p initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="text-sm font-semibold text-accent-ink" data-scene-id="count-note">
              4 tables: three entities, plus one for the M:N relationship.
            </motion.p>
          )}
        </div>
      </div>

      {/* the schema side */}
      <div className="rounded-2xl border border-card-border bg-app-bg/50 p-4">
        <p className="text-xs font-semibold uppercase tracking-wide text-text-muted mb-3">The relational schema ({derived.tableCount} table{derived.tableCount === 1 ? '' : 's'})</p>
        <div className="space-y-2 min-h-40">
          {state.tables.map((e) => (
            <motion.div key={e} initial={{ opacity: 0, x: 12 }} animate={{ opacity: 1, x: 0 }} data-scene-id={`schema-${e}`}
              className="rounded-xl border border-card-border bg-card-bg px-4 py-2 font-mono text-sm text-text-main">
              {e}({COLS[e].join(', ')}
              {e === 'Student' && derived.fkPlaced ? <span className="text-violet-400">, dept_id → Dept</span> : null})
            </motion.div>
          ))}
          {state.junction && (
            <motion.div initial={{ opacity: 0, x: 12 }} animate={{ opacity: 1, x: 0 }} data-scene-id="schema-enrols"
              className="rounded-xl border border-sage-accent/50 bg-sage-accent/10 px-4 py-2 font-mono text-sm text-text-main">
              enrols(<span className="text-violet-400">usn → Student</span>, <span className="text-violet-400">course_id → Course</span>)
            </motion.div>
          )}
          {state.tables.length === 0 && <p className="text-sm text-text-muted/70">Nothing mapped yet.</p>}
        </div>
      </div>
    </div>
  );
}

export default ErMapScene;
