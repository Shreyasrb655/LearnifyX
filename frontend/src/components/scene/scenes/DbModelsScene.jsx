import { motion } from 'framer-motion';
import { GitFork, Grid3x3, TriangleAlert } from 'lucide-react';
import { SceneError, ToolButton } from './sceneUi';
import { COURSES, ENROLS, caseOf } from './DbModelsScene.logic';

// Intro ch3 "Data models": the same enrolments as a hierarchical tree (courses copied under each
// student) and as relational tables (each fact once, links as rows of keys). config.case 'library'
// (Phase 4): members and their books, as a tree only.

function Tree({ state, dispatch }) {
  const { tree: TREE, item } = caseOf(state);
  const school = state.case === 'school';
  return (
    <div className="scene-card p-4">
      <p className="text-xs font-semibold uppercase tracking-wide text-scene-ink-soft mb-3">Hierarchical: every record hangs under one parent</p>
      <div className="flex flex-wrap gap-6 justify-center">
        {TREE.map((s) => (
          <div key={s.student} className="flex flex-col items-center">
            <span className="px-3.5 py-1.5 rounded-xl bg-scene-active-fill border border-scene-active/40 text-sm font-bold text-scene-ink">{s.student}</span>
            <span className="w-px h-4 bg-scene-line" />
            <div className="flex gap-2">
              {s.courses.map((c) => {
                const nodeId = `tree-${s.student}-${c}`;
                const on = state.dupTapped.includes(nodeId);
                return (
                  <button key={c} type="button" data-scene-id={nodeId} onClick={() => dispatch({ type: 'tapNode', node: nodeId })}
                    className={`px-3 py-1.5 rounded-xl border-2 text-sm font-semibold transition-colors ${on ? 'border-scene-frontier bg-scene-frontier-fill text-scene-ink' : 'border-scene-line text-scene-ink hover:border-scene-accent/60'}`}>
                    {c}{c === item && on && <span className="ml-1 text-scene-frontier-ink">copy!</span>}
                  </button>
                );
              })}
            </div>
          </div>
        ))}
      </div>
      {school && <div className="mt-4 flex justify-center">
        <ToolButton id="try-mn" tone="warn" onClick={() => dispatch({ type: 'tryMN' })}>
          <TriangleAlert className="h-4 w-4" /> Give DBMS a second parent
        </ToolButton>
      </div>}
      {state.mnTried && (
        <div className="mt-3">
          <SceneError id="mn-error">Can't: a hierarchical record has exactly one parent. DBMS must be copied under every student who takes it.</SceneError>
        </div>
      )}
    </div>
  );
}

function Tables({ state, dispatch }) {
  const students = [['S1', 'Riya'], ['S2', 'Arjun'], ['S3', 'Diya']];
  const tbl = (name, head, rows, tappable, rowButton) => (
    <div role="button" tabIndex={0} data-scene-id={`table-${name}`} onClick={() => dispatch({ type: 'tapTable', name })}
      onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); dispatch({ type: 'tapTable', name }); } }}
      className={`text-left rounded-2xl border-2 bg-scene-panel overflow-hidden transition-colors cursor-pointer ${state.relTapped === name ? 'border-scene-accent' : 'border-scene-line hover:border-scene-accent/50'}`}>
      <span className="block px-4 py-2 border-b border-scene-line font-mono font-semibold text-scene-ink">{name}</span>
      <table className="w-full text-sm"><thead><tr className="border-b border-scene-line">{head.map((h) => <th key={h} className="px-3 py-1 text-left font-mono text-xs text-scene-ink-soft">{h}</th>)}</tr></thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r[0]} className="border-b border-scene-line/60 last:border-0">
              {rowButton ? (
                <td colSpan={head.length} className="p-0">
                  <span role="button" tabIndex={0} data-scene-id={`enrol-${r[0]}`}
                    onClick={(e) => { e.stopPropagation(); dispatch({ type: 'tapPair', id: r[0] }); }}
                    onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); e.stopPropagation(); dispatch({ type: 'tapPair', id: r[0] }); } }}
                    className={`grid grid-cols-2 px-3 py-1.5 font-mono cursor-pointer transition-colors ${state.pairsTapped.includes(r[0]) ? 'bg-scene-frontier-fill text-scene-ink' : 'text-scene-ink hover:bg-scene-canvas/60'}`}>
                    <span>{r[1]}</span><span>{r[2]}</span>
                  </span>
                </td>
              ) : r.slice(1).map((c, i) => <td key={i} className="px-3 py-1.5 font-mono text-scene-ink">{c}</td>)}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
  return (
    <div className="space-y-3">
      <p className="text-xs font-semibold uppercase tracking-wide text-scene-ink-soft">Relational: three tables, each fact once</p>
      <div className="grid gap-3 md:grid-cols-3 items-start">
        {tbl('students', ['usn', 'name'], students.map(([u, n]) => [u, u, n]))}
        {tbl('enrols', ['usn', 'course_id'], ENROLS.map((e) => [e.id, e.usn, e.course_id]), true, true)}
        {tbl('courses', ['id', 'name'], COURSES.map((c) => [c.id, c.id, c.name]))}
      </div>
    </div>
  );
}

function DbModelsScene({ state, dispatch }) {
  return (
    <div className="space-y-4">
      {state.case === 'school' && <div className="scene-card edge-controls px-3 py-2.5 flex flex-wrap items-center gap-2">
        <ToolButton id="model-tree" active={state.model === 'tree'} onClick={() => dispatch({ type: 'setModel', model: 'tree' })}>
          <GitFork className="h-4 w-4" /> Hierarchical tree
        </ToolButton>
        <ToolButton id="model-tables" active={state.model === 'tables'} onClick={() => dispatch({ type: 'setModel', model: 'tables' })}>
          <Grid3x3 className="h-4 w-4" /> Relational tables
        </ToolButton>
      </div>}
      <motion.div key={state.model} initial={{ opacity: 0, x: 16 }} animate={{ opacity: 1, x: 0 }} transition={{ duration: 0.2 }}>
        {state.model === 'tree' ? <Tree state={state} dispatch={dispatch} /> : <Tables state={state} dispatch={dispatch} />}
      </motion.div>
    </div>
  );
}

export default DbModelsScene;
