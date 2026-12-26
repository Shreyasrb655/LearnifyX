import { useRef } from 'react';
import { Brain, Eye, Minus } from 'lucide-react';
import { ToolButton, ValueSlider } from './sceneUi';
import { DATASETS, T_MAX, T_MIN, memorizeSays } from './MlBoundaryScene.logic';
import { sc, tint } from './sceneColors';

// Introduction to Machine Learning: a spam filter over two features. Drag the boundary (or use the
// arrow keys on its handle); everything right of the line is called spam. The confusion matrix and
// the three metrics update live. config: { data, t, allowTilt, allowModel, model, showTest }

const X0 = 50;
const X1 = 610;
const Y0 = 330;
const Y1 = 20;
const sx = (x) => X0 + (x / 10) * (X1 - X0);
const sy = (y) => Y0 - (y / 10) * (Y0 - Y1);
const pct = (v) => (v == null ? 'n/a' : `${Math.round(v * 100)}%`);

function MlBoundaryScene({ state, derived, dispatch, config }) {
  const svg = useRef(null);
  const ds = DATASETS[state.data];
  const k = Math.tan((state.tilt * Math.PI) / 180);
  const xAt = (y) => state.t + k * (y - 5);
  const setT = (v) => dispatch({ type: 'setT', value: v, live: true });

  const onHandleDown = (e) => {
    if (e.button !== 0) return;
    e.preventDefault();
    const move = (ev) => {
      const r = svg.current.getBoundingClientRect();
      const vx = ((ev.clientX - r.left) / r.width) * 660;
      const t = Math.round((((vx - X0) / (X1 - X0)) * 10) * 2) / 2;
      if (t !== state.t) setT(Math.min(T_MAX, Math.max(T_MIN, t)));
    };
    const up = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
  };
  const onHandleKey = (e) => {
    const d = { ArrowRight: 0.5, ArrowLeft: -0.5 }[e.key];
    if (d === undefined) return;
    e.preventDefault();
    setT(state.t + d);
  };

  const memo = state.model === 'memorize';
  const cells = [];
  if (memo) {
    for (let i = 0; i < 25; i += 1) for (let j = 0; j < 25; j += 1) {
      const x = (i + 0.5) * 0.4;
      const y = (j + 0.5) * 0.4;
      if (memorizeSays(ds.train, [x, y])) cells.push([i, j]);
    }
  }
  const spamSide = `${sx(xAt(0))},${sy(0)} ${sx(10.5)},${sy(0)} ${sx(10.5)},${sy(10)} ${sx(xAt(10))},${sy(10)}`;

  return (
    <div className="space-y-3">
      {config.allowModel && (
        <div className="scene-card edge-controls px-3 py-2.5 flex flex-wrap items-center gap-2">
          <ToolButton id="model-line" active={!memo} onClick={() => dispatch({ type: 'setModel', model: 'line' })}><Minus className="h-4 w-4 -rotate-45" /> Simple line</ToolButton>
          <ToolButton id="model-memorize" active={memo} onClick={() => dispatch({ type: 'setModel', model: 'memorize' })}><Brain className="h-4 w-4" /> Memorize every point</ToolButton>
          <ToolButton id="btn-test" active={state.showTest} onClick={() => dispatch({ type: 'showTest' })}><Eye className="h-4 w-4" /> {state.showTest ? 'Hide new emails' : 'Show new emails'}</ToolButton>
        </div>
      )}

      <div className="grid gap-3 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
        <div className="scene-card p-2 text-scene-ink" data-scene-id="plot">
          <svg ref={svg} viewBox="0 0 660 360" className="w-full select-none touch-none" role="img" aria-label="Emails plotted by suspicious words and links">
            <defs><clipPath id="mlPlot"><rect x={X0} y={Y1} width={X1 - X0} height={Y0 - Y1} /></clipPath></defs>
            <rect x={X0} y={Y1} width={X1 - X0} height={Y0 - Y1} fill="none" stroke="currentColor" strokeOpacity="0.2" />
            <g clipPath="url(#mlPlot)">
              {memo
                ? cells.map(([i, j]) => <rect key={`${i}-${j}`} x={sx(i * 0.4)} y={sy((j + 1) * 0.4)} width={(X1 - X0) / 25 + 0.5} height={(Y0 - Y1) / 25 + 0.5} fill={tint('data-pos', 16)} />)
                : <polygon points={spamSide} fill={tint('data-pos', 12)} />}
              {!memo && <line x1={sx(xAt(-1))} y1={sy(-1)} x2={sx(xAt(11))} y2={sy(11)} stroke={sc('frontier')} strokeWidth="3" />}
            </g>
            <text x={X1 - 4} y={Y1 + 16} textAnchor="end" fontSize="12" fontWeight="700" fill={sc('data-pos-ink')}>called spam</text>
            <text x={X0 + 6} y={Y1 + 16} fontSize="12" fontWeight="700" fill={sc('data-neg-ink')}>called normal</text>
            <text x={(X0 + X1) / 2} y="352" textAnchor="middle" fontSize="12" className="fill-current" opacity="0.7">suspicious words →</text>
            <text x="16" y={(Y0 + Y1) / 2} textAnchor="middle" fontSize="12" className="fill-current" opacity="0.7" transform={`rotate(-90 16 ${(Y0 + Y1) / 2})`}>links →</text>

            {ds.train.map((p, i) => {
              const tapped = state.tapped.includes(i);
              return (
                <g key={i} data-scene-id={`pt-${i}`} onClick={() => dispatch({ type: 'tapPoint', i })} className="cursor-pointer">
                  {tapped && <circle cx={sx(p[0])} cy={sy(p[1])} r="14" fill={tint('special', 35)} stroke={sc('special')} strokeWidth="2.5" />}
                  <circle cx={sx(p[0])} cy={sy(p[1])} r="8" fill={p[2] ? sc('data-pos') : sc('data-neg')} stroke={tint('scrim', 35)} />
                </g>
              );
            })}
            {state.showTest && ds.test?.map((p, i) => (
              <rect key={`t${i}`} data-scene-id={`test-${i}`} x={sx(p[0]) - 7} y={sy(p[1]) - 7} width="14" height="14" transform={`rotate(45 ${sx(p[0])} ${sy(p[1])})`}
                fill="none" stroke={p[2] ? sc('data-pos') : sc('data-neg')} strokeWidth="3" />
            ))}
            {!memo && (
              <g data-scene-id="boundary-handle" role="slider" tabIndex={0} aria-label="Decision boundary" aria-valuemin={T_MIN} aria-valuemax={T_MAX} aria-valuenow={state.t}
                onPointerDown={onHandleDown} onKeyDown={onHandleKey} className="cursor-ew-resize focus:outline-none">
                <circle cx={sx(state.t)} cy={sy(5)} r="15" fill={sc('frontier')} stroke={tint('scrim', 40)} strokeWidth="2" />
                <text x={sx(state.t)} y={sy(5) + 5} textAnchor="middle" fontSize="14" fontWeight="800" fill={sc('on-bright')} className="pointer-events-none">↔</text>
              </g>
            )}
            {[0, 5, 10].map((v) => <g key={v} data-scene-id={`t-mark-${v}`}><line x1={sx(v)} y1={Y0} x2={sx(v)} y2={Y0 + 5} stroke="currentColor" strokeOpacity="0.4" /></g>)}
          </svg>
          <div className="flex flex-wrap gap-3 px-2 pb-1 text-xs text-scene-ink-soft">
            <span className="inline-flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-full bg-scene-data-pos" /> spam</span>
            <span className="inline-flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-full bg-scene-data-neg" /> normal email</span>
            <span className="inline-flex items-center gap-1.5"><span className="h-3 w-3 rounded-full border-2 border-scene-special" /> tapped as an error</span>
            {state.showTest && <span className="inline-flex items-center gap-1.5"><span className="h-2.5 w-2.5 rotate-45 border-2 border-scene-ink-soft" /> new email (never trained on)</span>}
          </div>
        </div>

        <div className="space-y-3">
          <div className="scene-card edge-result p-3" data-scene-id="confusion">
            <p className="text-xs font-semibold uppercase tracking-wide text-scene-ink-soft mb-2">Confusion matrix{config.allowModel ? ' (training)' : ''}</p>
            <div className="grid grid-cols-[auto_1fr_1fr] gap-1 text-center text-sm">
              <span />
              <span className="text-[11px] text-scene-ink-soft">called spam</span>
              <span className="text-[11px] text-scene-ink-soft">called normal</span>
              <span className="text-[11px] text-scene-ink-soft text-right pr-1 self-center">spam</span>
              <span data-scene-id="cm-tp" className="rounded-lg bg-[var(--scene-deep-mint)] py-2 font-mono text-white"><b className="text-lg">{derived.tp}</b><br /><span className="text-[11px] font-bold text-white">TP</span></span>
              <span data-scene-id="cm-fn" className="rounded-lg bg-[var(--scene-deep-coral)] py-2 font-mono text-white"><b className="text-lg">{derived.fn}</b><br /><span className="text-[11px] font-bold text-white">FN</span></span>
              <span className="text-[11px] text-scene-ink-soft text-right pr-1 self-center">normal</span>
              <span data-scene-id="cm-fp" className="rounded-lg bg-[var(--scene-deep-coral)] py-2 font-mono text-white"><b className="text-lg">{derived.fp}</b><br /><span className="text-[11px] font-bold text-white">FP</span></span>
              <span data-scene-id="cm-tn" className="rounded-lg bg-[var(--scene-deep-mint)] py-2 font-mono text-white"><b className="text-lg">{derived.tn}</b><br /><span className="text-[11px] font-bold text-white">TN</span></span>
            </div>
          </div>
          <div className="scene-card edge-formula p-3 font-mono text-sm text-scene-ink space-y-1" data-scene-id="metrics">
            <p className="flex items-end gap-2 font-sans"><b className="topic-num" data-testid="accuracy">{pct(derived.accuracy)}</b><span className="pb-1 text-xs font-bold uppercase tracking-wide text-scene-ink-soft">accuracy · (TP+TN)/all</span></p>
            <p>precision = <b>{pct(derived.precision)}</b> <span className="text-scene-ink-soft text-xs">TP/(TP+FP)</span></p>
            <p>recall    = <b>{pct(derived.recall)}</b> <span className="text-scene-ink-soft text-xs">TP/(TP+FN)</span></p>
            {state.showTest && <p className="pt-1 border-t border-scene-line" data-scene-id="test-accuracy">new emails = <b className="text-lg">{pct(derived.testAccuracy)}</b></p>}
          </div>
        </div>
      </div>

      {config.allowTilt && (
        <div className="scene-card edge-controls px-6 pt-3 pb-1 max-w-md">
          <ValueSlider min={-45} max={45} step={5} value={state.tilt} thumbId="tilt-thumb" tickPrefix="tilt-tick-" ticks={[-45, -30, -15, 0, 15, 30, 45]}
            format={(v) => `${v}°`} label="Tilt the boundary (uses links too)" onChange={(v) => dispatch({ type: 'setTilt', value: v, live: true })} />
        </div>
      )}
    </div>
  );
}

export default MlBoundaryScene;
