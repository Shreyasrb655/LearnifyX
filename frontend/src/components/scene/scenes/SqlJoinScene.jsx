import { useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Play, UserPlus } from 'lucide-react';
import { EMPTY_DEPT, empById, fmt } from './sqlData';
import { QueryCard, ToolButton } from './sceneUi';
import { employeesOf, departmentsOf } from './SqlJoinScene.logic';

// Ch3 Joins. Drag an employee card onto the department whose id matches its dept_id (or tap the
// employee, then the department). Matching keys pair up; a wrong department bounces back. The twist
// adds Dev (dept_id NULL) and Marketing (no employees): INNER JOIN drops both, LEFT JOIN keeps Dev.

function EmpCard({ e, placed, selected, onPointerDown, onClick }) {
  return (
    <motion.button type="button" layout layoutId={`join-emp-${e.id}`} data-scene-id={`emp-${e.id}`}
      onPointerDown={onPointerDown} onClick={onClick}
      className={`touch-none select-none text-left rounded-xl border-2 px-3 py-2 min-w-[7.5rem] transition-colors ${
        selected ? 'border-scene-accent bg-scene-accent/15' : placed ? 'border-scene-accent/40 bg-scene-accent/5' : 'border-scene-line bg-scene-panel hover:border-scene-accent/50 cursor-grab'}`}>
      <span className="block font-semibold text-scene-ink">{e.name}</span>
      <span className="block font-mono text-xs text-scene-ink-soft">dept_id = <span className={e.dept_id == null ? 'text-scene-frontier-ink' : 'text-scene-ink'}>{e.dept_id ?? 'NULL'}</span></span>
    </motion.button>
  );
}

