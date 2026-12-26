import { motion } from 'framer-motion';
import { ArrowLeftRight, TriangleAlert } from 'lucide-react';
import { plural } from './sqlData';
import { QueryCard, SceneError, ToolButton } from './sceneUi';
import { OPS, NAME_POS } from './SqlSetsScene.logic';
import { sc, tint } from './sceneColors';

// Ch4 Set operations on two queries over the same table:
//   A = names of employees earning over 50,000      B = names of employees in Research (dept 30)
// Toggle UNION / INTERSECT / EXCEPT and watch the Venn regions light up; flip EXCEPT to see it
// isn't symmetric; try a UNION with departments (2 columns) to meet union-compatibility.

function Venn({ lit, op }) {
  const fillA = tint('series-1', 30);
  const fillB = tint('series-2', 28);
  const on = sc('done');
  return (
    <svg viewBox="0 0 460 250" className="w-full max-w-xl mx-auto" role="img" aria-label="Venn diagram of set A and set B">
      <defs>
        <clipPath id="clipA"><circle cx="170" cy="125" r="105" /></clipPath>
        <clipPath id="clipB"><circle cx="290" cy="125" r="105" /></clipPath>
        <mask id="maskNotB"><rect width="460" height="250" fill="white" /><circle cx="290" cy="125" r="105" fill="black" /></mask>
        <mask id="maskNotA"><rect width="460" height="250" fill="white" /><circle cx="170" cy="125" r="105" fill="black" /></mask>
      </defs>
      {/* A only */}
      <g data-scene-id="venn-a-only"><circle cx="170" cy="125" r="105" fill={lit.aOnly ? on : fillA} mask="url(#maskNotB)" style={{ transition: 'fill .35s' }} /></g>
      {/* B only */}
      <g data-scene-id="venn-b-only"><circle cx="290" cy="125" r="105" fill={lit.bOnly ? on : fillB} mask="url(#maskNotA)" style={{ transition: 'fill .35s' }} /></g>
      {/* both */}
      <g data-scene-id="venn-both"><circle cx="290" cy="125" r="105" clipPath="url(#clipA)" fill={lit.both ? on : sc('series-mix')} style={{ transition: 'fill .35s' }} /></g>
      <circle cx="170" cy="125" r="105" fill="none" stroke={sc('series-1')} strokeWidth="3" />
      <circle cx="290" cy="125" r="105" fill="none" stroke={sc('series-2')} strokeWidth="3" />
      <text x="70" y="30" className="fill-current text-scene-ink" fontSize="14" fontWeight="700">A: salary &gt; 50,000</text>
      <text x="300" y="30" className="fill-current text-scene-ink" fontSize="14" fontWeight="700">B: Research</text>
      {Object.entries(NAME_POS).map(([n, p]) => (
        <motion.text key={n} x={p.x} y={p.y} textAnchor="middle" fontSize="15" fontWeight="600" className="fill-current text-scene-ink"
          animate={{ opacity: op ? 1 : 0.85 }}>{n}</motion.text>
      ))}
    </svg>
  );
}

function SqlSetsScene({ state, dispatch, derived }) {
  const opInfo = state.op ? OPS[state.op] : null;
  const [left, right] = state.flipped ? ['B', 'A'] : ['A', 'B'];
  const q = (side) => (side === 'A' ? 'SELECT name FROM employees WHERE salary > 50000' : 'SELECT name FROM employees WHERE dept_id = 30');
  return (
    <div className="space-y-4">
      <QueryCard lines={[
        { id: 'sql-left', text: `${q(left)}   -- ${left}` },
        { id: 'sql-op', text: opInfo ? opInfo.sql : '???  (pick an operation)', active: Boolean(opInfo), dim: !opInfo },
        { id: 'sql-right', text: state.compatTried ? 'SELECT id, dept_name FROM departments' : `${q(right)}   -- ${right}`, error: state.compatTried },
      ]} />

      <div className="scene-card p-3">
        <Venn lit={derived.lit} op={state.op} />
      </div>

      <div className="scene-card edge-controls px-3 py-2.5 flex flex-wrap items-center gap-2">
        {Object.entries(OPS).map(([key, o]) => (
          <ToolButton key={key} id={`op-${key}`} active={state.op === key} onClick={() => dispatch({ type: 'setOp', op: key })}>
            <span className="text-lg leading-none">{o.sym}</span> {o.label}
          </ToolButton>
        ))}
        <ToolButton id="flip-btn" active={state.flipped} onClick={() => dispatch({ type: 'flip' })}>
          <ArrowLeftRight className="h-4 w-4" /> Swap sides
        </ToolButton>
        <ToolButton id="compat-btn" tone="warn" onClick={() => dispatch({ type: 'tryCompat' })}>
          <TriangleAlert className="h-4 w-4" /> UNION with departments
        </ToolButton>
      </div>

      {state.compatTried ? (
        <SceneError id="compat-error">ERROR: each UNION query must have the same number of columns (1 vs 2), with compatible types.</SceneError>
      ) : (
        <div data-scene-id="set-result" className="scene-card edge-result px-4 py-3">
          <p className="flex items-end gap-2 text-xs font-semibold uppercase tracking-wide text-scene-ink-soft mb-2">
            {state.op && <b className="topic-num normal-case" data-testid="rows-returned">{derived.resultCount}</b>}
            <span className="pb-1">Result {opInfo ? `(${left} ${opInfo.sym} ${right})` : ''}: {state.op ? plural(derived.resultCount, 'row') : 'pick an operation'}</span>
          </p>
          <div className="flex flex-wrap gap-2 min-h-8">
            {derived.result.map((n, i) => (
              <motion.span key={`${state.op}-${state.flipped}-${n}-${i}`} data-scene-id={derived.result.indexOf(n) !== i ? `dup-${n}` : undefined} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }}
                className={`px-3 py-1 rounded-full border text-sm font-semibold text-scene-ink ${derived.result.indexOf(n) !== i ? 'bg-scene-frontier/20 border-scene-frontier/60' : 'bg-scene-accent/15 border-scene-accent/40'}`}>
                {n}{derived.result.indexOf(n) !== i && <span className="ml-1 text-[11px] font-bold uppercase text-scene-frontier-ink">again</span>}
              </motion.span>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

export default SqlSetsScene;
