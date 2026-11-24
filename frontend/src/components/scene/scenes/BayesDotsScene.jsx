import { CheckCircle2, Divide, Eye, FlaskConical, Layers, RefreshCcw, Users } from 'lucide-react';
import { ToolButton, ValueSlider } from './sceneUi';
import { sc, tint } from './sceneColors';

// Reasoning under Uncertainty: a crowd as dots. Coral = sick, sky = healthy (once revealed), an amber ring = tested
// positive, violet = tapped. "Group positives" moves everyone into four piles so P(sick | +) can be
// read straight off the positives pile. config.sliders picks which of prev / sens / fpr can be dragged.

const SLIDERS = {
  prev: { label: 'Prevalence: P(sick)', min: 1, max: 60, step: 1, ticks: [10, 30, 50], action: 'setPrev' },
  sens: { label: 'Sensitivity: P(+ | sick)', min: 50, max: 100, step: 5, ticks: [50, 75, 100], action: 'setSens' },
  fpr: { label: 'False-positive rate: P(+ | healthy)', min: 0, max: 30, step: 1, ticks: [0, 10, 20, 30], action: 'setFpr' },
};
const fmtPct = (v) => `${v}%`;
// Phase 11: a story can rename the crowd (config.words), e.g. emails / scam / flagged for a spam
// filter. The defaults are the original wording, so discovery chapters render exactly as before.
const WORDS = { people: 'people', sick: 'sick', healthy: 'healthy', test: 'test', positive: 'tested +', positives: 'positives' };
const PILES = [
  { pile: 'positives', label: (w) => `everyone ${w.positive}` },
  { pile: 'sick', label: (w) => `everyone ${w.sick}` },
  { pile: 'everyone', label: (w) => `all the ${w.people}` },
];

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
  const w = { ...WORDS, ...(config.words ?? {}) };
  const custom = Boolean(config.words);
  // config.answer: the posterior card becomes the student's answer bar until they get it right.
  const asking = config.answer && !state.answered;
  return (
    <div className="space-y-3">
      <div className="scene-card edge-controls px-3 py-3 flex flex-wrap items-center gap-2" data-scene-id="toolbar" data-scene-tools="">
        <ToolButton id="btn-reveal" color="coral" active={state.revealSick} onClick={() => dispatch({ type: 'showDisease' })}><Eye className="h-4 w-4" /> Show who is {w.sick}</ToolButton>
        <ToolButton id="btn-test" color="amber" active={state.tested} onClick={() => dispatch({ type: 'applyTest' })}><FlaskConical className="h-4 w-4" /> Apply the {w.test}</ToolButton>
        <ToolButton id="btn-group" color="violet" active={state.grouped} onClick={() => dispatch({ type: 'group' })}><Layers className="h-4 w-4" /> {state.grouped ? 'Back to the crowd' : `Group ${w.positives}`}</ToolButton>
        {config.allowPop && (
          <ToolButton id="btn-pop" color="sky" active={state.pop === 1000} onClick={() => dispatch({ type: 'setPop', pop: state.pop === 1000 ? 100 : 1000, prev: state.pop === 1000 ? 1 : 0.1 })}>
            <Users className="h-4 w-4" /> {state.pop === 1000 ? '100 people, 1% sick' : '1,000 people, 0.1% sick'}
          </ToolButton>
        )}
        {config.allowRetest && (
          <ToolButton id="btn-retest" color="sky" active={state.retested} onClick={() => dispatch({ type: 'retest' })}><RefreshCcw className="h-4 w-4" /> Retest the {w.positives}</ToolButton>
        )}
      </div>

      <div className="scene-card p-2 sm:p-3 text-scene-ink" data-scene-id="crowd">
        <svg viewBox={`0 0 640 ${h}`} className="w-full" role="img" aria-label={`${state.pop} ${w.people}`}>
          {state.grouped && (
            <g className="pointer-events-none">
              <rect x="12" y="8" width="230" height={h - 12} rx="14" fill={tint('frontier', 12)} stroke={sc('frontier')} strokeWidth="2.5" />
              <text x="24" y="29" fontSize="14" fontWeight="800" fill={sc('frontier-ink')}>{custom ? `${w.positive} · ` : 'Tested positive · '}{derived.positives}</text>
              <rect x="252" y="8" width="380" height={h - 12} rx="14" fill={tint('neutral', 8)} stroke={sc('neutral')} strokeWidth="2" strokeDasharray="6 5" />
              <text x="264" y="29" fontSize="14" fontWeight="800" fill={sc('ink-soft')}>{custom ? 'the rest · ' : 'Tested negative · '}{state.pop - derived.positives}</text>
            </g>
          )}
          {pos.map((p, i) => {
            const k = derived.groupOf[i];
            const sick = k === 'tp' || k === 'fn';
            const positive = state.tested && (k === 'tp' || k === 'fp');
            const tapped = state.tapped.includes(i);
            // Solid, saturated people: coral sick, sky healthy, slate before anyone is revealed, violet tapped.
            const fill = tapped ? sc('special') : state.revealSick ? (sick ? sc('data-pos') : sc('data-neg')) : sc('neutral');
            const big = state.pop > 100;
            return (
              <circle key={i} data-scene-id={`dot-${i}`} cx={p.x} cy={p.y} r={positive && !big ? r - 1 : r} fill={fill}
                stroke={positive ? sc('frontier') : 'none'} strokeWidth={positive ? (big ? 2.2 : 3.5) : 0}
                onClick={clickable ? () => dispatch({ type: 'tapDot', i }) : undefined}
                style={{ transition: 'cx 0.35s cubic-bezier(0.22, 1, 0.36, 1), cy 0.35s cubic-bezier(0.22, 1, 0.36, 1), fill 0.3s ease-out' }} className={clickable ? 'cursor-pointer' : ''} />
            );
          })}
        </svg>
        <div className="flex flex-wrap gap-x-4 gap-y-1 px-2 pb-1 text-sm font-semibold text-scene-ink">
          <span className="inline-flex items-center gap-1.5"><span className={`h-3.5 w-3.5 rounded-full ${state.revealSick ? 'bg-scene-data-pos' : 'bg-scene-neutral'}`} /> {w.sick}{state.revealSick ? '' : ' (hidden)'}</span>
          <span className="inline-flex items-center gap-1.5"><span className={`h-3.5 w-3.5 rounded-full ${state.revealSick ? 'bg-scene-data-neg' : 'bg-scene-neutral'}`} /> {w.healthy}</span>
          <span className="inline-flex items-center gap-1.5"><span className="h-3.5 w-3.5 rounded-full border-[3px] border-scene-frontier" /> {custom ? w.positive : 'tested positive'}</span>
          <span className="inline-flex items-center gap-1.5"><span className="h-3.5 w-3.5 rounded-full bg-scene-special" /> tapped</span>
        </div>
      </div>

      <div className="grid gap-3 md:grid-cols-[1.1fr_1fr]">
        <div className="scene-card edge-formula px-4 py-3 space-y-1.5 font-mono text-sm sm:text-[15px] text-scene-ink" data-scene-id="numbers">
          <p className="font-sans text-xs font-bold uppercase tracking-wide text-scene-frontier-ink">The numbers</p>
          <p>P({w.sick}) = <b>{state.prev}%</b> <span className="text-scene-ink-soft">· {derived.sickCount} of {state.pop.toLocaleString('en-US')}</span></p>
          <p>P(+ | {w.sick}) = <b>{state.sens}%</b> <span className="text-scene-ink-soft">· P(+ | {w.healthy}) = {state.fpr}%</span></p>
          {state.tested && <p className="text-scene-ink-soft">{w.positives}: <b className="text-scene-wrong-ink">{derived.tp} {w.sick}</b> + <b className="text-scene-active-ink">{derived.fp} {w.healthy}</b></p>}
        </div>
        {asking ? (
          <AnswerCard state={state} w={w} dispatch={dispatch} />
        ) : config.hideResult ? (
          // A drill reads the answer off the crowd: the result card doesn't give it away.
          <div className="scene-card edge-result px-4 py-3" data-scene-id="posterior">
            <p className="text-xs font-bold uppercase tracking-wide text-scene-ink-soft">P({w.sick} | {w.positive})</p>
            <p className="mt-1 flex items-end gap-2"><b className="topic-num">?</b><span className="pb-1 text-sm text-scene-ink-soft">Read it off the crowd: group the {w.positives} and count.</span></p>
          </div>
        ) : (
        <div className="scene-card edge-result px-4 py-3" data-scene-id="posterior">
          <p className="text-xs font-bold uppercase tracking-wide text-scene-ink-soft">P({w.sick} | {w.positive})</p>
          {state.tested ? (
            <>
              <div className="mt-1 flex flex-wrap items-end gap-x-3 gap-y-1">
                <b className="topic-num" data-testid="posterior">{derived.posteriorPct}%</b>
                <span className="pb-1 font-mono text-sm text-scene-ink-soft">= {derived.tp} / ({derived.tp} + {derived.fp})</span>
              </div>
              <div className="mt-2 h-4 rounded-full bg-scene-active overflow-hidden flex" aria-hidden="true">
                <div className="bg-scene-data-pos transition-all duration-300 ease-out" style={{ width: `${derived.posteriorPct}%` }} />
              </div>
              <div className="mt-1 flex justify-between text-xs font-semibold"><span className="text-scene-wrong-ink">sick</span><span className="text-scene-active-ink">healthy</span></div>
              {state.retested && (
                <p className="mt-2 flex items-end gap-2 font-mono text-sm text-scene-ink" data-scene-id="retest-result">
                  <span className="pb-1">After a 2nd positive:</span> <b className="topic-num">{derived.posterior2Pct}%</b>
                </p>
              )}
            </>
          ) : <p className="mt-1 text-sm text-scene-ink-soft">Apply the {w.test} to find out.</p>}
        </div>
        )}
      </div>

      {config.pickGiven && (
        <div className="scene-card edge-controls px-3 py-3 flex flex-wrap items-center gap-2" data-scene-id="piles" data-scene-tools="">
          <span className="inline-flex items-center gap-1 text-sm font-bold text-scene-ink"><Divide className="h-4 w-4" /> P({w.sick} | {w.positive}) divides by:</span>
          {PILES.map((p) => (
            <ToolButton key={p.pile} id={`pile-${p.pile}`} color="violet" active={state.picked === p.pile} onClick={() => dispatch({ type: 'pickGiven', pile: p.pile })}>{p.label(w)}</ToolButton>
          ))}
        </div>
      )}

      {sliders.length > 0 && (
        <div className="scene-card edge-controls px-6 pt-3 pb-1 grid gap-x-10 gap-y-3 md:grid-cols-3" data-scene-id="sliders" data-scene-tools="">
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

/** The student's answer: a 0-100% bar and a Check button (Phase 11 answer missions). */
function AnswerCard({ state, w, dispatch }) {
  return (
    <div className="scene-card edge-result px-4 pt-3 pb-2" data-scene-id="answer">
      <p className="text-xs font-bold uppercase tracking-wide text-scene-ink-soft">Your answer: P({w.sick} | {w.positive})</p>
      <div className="mt-1 flex flex-wrap items-end gap-x-3 gap-y-2">
        <b className="topic-num" data-testid="guess">{state.guess == null ? '?' : `${state.guess}%`}</b>
        <ToolButton id="btn-check" color="topic" onClick={() => dispatch({ type: 'checkGuess' })} className="mb-1"><CheckCircle2 className="h-4 w-4" /> Check</ToolButton>
      </div>
      <div className="px-2">
        <ValueSlider min={0} max={100} step={1} value={state.guess} thumbId="guess-thumb" tickPrefix="guess-tick-" ticks={[0, 25, 50, 75, 100]}
          format={fmtPct} label="Drag to your answer" offLabel="not set" onChange={(v) => dispatch({ type: 'setGuess', value: v, live: true })} />
      </div>
    </div>
  );
}

export default BayesDotsScene;
