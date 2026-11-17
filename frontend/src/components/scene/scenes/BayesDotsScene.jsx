import { Eye, FlaskConical, Layers, RefreshCcw, Users } from 'lucide-react';
import { ToolButton, ValueSlider } from './sceneUi';
import { sc, tint } from './sceneColors';

// Reasoning under Uncertainty: a crowd as dots. Rose = sick (once revealed), a gold ring = tested
// positive, violet = tapped. "Group positives" moves everyone into four piles so P(sick | +) can be
// read straight off the positives pile. config.sliders picks which of prev / sens / fpr can be dragged.

const SLIDERS = {
  prev: { label: 'Prevalence: P(sick)', min: 1, max: 60, step: 1, ticks: [10, 30, 50], action: 'setPrev' },
  sens: { label: 'Sensitivity: P(+ | sick)', min: 50, max: 100, step: 5, ticks: [50, 75, 100], action: 'setSens' },
  fpr: { label: 'False-positive rate: P(+ | healthy)', min: 0, max: 30, step: 1, ticks: [0, 10, 20, 30], action: 'setFpr' },
};
const fmtPct = (v) => `${v}%`;

function layout(state, groupOf) {
  const big = state.pop > 100;
  const pos = new Array(state.pop);
  if (!state.grouped) {
    const cols = big ? 50 : 20;
    const gap = big ? 12 : 30;
    const x0 = big ? 26 : 35;
    for (let i = 0; i < state.pop; i += 1) pos[i] = { x: x0 + (i % cols) * gap, y: 24 + Math.floor(i / cols) * gap };
    return { pos, r: big ? 4.5 : 10, h: big ? 270 : 170 };
  }
  const gap = big ? 10 : 28;
  const order = (kinds) => groupOf.map((k, i) => [k, i]).filter(([k]) => kinds.includes(k)).sort((a, b) => kinds.indexOf(a[0]) - kinds.indexOf(b[0])).map(([, i]) => i);
  const posCols = big ? 16 : 7;
  const negCols = big ? 34 : 13;
  order(['tp', 'fp']).forEach((p, n) => { pos[p] = { x: 30 + (n % posCols) * gap, y: 46 + Math.floor(n / posCols) * gap }; });
  order(['fn', 'tn']).forEach((p, n) => { pos[p] = { x: 270 + (n % negCols) * gap, y: 46 + Math.floor(n / negCols) * gap }; });
  const rows = Math.max(...pos.map((p) => p.y));
  return { pos, r: big ? 4 : 9.5, h: rows + 30 };
}