function SqlJoinScene({ state, dispatch, derived, config }) {
  const [selected, setSelected] = useState(null);
  const [ghost, setGhost] = useState(null); // { id, x, y }
  const drag = useRef(null);
  const suppressClick = useRef(false);
  const emps = employeesOf(state);
  const depts = departmentsOf(state);
  const unplaced = emps.filter((e) => !state.placed[e.id]);

  const dropAt = (x, y, empId) => {
    const el = document.elementFromPoint(x, y)?.closest('[data-drop-dept]');
    if (el) dispatch({ type: 'drop', emp: empId, dept: Number(el.dataset.dropDept) });
  };
  const onPointerDown = (e, emp) => {
    if (e.button !== 0) return;
    drag.current = { id: emp.id, x0: e.clientX, y0: e.clientY, moved: false };
    const move = (ev) => {
      const d = drag.current;
      if (!d) return;
      if (!d.moved && Math.hypot(ev.clientX - d.x0, ev.clientY - d.y0) < 6) return;
      d.moved = true;
      setGhost({ id: d.id, x: ev.clientX, y: ev.clientY });
    };
    const up = (ev) => {
      const d = drag.current;
      drag.current = null;
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      setGhost(null);
      if (d?.moved) {
        suppressClick.current = true;
        setTimeout(() => { suppressClick.current = false; }, 0);
        dropAt(ev.clientX, ev.clientY, d.id);
        setSelected(null);
      }
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
  };
  // Tap-to-select fallback: tap an employee, then a department.
  const onEmpClick = (emp) => {
    if (suppressClick.current) return;
    setSelected((s) => (s === emp.id ? null : emp.id));
  };
  const onDeptClick = (dept) => {
    if (selected == null) return;
    dispatch({ type: 'drop', emp: selected, dept: dept.id });
    setSelected(null);
  };

  const rows = derived.resultRows;
  return (
    <div className="space-y-4">
      <QueryCard lines={[
        { id: 'sql-select', text: 'SELECT e.name, d.dept_name' },
        { id: 'sql-from', text: 'FROM employees e' },
        { id: 'sql-join', text: `${state.mode === 'left' ? 'LEFT JOIN' : state.mode === 'inner' ? 'INNER JOIN' : 'JOIN'} departments d ON e.dept_id = d.id`, active: state.ran },
      ]} />

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.6fr)]">
        <section data-scene-id="emp-pool" className="scene-card p-3">
          <p className="text-xs font-semibold uppercase tracking-wide text-scene-ink-soft mb-2">employees waiting to be matched</p>
          <div className="flex flex-wrap gap-2 min-h-[3.5rem]">
            {unplaced.map((e) => (
              <EmpCard key={e.id} e={e} selected={selected === e.id} onPointerDown={(ev) => onPointerDown(ev, e)} onClick={() => onEmpClick(e)} />
            ))}
            {unplaced.length === 0 && <p className="text-sm text-scene-ink-soft self-center">Everyone is matched.</p>}
          </div>
          {selected != null && <p className="mt-2 text-xs text-scene-accent-ink">Now tap the department for {empById(selected)?.name}.</p>}
        </section>

        <section className="grid gap-3 sm:grid-cols-2">
          {depts.map((d) => {
            const members = emps.filter((e) => state.placed[e.id] === d.id);
            const empty = state.twist && d.id === EMPTY_DEPT.id;
            return (
              <div key={d.id} data-scene-id={`dept-${d.id}`} data-drop-dept={d.id} onClick={() => onDeptClick(d)}
                className={`rounded-2xl border-2 border-dashed p-3 min-h-[6.5rem] transition-colors ${selected != null ? 'border-scene-accent/60 cursor-pointer' : 'border-scene-line'} ${empty ? 'bg-scene-frontier/5' : 'bg-scene-panel'}`}>
                <div className="flex items-baseline justify-between mb-2">
                  <span className="font-semibold text-scene-ink">{d.name}</span>
                  <span className="font-mono text-xs text-scene-frontier-ink font-semibold">id = {d.id}</span>
                </div>
                <div className="flex flex-wrap gap-2">
                  {members.map((e) => <EmpCard key={e.id} e={e} placed />)}
                  {empty && members.length === 0 && <p className="text-xs text-scene-ink-soft">No employee has dept_id 40.</p>}
                </div>
              </div>
            );
          })}
        </section>
      </div>

      <div className="scene-card edge-controls px-3 py-2.5 flex flex-wrap items-center gap-2">
        <ToolButton id="run-inner" active={state.ran && state.mode === 'inner'} onClick={() => dispatch({ type: 'run', mode: 'inner' })}>
          <Play className="h-4 w-4" /> Run INNER JOIN
        </ToolButton>
        <ToolButton id="run-left" active={state.ran && state.mode === 'left'} onClick={() => dispatch({ type: 'run', mode: 'left' })}>
          <Play className="h-4 w-4" /> Run LEFT JOIN
        </ToolButton>
        {config?.allowNoOn && (
          <ToolButton id="run-cross" tone="warn" active={state.ran && state.mode === 'cross'} onClick={() => dispatch({ type: 'run', mode: 'cross' })}>
            <Play className="h-4 w-4" /> Run JOIN without ON
          </ToolButton>
        )}
        {state.twist && <span className="inline-flex items-center gap-1 text-xs text-scene-frontier-ink"><UserPlus className="h-4 w-4" /> New: Dev (no department) and Marketing (no employees)</span>}
      </div>

      <AnimatePresence>
        {state.ran && (
          <motion.section key={`${state.mode}-${state.twist}`} data-scene-id="join-result" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}
            className="scene-card edge-result overflow-hidden">
            <header className="px-4 py-2 border-b border-scene-line flex items-center justify-between">
              <span className="font-mono font-semibold text-scene-ink">{state.mode === 'left' ? 'LEFT JOIN' : state.mode === 'cross' ? 'JOIN without ON' : 'INNER JOIN'} result</span>
              <span className="flex items-end gap-2"><b className="topic-num" data-testid="rows-returned">{rows.length}</b><span className="pb-1 text-xs font-semibold text-scene-ink-soft">rows</span></span>
            </header>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-px bg-scene-line/50">
              {rows.map((r) => (
                <motion.div key={r.key} layout initial={{ opacity: 0, scale: 0.9 }} animate={{ opacity: 1, scale: 1 }} data-scene-id={`result-${r.key}`}
                  className={`px-3 py-2 bg-scene-panel text-sm ${r.dept == null ? 'bg-scene-frontier/10' : ''} ${r.wrong ? 'bg-scene-wrong-fill' : ''}`} data-false-pair={r.wrong ? 'true' : undefined}>
                  <span className="font-semibold text-scene-ink">{r.name}</span>
                  <span className={`block font-mono text-xs ${r.dept == null ? 'text-scene-frontier-ink' : r.wrong ? 'text-scene-wrong-ink' : 'text-scene-ink-soft'}`}>{r.dept ?? 'NULL'}{r.wrong ? ' (no match)' : ''}</span>
                </motion.div>
              ))}
            </div>
          </motion.section>
        )}
      </AnimatePresence>

      {ghost && (
        <div className="fixed z-[80] pointer-events-none -translate-x-1/2 -translate-y-1/2 rounded-xl border-2 border-scene-accent bg-scene-panel px-3 py-2 shadow-xl"
          style={{ left: ghost.x, top: ghost.y }}>
          <span className="font-semibold text-scene-ink">{empById(ghost.id)?.name}</span>
          <span className="block font-mono text-xs text-scene-ink-soft">dept_id = {fmt(empById(ghost.id)?.dept_id)}</span>
        </div>
      )}
    </div>
  );
}

export default SqlJoinScene;
