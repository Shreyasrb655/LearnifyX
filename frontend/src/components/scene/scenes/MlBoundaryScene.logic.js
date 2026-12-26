// Scene logic for MlBoundaryScene (Introduction to Machine Learning): a spam filter as a decision
// boundary over two features (x = suspicious words, y = links). The boundary is the line
// x = t + tan(tilt) * (y - 5); points to its right are called spam. A confusion matrix, accuracy,
// precision and recall follow every move. In 'memorize' mode the model is 1-nearest-neighbour on the
// training points: 100% on training, worse on new points. No React.

export const DATASETS = {
  // Balanced, separable only by a tilted line (tilt -30 with t near 5).
  tilted: {
    train: [
      [8.5, 1, 1], [9, 3, 1], [7.2, 4, 1], [8.8, 6, 1], [6.5, 6.2, 1], [5.2, 8.2, 1], [7.5, 8, 1], [4.6, 9.5, 1], [8, 9.5, 1], [6.2, 7.8, 1],
      [2, 1.5, 0], [5.5, 1.2, 0], [6.4, 2.5, 0], [3, 3.5, 0], [5, 4.2, 0], [1.5, 6, 0], [3.8, 6.4, 0], [2.5, 8.5, 0], [1, 9, 0], [3.2, 9.4, 0],
    ],
  },
  // Imbalanced: 4 spam among 20 emails. One spam hides deep in normal-email territory.
  rare: {
    train: [
      [8.6, 5, 1], [7.8, 7, 1], [9.2, 2.5, 1], [3.6, 4.4, 1],
      [1, 2, 0], [2, 7, 0], [2.4, 4, 0], [3, 1, 0], [3.2, 8.8, 0], [4.2, 6, 0], [4.5, 2.4, 0], [5.2, 8, 0],
      [5.6, 3.6, 0], [6.2, 6.4, 0], [1.4, 9, 0], [0.8, 5.4, 0], [6.8, 1.6, 0], [2.8, 5.6, 0], [4.8, 9.4, 0], [1.8, 0.8, 0],
    ],
  },
  // Training data with two mislabeled-looking points, plus fresh points the model never saw.
  noisy: {
    train: [
      [7, 2, 1], [8.5, 4, 1], [6.5, 5.5, 1], [9, 7, 1], [7.5, 9, 1], [6, 8, 1], [8, 6.5, 1], [2.2, 7.2, 1],
      [2, 2, 0], [3.5, 4, 0], [1.5, 5.5, 0], [3, 8.5, 0], [4.2, 1.5, 0], [4, 6.5, 0], [1, 9, 0], [8.2, 2.6, 0],
    ],
    test: [
      [2.6, 6.6, 0], [1.8, 7.8, 0], [2.9, 7.6, 0], [7.8, 3.2, 1], [8.8, 2.2, 1], [8.6, 1.4, 1],
      [6.8, 6.8, 1], [3.2, 2.8, 0], [7.2, 8.2, 1], [4.4, 4.6, 0],
    ],
  },
  // Phase 4, the changed example for overfitting: other emails, with one odd email on each side.
  // A normal email at 7.6,5 among the spam and a spam at 2.4,3.2 among the normal ones; the new emails
  // sit right next to those two.
  odd: {
    train: [
      [6.5, 1.5, 1], [8, 3, 1], [9, 6, 1], [7, 8, 1], [6.2, 9, 1], [8.6, 8.6, 1], [7.6, 5, 0],
      [1, 1, 0], [3, 2, 0], [2, 5, 0], [3.8, 7, 0], [1.5, 9, 0], [4, 4.2, 0], [2.4, 3.2, 1],
    ],
    test: [[7.2, 4.6, 1], [8, 5.4, 1], [2.8, 3.4, 0], [2, 2.8, 0], [8.2, 8, 1], [1.6, 7.6, 0], [6.8, 2.2, 1], [3.4, 6, 0]],
  },
};

export const T_MIN = 0;
export const T_MAX = 10;
const rad = (deg) => (deg * Math.PI) / 180;

const init = (config = {}) => ({
  data: config.data ?? 'tilted',
  t: config.t ?? 2,
  tilt: config.tilt ?? 0,
  model: config.model === 'memorize' ? 'memorize' : 'line',   // line | memorize
  showTest: Boolean(config.showTest),
  tapped: [],             // training point indexes the student tapped
  allowTilt: Boolean(config.allowTilt),
});

/** Line model: spam if the point lies right of the boundary. */
export const lineSays = (s, [x, y]) => x > s.t + Math.tan(rad(s.tilt)) * (y - 5);

