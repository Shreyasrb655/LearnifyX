import { Check, Hand, Palette, Ruler, Shapes, X } from 'lucide-react';
import { ToolButton } from './sceneUi';
import { parse, show } from './LogicWorldScene.logic';
import { sc, tint } from './sceneColors';

// Knowledge Representation and Logic: a little world of objects and statements that light up TRUE or
// false as you change it. Tap an object to change what the current tool names (colour, shape, size),
// or with Pick just to point at it. Under a quantified statement each object shows ✓ or ✗ for the
// statement's body, so witnesses and counterexamples are visible. config: { objects, statements,
// tools, builder }

const FILL = { red: sc('obj-red'), blue: sc('obj-blue'), green: sc('obj-green') };
const TOOLS = { color: ['Colour', Palette], shape: ['Shape', Shapes], size: ['Size', Ruler], pick: ['Pick', Hand] };

function Obj({ o, picked, onTap }) {
  const r = o.size === 'big' ? 30 : 19;
  const cx = 40;
  const cy = 42;
  const common = { fill: FILL[o.color], stroke: picked ? sc('frontier') : tint('scrim', 35), strokeWidth: picked ? 4 : 2 };
  return (
    <button type="button" data-scene-id={`obj-${o.id}`} onClick={onTap} aria-label={`${o.id}: ${o.size} ${o.color} ${o.shape}`}
      className="flex flex-col items-center rounded-2xl border border-scene-line bg-scene-canvas/60 px-1 pt-1 pb-1.5 hover:border-scene-accent/60 transition-colors">
      <svg viewBox="0 0 80 80" className="h-16 w-16 sm:h-20 sm:w-20">
        {o.shape === 'circle' && <circle cx={cx} cy={cy} r={r} {...common} />}
        {o.shape === 'square' && <rect x={cx - r} y={cy - r} width={r * 2} height={r * 2} rx="4" {...common} />}
        {o.shape === 'triangle' && <polygon points={`${cx},${cy - r} ${cx + r},${cy + r * 0.85} ${cx - r},${cy + r * 0.85}`} {...common} />}
      </svg>
      <span className="font-mono text-sm font-bold text-scene-ink">{o.id}</span>
    </button>
  );
}

function Light({ value, id }) {
  return (
    <span data-scene-id={id} className={`shrink-0 inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-black tracking-wide ${value ? 'bg-scene-done-fill text-scene-done-ink ring-1 ring-scene-done/60' : 'bg-scene-wrong-fill text-scene-wrong-ink ring-1 ring-scene-wrong/40'}`}>
      {value ? <Check className="h-3.5 w-3.5" /> : <X className="h-3.5 w-3.5" />} {value ? 'TRUE' : 'FALSE'}
    </span>
  );
}

function PerObject({ per, objects }) {
  if (!per) return null;
  return (
    <div className="mt-1.5 flex flex-wrap gap-1">
      {objects.map((o) => (
        <span key={o.id} className={`inline-flex items-center gap-0.5 rounded-md px-1.5 py-0.5 font-mono text-[11px] ${per[o.id] ? 'bg-scene-done/10 text-scene-done-ink' : 'bg-scene-wrong/10 text-scene-wrong-ink'}`}>
          {o.id}{per[o.id] ? '✓' : '✗'}
        </span>
      ))}
    </div>
  );
}

