// Phase 3: how much support a lesson gives, step by step. Pure (teach.test.mjs), so the browser and the node harness agree.
//
// Three experiences, chosen by the existing rules (profileRules.js; nothing here changes which approach a student gets):
//   full      worked example, full demo (knowledge below 45, or a beginner). Steve points at what to touch on the
//             student's own steps and hints after the first miss. After a step solved without a miss or a hint, the
//             pointer goes away for the next step ("assistance removed after success"); a miss brings it back.
//   guided    worked example, guided variant (45-61). Steve starts the demo, the student finishes it, and on the
//             student's own steps nobody points: the student finds the place. Hints come after the second miss.
//   challenge problem first (80 and above): no pointer, hints only on request or after misses, theory on demand.
//   none      discovery, story, recap and drill: as before Phase 3.
// The pointer never hides help: "hint" and the ghost-hand demo stay one tap away in every experience.

export const SUPPORT = Object.freeze({ FULL: 'full', GUIDED: 'guided', CHALLENGE: 'challenge', NONE: 'none' });

/** The experience a plan gives. */
export function supportOf(plan) {
  if (!plan || plan.check) return SUPPORT.NONE;
  if (plan.approach === 'worked_example') return plan.variant === 'guided' ? SUPPORT.GUIDED : SUPPORT.FULL;
  if (plan.approach === 'problem_first') return SUPPORT.CHALLENGE;
  return SUPPORT.NONE;
}

/** Misses before Steve adds the hint on his own: full 1, guided 2; the others keep the plan's own setting. */
export function hintAfterFor(plan) {
  const s = supportOf(plan);
  if (s === SUPPORT.FULL) return 1;
  if (s === SUPPORT.GUIDED) return 2;
  return plan?.hintAfter ?? 2;
}

/** Where Steve points for a step: its hint target, else its first highlight, else its demo (as the engine has it). */
export const targetOf = (m) => m?.hint_target ?? m?.highlight?.[0] ?? (m?.demo ? m.demo.tap ?? m.demo.drag?.[0] : null);

/**
 * What is lit when one of the student's own steps opens.
 *   clean: the student's last own step in this chapter was solved without a miss and without a hint.
 * full: the step's highlights (else its target) until a clean success, then nothing until the next miss.
 * guided and challenge: nothing; the student finds the place. none: the step's own highlights, as before.
 */
export function pointerFor(mission, support, { clean = false } = {}) {
  const own = mission?.highlight ?? [];
  if (support === SUPPORT.FULL) {
    if (clean) return [];
    return own.length ? own : [targetOf(mission)].filter(Boolean);
  }
  if (support === SUPPORT.GUIDED || support === SUPPORT.CHALLENGE) return [];
  return own;
}

/** After a step: was it solved on the student's own (no miss, no hint, no demo)? */
export const solvedClean = ({ wrong = 0, hints = 0, demo = false } = {}) => wrong === 0 && hints === 0 && !demo;

// ---------- "Not sure yet" ----------
export const UNSURE = Object.freeze({ id: 'unsure', label: 'Not sure yet' });

/** The chips a prediction shows: its own, then "Not sure yet". Content chips are never changed. */
export function predictChipsOf(predict) {
  const chips = predict?.chips ?? [];
  if (!chips.length || chips.some((c) => c.id === UNSURE.id)) return chips;
  return [...chips, { ...UNSURE }];
}

/** Is this guess the honest "not sure"? It is never wrong and never shows a misconception. */
export const isUnsure = (guess) => guess === UNSURE.id;

/** What Steve says about the prediction when the step lands. */
export function revealLine(predict, guess) {
  if (!predict || !guess) return '';
  const ans = predict.chips.find((c) => c.id === predict.answer)?.label;
  if (isUnsure(guess)) return `Now you know: it's ${ans}. `;
  if (guess === predict.answer) return `You called it: ${ans}! `;
  const got = predict.chips.find((c) => c.id === guess)?.label;
  return `You guessed ${got}, but it's ${ans}. That's the surprise here. `;
}

/** What Steve says right after a guess is locked in. */
export const lockedLine = (predict, guess) => (isUnsure(guess) ? "That's honest. Watch closely and you'll see." : `${predict.chips.find((c) => c.id === guess)?.label}. Locked in!`);
