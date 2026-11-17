// Scene logic for BayesDotsScene (Reasoning under Uncertainty, all chapters): a crowd of 100 (or
// 1,000) people as dots. Prevalence decides who is sick; a test with a given sensitivity and
// false-positive rate marks people positive. The dots are whole people (rounded counts); P(sick | +)
// is computed exactly with Bayes' rule, so the two agree up to rounding. No React.

const init = (config = {}) => ({
  pop: config.pop ?? 100,
  prev: config.prev ?? 20,      // % of people sick
  sens: config.sens ?? 90,      // % of sick people who test positive
  fpr: config.fpr ?? 10,        // % of healthy people who test positive
  revealSick: config.revealSick ?? false,
  tested: config.tested ?? false,
  grouped: config.grouped ?? false,
  tapped: [],
  retested: false,
});

/** A fixed shuffle of 0..n-1 so the sick (and the positives) are scattered the same way every time. */
const perms = {};
export function shuffled(n) {
  if (perms[n]) return perms[n];
  const a = Array.from({ length: n }, (_, i) => i);
  let seed = 97 + n;
  for (let i = n - 1; i > 0; i -= 1) {
    seed = (seed * 16807) % 2147483647;
    const j = seed % (i + 1);
    [a[i], a[j]] = [a[j], a[i]];
  }
  perms[n] = a;
  return a;
}

/** Each person's group: 'tp' sick & positive, 'fn' sick & negative, 'fp' healthy & positive, 'tn'. */
export function groups(s) {
  const order = shuffled(s.pop);
  const sick = Math.round((s.pop * s.prev) / 100);
  const tp = Math.round((sick * s.sens) / 100);
  const fp = Math.round(((s.pop - sick) * s.fpr) / 100);
  const g = new Array(s.pop);
  order.forEach((person, rank) => {
    if (rank < sick) g[person] = rank < tp ? 'tp' : 'fn';
    else g[person] = rank - sick < fp ? 'fp' : 'tn';
  });
  return { g, sick, tp, fp, fn: sick - tp, tn: s.pop - sick - fp };
}

export const posterior = (prev, sens, fpr) => {
  const p = prev / 100;
  const num = p * (sens / 100);
  const den = num + (1 - p) * (fpr / 100);
  return den === 0 ? 0 : num / den;
};

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

function reduce(state, action) {
  switch (action.type) {
    case 'showDisease':
      return { state: { ...state, revealSick: true } };
    case 'applyTest':
      return { state: { ...state, tested: true } };
    case 'group':
      if (!state.tested) return { state, reject: { line: 'Nobody has been tested yet. Apply the test first.', highlight: ['btn-test'] } };
      return { state: { ...state, grouped: !state.grouped } };
    case 'tapDot': {
      const i = action.i;
      if (!Number.isInteger(i) || i < 0 || i >= state.pop) return { state };
      if (!state.tested) return { state, reject: { line: 'Apply the test first, then look for the healthy positives.', highlight: ['btn-test'] } };
      const tapped = state.tapped.includes(i) ? state.tapped.filter((x) => x !== i) : [...state.tapped, i];
      const kind = groups(state).g[i];
      if (!state.tapped.includes(i) && kind !== 'fp') {
        const why = kind === 'tp' ? 'That person really is sick: a TRUE positive.' : 'That person tested negative.';
        return { state, reject: { line: `${why} Look for a + on a healthy (grey) dot.` } };
      }
      return { state: { ...state, tapped }, ok: !state.tapped.includes(i) };
    }
    case 'setPrev':
      return { state: { ...state, prev: clamp(Number(action.value), 0.1, 100), tapped: [], retested: false } };
    case 'setSens':
      return { state: { ...state, sens: clamp(Number(action.value), 0, 100), retested: false } };
    case 'setFpr':
      return { state: { ...state, fpr: clamp(Number(action.value), 0, 100), retested: false } };
    case 'setPop':
      if (![100, 1000].includes(action.pop)) return { state };
      return { state: { ...state, pop: action.pop, prev: action.prev ?? state.prev, tapped: [], retested: false } };
    case 'retest':
      if (!state.tested) return { state, reject: { line: 'Test the crowd once before retesting the positives.', highlight: ['btn-test'] } };
      return { state: { ...state, retested: true } };
    case 'setup':
      return { state: { ...init({ ...state, ...action, revealSick: action.revealSick ?? state.revealSick, tested: action.tested ?? false, grouped: action.grouped ?? false }) } };
    default:
      return { state };
  }
}

function derive(s) {
  const c = groups(s);
  const post = s.tested ? posterior(s.prev, s.sens, s.fpr) : null;
  const post2 = s.retested ? posterior(post * 100, s.sens, s.fpr) : null;
  const fpSet = new Set(c.g.map((k, i) => (k === 'fp' ? i : -1)).filter((i) => i >= 0));
  return {
    sickCount: c.sick,
    tp: c.tp,
    fp: c.fp,
    fn: c.fn,
    tn: c.tn,
    positives: c.tp + c.fp,
    prior: s.prev / 100,
    posterior: post,
    posteriorPct: post == null ? null : Math.round(post * 1000) / 10,
    posterior2Pct: post2 == null ? null : Math.round(post2 * 1000) / 10,
    tappedFP: s.tapped.filter((i) => fpSet.has(i)).length,
    allFPTapped: s.tested && c.fp > 0 && s.tapped.filter((i) => fpSet.has(i)).length === c.fp,
    groupOf: c.g,
  };
}

const pct = (x) => `${Math.round(x * 10) / 10}%`;

function narrate(action, prev, next) {
  switch (action.type) {
    case 'showDisease': return `${next.sickCount} of ${next.pop} are sick. Before any test, P(sick) = ${pct(next.prev)}.`;
    case 'applyTest': return `${next.positives} people test positive: ${next.tp} sick, ${next.fp} healthy.`;
    case 'group': return next.grouped ? `Positives on the left: ${next.tp} sick out of ${next.positives}.` : 'Back to the crowd.';
    case 'tapDot': return next.tapped.length > prev.tapped.length ? `False positive ${next.tappedFP} of ${next.fp}.` : null;
    case 'setPrev':
    case 'setSens':
    case 'setFpr':
      return next.posteriorPct == null ? null : `P(sick | +) is now ${pct(next.posteriorPct)}.`;
    case 'setPop': return `${next.pop.toLocaleString('en-US')} people. ${next.sickCount} sick.`;
    case 'retest': return `After a second positive: ${pct(next.posterior2Pct)}.`;
    default: return null;
  }
}

const clearSelection = (s) => ({ ...s, tapped: [] });

export { init, clearSelection, reduce, derive, narrate };