// Phase 4: all four rows of P → Q side by side. Switch P and Q, guess each row first, then see it.
function TruthTable({ t, dispatch }) {
  const tf = (b) => (b ? 'T' : 'F');
  return (
    <div className="scene-card edge-formula px-3 py-3" data-scene-id="truth-table">
      <div className="flex flex-wrap items-center gap-2 mb-2">
        <span className="text-xs font-semibold uppercase tracking-wide text-scene-frontier-ink mr-1">Switch</span>
        <ToolButton id="switch-p" onClick={() => dispatch({ type: 'switchSide', side: 'p' })} className="!px-3 !py-1 font-mono">P: {t.p}</ToolButton>
        <ToolButton id="switch-q" onClick={() => dispatch({ type: 'switchSide', side: 'q' })} className="!px-3 !py-1 font-mono">Q: {t.q}</ToolButton>
      </div>
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
        {t.rows.map((r) => {
          const here = r.row === t.current;
          return (
            <div key={r.row} data-scene-id={`row-${r.row}`}
              className={`rounded-xl border px-2 py-2 text-center ${here ? 'border-scene-frontier ring-2 ring-scene-frontier/40' : 'border-scene-line'} ${r.value === false ? 'bg-scene-wrong-fill' : r.value ? 'bg-scene-done-fill' : 'bg-scene-canvas/60'}`}>
              <p className="font-mono text-sm font-bold text-scene-ink">P {tf(r.p)} · Q {tf(r.q)}</p>
              {r.value === null ? (
                r.guess === null ? (
                  <div className="mt-1.5 flex justify-center gap-1">
                    <ToolButton id={`guess-${r.row}-t`} onClick={() => dispatch({ type: 'guessRow', row: r.row, value: true })} className="!px-2 !py-0.5 text-xs">T?</ToolButton>
                    <ToolButton id={`guess-${r.row}-f`} onClick={() => dispatch({ type: 'guessRow', row: r.row, value: false })} className="!px-2 !py-0.5 text-xs">F?</ToolButton>
                  </div>
                ) : <p className="mt-1.5 text-xs text-scene-ink-soft">You said {tf(r.guess)}. Switch to this row.</p>
              ) : (
                <>
                  <p className={`mt-1.5 font-mono text-base font-black ${r.value ? 'text-scene-done-ink' : 'text-scene-wrong-ink'}`}>P → Q {tf(r.value)}</p>
                  <p className="text-xs font-semibold text-scene-ink-soft">{r.right ? '✓ as you guessed' : `✗ you said ${tf(r.guess)}`}</p>
                </>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

function LogicWorldScene({ state, derived, dispatch, config }) {
  const tools = config.tools ?? ['color', 'shape', 'size'];
  return (
    <div className="space-y-3">
      <div className="scene-card edge-controls px-3 py-2.5 flex flex-wrap items-center gap-2">
        <span className="text-xs font-semibold uppercase tracking-wide text-scene-ink-soft mr-1">Tap an object to change its</span>
        {tools.map((t) => {
          const [label, Icon] = TOOLS[t];
          return <ToolButton key={t} id={`tool-${t}`} active={state.tool === t} onClick={() => dispatch({ type: 'setTool', tool: t })}><Icon className="h-4 w-4" /> {label}</ToolButton>;
        })}
      </div>

      <div className="scene-card p-3" data-scene-id="world">
        <p className="text-xs font-semibold uppercase tracking-wide text-scene-ink-soft mb-2">The world</p>
        <div className="flex flex-wrap gap-2 justify-center">
          {state.objects.map((o) => <Obj key={o.id} o={o} picked={state.picked === o.id} onTap={() => dispatch({ type: 'tapObject', id: o.id })} />)}
        </div>
      </div>

      {state.statements.length > 0 && (
        <div className="grid gap-2 sm:grid-cols-2" data-scene-id="statements">
          {state.statements.map(({ id, src }) => (
            <div key={id} data-scene-id={`stmt-${id}`} className="scene-card px-4 py-3">
              <div className="flex items-center justify-between gap-3">
                <span className="font-mono text-base sm:text-lg text-scene-ink"><span className="text-scene-ink-soft text-xs mr-1.5">{id}</span>{show(parse(src))}</span>
                {derived.table && derived.table.stmt === id && derived.table.hideCurrent
                  ? <span data-scene-id={`light-${id}`} className="shrink-0 rounded-full px-2.5 py-1 text-xs font-black tracking-wide bg-scene-canvas text-scene-ink-soft ring-1 ring-scene-line">? guess first</span>
                  : <Light value={derived.truth[id]} id={`light-${id}`} />}
              </div>
              <PerObject per={derived.per[id]} objects={state.objects} />
            </div>
          ))}
        </div>
      )}

      {derived.table && <TruthTable t={derived.table} dispatch={dispatch} />}

      {state.builder && derived.built && (
        <div className="scene-card edge-formula px-4 py-3" data-scene-id="builder">
          <p className="text-xs font-semibold uppercase tracking-wide text-scene-frontier-ink mb-2">Build the statement</p>
          <div className="flex flex-wrap items-center gap-2 font-mono text-lg text-scene-ink">
            <ToolButton id="quant-forall" active={state.quant === 'forall'} onClick={() => dispatch({ type: 'setQuant', quant: 'forall' })} className="!px-3 !py-1 font-mono">∀x</ToolButton>
            <ToolButton id="quant-exists" active={state.quant === 'exists'} onClick={() => dispatch({ type: 'setQuant', quant: 'exists' })} className="!px-3 !py-1 font-mono">∃x</ToolButton>
            <span>( Square(x)</span>
            <ToolButton id="conn-imp" active={state.conn === 'imp'} onClick={() => dispatch({ type: 'setConn', conn: 'imp' })} className="!px-3 !py-1 font-mono">→</ToolButton>
            <ToolButton id="conn-and" active={state.conn === 'and'} onClick={() => dispatch({ type: 'setConn', conn: 'and' })} className="!px-3 !py-1 font-mono">∧</ToolButton>
            <span>Red(x) )</span>
            <span className="ml-auto"><Light value={derived.built.truth} id="light-built" /></span>
          </div>
          <PerObject per={derived.built.per} objects={state.objects} />
          <p className="mt-1.5 text-xs text-scene-ink-soft">✓ / ✗: does Square(x) {state.conn === 'imp' ? '→' : '∧'} Red(x) hold for that object? {state.quant === 'forall' ? '∀ needs every ✓.' : '∃ needs one ✓.'}</p>
        </div>
      )}
    </div>
  );
}

export default LogicWorldScene;