function BayesDotsScene({ state, derived, dispatch, config }) {
  const { pos, r, h } = layout(state, derived.groupOf);
  const clickable = state.pop <= 100;
  const sliders = config.sliders ?? [];
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <ToolButton id="btn-reveal" active={state.revealSick} onClick={() => dispatch({ type: 'showDisease' })}><Eye className="h-4 w-4" /> Show who is sick</ToolButton>
        <ToolButton id="btn-test" active={state.tested} onClick={() => dispatch({ type: 'applyTest' })}><FlaskConical className="h-4 w-4" /> Apply the test</ToolButton>
        <ToolButton id="btn-group" active={state.grouped} onClick={() => dispatch({ type: 'group' })}><Layers className="h-4 w-4" /> {state.grouped ? 'Back to the crowd' : 'Group positives'}</ToolButton>
        {config.allowPop && (
          <ToolButton id="btn-pop" active={state.pop === 1000} onClick={() => dispatch({ type: 'setPop', pop: state.pop === 1000 ? 100 : 1000, prev: state.pop === 1000 ? 1 : 0.1 })}>
            <Users className="h-4 w-4" /> {state.pop === 1000 ? '100 people, 1% sick' : '1,000 people, 0.1% sick'}
          </ToolButton>
        )}
        {config.allowRetest && (
          <ToolButton id="btn-retest" active={state.retested} onClick={() => dispatch({ type: 'retest' })}><RefreshCcw className="h-4 w-4" /> Retest the positives</ToolButton>
        )}
      </div>

      <div className="rounded-2xl border border-scene-line bg-scene-panel p-2 sm:p-3 text-scene-ink" data-scene-id="crowd">
        <svg viewBox={`0 0 640 ${h}`} className="w-full" role="img" aria-label={`${state.pop} people`}>
          {state.grouped && (
            <g className="pointer-events-none">
              <rect x="12" y="8" width="230" height={h - 12} rx="12" fill={tint('frontier', 6)} stroke={tint('frontier', 50)} />
              <text x="22" y="28" fontSize="13" fontWeight="700" fill={sc('frontier-ink')}>Tested positive · {derived.positives}</text>
              <rect x="252" y="8" width="380" height={h - 12} rx="12" fill="none" stroke={tint('neutral', 35)} />
              <text x="262" y="28" fontSize="13" fontWeight="700" className="fill-current" opacity="0.7">Tested negative · {state.pop - derived.positives}</text>
            </g>
          )}
          {pos.map((p, i) => {
            const k = derived.groupOf[i];
            const sick = k === 'tp' || k === 'fn';
            const positive = state.tested && (k === 'tp' || k === 'fp');
            const tapped = state.tapped.includes(i);
            const fill = tapped ? sc('special') : state.revealSick ? (sick ? sc('data-pos') : tint('data-neg', 55)) : tint('neutral', 55);
            return (
              <circle key={i} data-scene-id={`dot-${i}`} cx={p.x} cy={p.y} r={r} fill={fill}
                stroke={positive ? sc('frontier') : 'none'} strokeWidth={positive ? (state.pop > 100 ? 2 : 3.5) : 0}
                onClick={clickable ? () => dispatch({ type: 'tapDot', i }) : undefined}
                style={{ transition: 'cx 0.35s cubic-bezier(0.22, 1, 0.36, 1), cy 0.35s cubic-bezier(0.22, 1, 0.36, 1), fill 0.3s ease-out' }} className={clickable ? 'cursor-pointer' : ''} />
            );
          })}
        </svg>
        <div className="flex flex-wrap gap-3 px-2 text-xs text-scene-ink-soft">
          <span className="inline-flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-full bg-scene-data-pos" /> sick{state.revealSick ? '' : ' (hidden)'}</span>
          <span className="inline-flex items-center gap-1.5"><span className={`h-2.5 w-2.5 rounded-full ${state.revealSick ? 'bg-scene-data-neg/60' : 'bg-scene-neutral/60'}`} /> healthy</span>
          <span className="inline-flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-full border-2 border-scene-frontier" /> tested positive</span>
        </div>
      </div>

      <div className="grid gap-3 md:grid-cols-[1.1fr_1fr]">
        <div className="rounded-2xl border border-scene-line bg-scene-panel px-4 py-3 space-y-1 font-mono text-sm text-scene-ink" data-scene-id="numbers">
          <p>P(sick) = <b>{state.prev}%</b> <span className="text-scene-ink-soft">· {derived.sickCount} of {state.pop.toLocaleString('en-US')}</span></p>
          <p>P(+ | sick) = <b>{state.sens}%</b> <span className="text-scene-ink-soft">· P(+ | healthy) = {state.fpr}%</span></p>
          {state.tested && <p className="text-scene-ink-soft">positives: <span className="text-scene-wrong-ink">{derived.tp} sick</span> + {derived.fp} healthy</p>}
        </div>
        <div className="rounded-2xl border border-scene-frontier/50 bg-scene-frontier/5 px-4 py-3" data-scene-id="posterior">
          <p className="text-xs font-semibold uppercase tracking-wide text-scene-frontier-ink">P(sick | tested +)</p>
          {state.tested ? (
            <>
              <p className="mt-1 font-mono text-scene-ink">
                {derived.tp} / ({derived.tp} + {derived.fp}) ≈ <b className="text-2xl" data-testid="posterior">{derived.posteriorPct}%</b>
              </p>
              <div className="mt-2 h-3 rounded-full bg-scene-line overflow-hidden flex">
                <div className="bg-scene-data-pos transition-all duration-300 ease-out" style={{ width: `${derived.posteriorPct}%` }} />
              </div>
              {state.retested && <p className="mt-2 font-mono text-sm text-scene-ink" data-scene-id="retest-result">After a 2nd positive: <b className="text-lg">{derived.posterior2Pct}%</b></p>}
            </>
          ) : <p className="mt-1 text-sm text-scene-ink-soft">Apply the test to find out.</p>}
        </div>
      </div>

      {sliders.length > 0 && (
        <div className="rounded-2xl border border-scene-line bg-scene-panel px-6 pt-3 pb-1 grid gap-x-10 gap-y-3 md:grid-cols-3" data-scene-id="sliders">
          {sliders.map((k) => {
            const sl = SLIDERS[k];
            return (
              <ValueSlider key={k} min={sl.min} max={sl.max} step={sl.step} value={state[k]} thumbId={`${k}-thumb`} tickPrefix={`${k}-tick-`}
                ticks={sl.ticks} format={fmtPct} label={sl.label} onChange={(v) => dispatch({ type: sl.action, value: v, live: true })} />
            );
          })}
        </div>
      )}
    </div>
  );
}

export default BayesDotsScene;
