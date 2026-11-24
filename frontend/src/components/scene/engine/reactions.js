// Phase 9: the ONE place that turns the result of a scene action into how Steve reacts.
// Every judged action in a scene lesson reports a result:
//   'correct'  the move was right (a right pick, or the mission landing)
//   'wrong'    the move was wrong (a scene reject, or a mission's wrong-condition)
//   'neutral'  exploring: dragging, toggling, anything with no right/wrong
// Steve's pose, mood, bubble tone, voice and effects come ONLY from reactionFor(result). Scenes never
// pick a pose; they only say whether a judged pick was accepted ({ ok: true }) or rejected ({ reject }).
// No React here, so node tests can import it.

import { evaluate } from './conditions.js';

export const RESULTS = Object.freeze(['correct', 'wrong', 'neutral']);

/**
 * Judge one settled move in a mission (the engine and the node tests both call this).
 *   mission: { success, wrong? }; next: the scene's state + derived values after the move;
 *   reject / ok: what the scene's reducer returned for the move.
 *   prev (optional): the state before the move, for edge-only wrong-conditions.
 * Returns { result, success, why } where why is the reject or the matched wrong-condition
 * ({ line, highlight, mc? }: mc tags a misconception, Phase 11).
 */
export function judgeMove(mission, next, { reject = null, ok = false, prev = null } = {}) {
  const success = evaluate(mission.success, next);
  // Phase 11: a wrong-condition with edge: true only counts on the move that makes it true (a slider
  // left past a limit is judged once, not on every later nudge). Needs prev; without it, as before.
  const holds = (x) => evaluate(x.when, next) && !(x.edge && prev && evaluate(x.when, prev));
  const hit = !success && !reject ? (mission.wrong ?? []).find(holds) ?? null : null;
  const result = classifyMove({ success, reject, wrongHit: Boolean(hit), ok });
  return { result, success, why: reject ?? hit };
}

/**
 * The result of one settled action.
 *   success: the mission's success condition holds after the move
 *   reject:  the scene's reducer rejected the move ({ line, highlight })
 *   wrongHit: one of the mission's wrong-conditions holds after the move
 *   ok:      the scene's reducer accepted a judged pick (a right dot, a right card)
 */
export function classifyMove({ success = false, reject = null, wrongHit = false, ok = false } = {}) {
  // Success first: a move can be "wrong" and still complete the mission (trying to place Dev is the point).
  if (success) return 'correct';
  if (reject || wrongHit) return 'wrong';
  if (ok) return 'correct';
  return 'neutral';
}

// Voice: success a touch brighter; a correction a touch slower and softer.
export const VOICE = Object.freeze({
  correct: { rate: 1.0, pitch: 1.1 },
  wrong: { rate: 0.95, pitch: 1.0 },
  neutral: { rate: 1.02, pitch: 1.05 },
});

// How long the wrong reaction's first beat ("oops") lasts before the supportive beat.
export const OOPS_MS = 400;
export const NUDGE_MS = 900;

const NEUTRAL_GESTURES = new Set(['idle', 'talk', 'think', 'point']);

/**
 * How Steve reacts to a result.
 *   streak: wrong moves in a row in this mission (1, 2, 3...), only used for 'wrong'
 *   gesture: for neutral lines only, the calm body language that fits the line (talk, point, think)
 *   finale: correct + the mission (or chapter/topic) landed, so the XP pop and confetti fire
 * Returns {
 *   result, pose (StevePose), mood (SteveCharacter), beats ([{ mood, pose, ms }] played in order),
 *   bubble ('success' | 'nudge' | 'plain'), voice ({ rate, pitch }),
 *   effects: { glow: 'mint' | 'coral' | null, confetti, hearts, xp },
 *   help: null | 'hint' | 'offer-demo'
 * }
 */
export function reactionFor(result, { streak = 1, gesture = 'talk', finale = false } = {}) {
  if (result === 'correct') {
    return {
      result,
      pose: 'celebrate',
      mood: 'celebrate',
      beats: [{ pose: 'celebrate', mood: 'celebrate', ms: 0 }],
      bubble: 'success',
      voice: VOICE.correct,
      effects: { glow: 'mint', confetti: true, hearts: false, xp: Boolean(finale) },
      help: null,
    };
  }
  if (result === 'wrong') {
    const n = Math.max(1, streak | 0);
    // 2nd wrong in a row: lean toward the scene and point; 3rd+: offer the ghost-hand demo.
    const second = n === 2 ? 'lean' : 'encourage';
    return {
      result,
      pose: 'encourage',
      mood: 'oops',
      beats: [
        { pose: 'oops', mood: 'oops', ms: 0 },
        { pose: second, mood: 'cheerup', ms: OOPS_MS },
      ],
      bubble: 'nudge',
      voice: VOICE.wrong,
      effects: { glow: 'coral', confetti: false, hearts: true, xp: false },
      help: n >= 3 ? 'offer-demo' : n === 2 ? 'hint' : null,
    };
  }
  const g = NEUTRAL_GESTURES.has(gesture) ? gesture : 'talk';
  return {
    result: 'neutral',
    pose: g,
    mood: g === 'think' ? 'think' : 'idle',
    beats: [{ pose: g, mood: g === 'think' ? 'think' : 'idle', ms: 0 }],
    bubble: 'plain',
    voice: VOICE.neutral,
    effects: { glow: null, confetti: false, hearts: false, xp: false },
    help: null,
  };
}

// Short cheer-ups for a wrong move, rotated so Steve never says the same one twice in a row.
export const CHEER_UPS = Object.freeze([
  'Close one! Let\'s look again.',
  'Mistakes are how this sticks.',
  'Good try.',
  'Nearly there.',
  'No worries, that\'s a useful miss.',
  'Hmm, not that one.',
]);

/** Next cheer-up index after `last` (never the same twice in a row). rand: () => [0,1). */
export function nextCheerUp(last = -1, rand = Math.random) {
  const n = CHEER_UPS.length;
  if (!(last >= 0 && last < n)) return Math.min(n - 1, Math.floor(rand() * n));
  let i = Math.floor(rand() * (n - 1));
  if (i >= last) i += 1;
  return Math.min(n - 1, i);
}

/** Wrong-streak bookkeeping: a wrong adds one; a correct move or a new mission resets it. */
export function nextStreak(streak, result) {
  if (result === 'wrong') return streak + 1;
  if (result === 'correct') return 0;
  return streak;
}