/** 1-nearest-neighbour on the training points (ties go to the earlier point). */
export function memorizeSays(train, [x, y]) {
  let best = null;
  let bd = Infinity;
  train.forEach((p) => {
    const d = (p[0] - x) ** 2 + (p[1] - y) ** 2;
    if (d < bd) { bd = d; best = p; }
  });
  return best ? best[2] === 1 : false;
}

export function predict(s, pt) {
  const train = DATASETS[s.data].train;
  return s.model === 'memorize' ? memorizeSays(train, pt) : lineSays(s, pt);
}

function score(s, points) {
  const m = { tp: 0, fp: 0, fn: 0, tn: 0 };
  points.forEach((p) => {
    const said = predict(s, p);
    if (p[2] === 1) m[said ? 'tp' : 'fn'] += 1;
    else m[said ? 'fp' : 'tn'] += 1;
  });
  const n = points.length || 1;
  return {
    ...m,
    accuracy: (m.tp + m.tn) / n,
    precision: m.tp + m.fp === 0 ? null : m.tp / (m.tp + m.fp),
    recall: m.tp + m.fn === 0 ? null : m.tp / (m.tp + m.fn),
  };
}

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const round = (v) => Math.round(v * 10) / 10;

function reduce(state, action) {
  switch (action.type) {
    case 'setT':
      return { state: { ...state, t: clamp(round(Number(action.value)), T_MIN, T_MAX) } };
    case 'setTilt':
      if (!state.allowTilt) return { state };
      return { state: { ...state, tilt: clamp(Math.round(Number(action.value) / 5) * 5, -45, 45) } };
    case 'tapPoint': {
      const i = action.i;
      const pts = DATASETS[state.data].train;
      if (!Number.isInteger(i) || i < 0 || i >= pts.length) return { state };
      if (state.tapped.includes(i)) return { state: { ...state, tapped: state.tapped.filter((x) => x !== i) } };
      if (predict(state, pts[i]) === (pts[i][2] === 1)) {
        return { state, reject: { line: `The boundary gets that one right: it is ${pts[i][2] ? 'spam on the spam side' : 'a normal email on the normal side'}. Look for points on the WRONG side.` } };
      }
      return { state: { ...state, tapped: [...state.tapped, i] }, ok: true };
    }
    case 'setModel':
      if (!['line', 'memorize'].includes(action.model)) return { state };
      return { state: { ...state, model: action.model } };
    case 'showTest':
      return { state: { ...state, showTest: action.on ?? !state.showTest } };
    default:
      return { state };
  }
}

function derive(s) {
  const ds = DATASETS[s.data];
  const train = score(s, ds.train);
  const test = ds.test ? score(s, ds.test) : null;
  const errors = ds.train.map((p, i) => (predict(s, p) === (p[2] === 1) ? -1 : i)).filter((i) => i >= 0);
  const lineTest = ds.test ? score({ ...s, model: 'line' }, ds.test) : null;
  const memoTest = ds.test ? score({ ...s, model: 'memorize' }, ds.test) : null;
  return {
    ...train,
    errors,
    errorCount: errors.length,
    allErrorsTapped: errors.length > 0 && errors.every((i) => s.tapped.includes(i)),
    testAccuracy: test ? test.accuracy : null,
    lineTestAccuracy: lineTest ? lineTest.accuracy : null,
    memorizeTestAccuracy: memoTest ? memoTest.accuracy : null,
    flagged: train.tp + train.fp,
  };
}

const pct = (v) => (v == null ? 'n/a' : `${Math.round(v * 100)}%`);

function narrate(action, prev, next) {
  switch (action.type) {
    case 'setT':
    case 'setTilt':
      return `Accuracy ${pct(next.accuracy)}, precision ${pct(next.precision)}, recall ${pct(next.recall)}.`;
    case 'tapPoint':
      return next.tapped.length > prev.tapped.length ? `Found one! That email sits on the wrong side. ${next.tapped.length} of ${next.errorCount} errors found.` : null;
    case 'setModel':
      return next.model === 'memorize' ? `The memorizing model: ${pct(next.accuracy)} on training.` : `Back to a straight line: ${pct(next.accuracy)} on training.`;
    case 'showTest':
      return next.showTest ? `New emails: ${pct(next.testAccuracy)} of them classified right.` : null;
    default:
      return null;
  }
}

const clearSelection = (s) => ({ ...s, tapped: [] });

export { init, clearSelection, reduce, derive, narrate };
