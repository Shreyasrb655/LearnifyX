// Phase 3: how much help a mistake gets in a lesson. Pure, so every rule has a unit test (assist.test.mjs).
//
// A mistake is known by its key: the misconception it shows when the content tags one, else the step and the line the
// scene answered with (the same wrong move gets the same line). The count of a key runs for the whole visit of the
// lesson, so "the same mistake a second time" is also caught on a later step.
//
//   1st time   the line written for this mistake, the relevant part of the scene lit. The student's work stays.
//   2nd time   the reason (the misconception's explanation, else the step's hint) and ONE worked step: the
//              misconception's mini-lesson when it has one, else Steve's hand shows the move once. Then back to the
//              same challenge, from where the student was.
//   3rd time+  the choice: start this idea again with Steve showing every step (a simpler start), another way of
//              teaching, or back to the topic page. The student can also just try again. Nothing is marked right.
//   A misconception gets its mini-lesson once a visit. When it comes back after that, the student gets the choice
//   (before Phase 3 the same mini-lesson could come round again and again).
//
// Check yourself is a check: nobody helps, so no mistake there gets this help (Players.jsx explains a missed question,
// and it comes back). Help is never evidence: what the server records about a step (wrong moves, hints) is unchanged,
// and conceptRules.js counts lesson steps only as practice.

export const LEVEL = Object.freeze({ LINE: 1, REASON: 2, CHOICE: 3 });

/** The key of one mistake. mc: the misconception it shows (or null); missionId + line: what the scene answered. */
export function mistakeKey({ mc = null, missionId = null, line = null } = {}) {
  if (mc) return `mc:${mc}`;
  return `step:${missionId ?? '?'}:${line ?? ''}`;
}

/** Count one more of this mistake. memo: { [key]: count } for this visit. Returns { memo, count }. */
export function countMistake(memo, key) {
  const count = (memo?.[key] ?? 0) + 1;
  return { memo: { ...(memo ?? {}), [key]: count }, count };
}

/** The easier way to start, and the other ways to learn this topic, for the choice after the third time. */
export function choicesFor({ approach, variant = null, available = [] } = {}) {
  const out = [];
  // The simplest start is the full worked example: a student already on it gets "show me again" instead.
  const onFull = approach === 'worked_example' && !variant;
  out.push(onFull ? { id: 'again', label: 'Show me again' } : { id: 'simpler', label: 'Show me every step', approach: 'worked_example' });
  const other = ['discovery', 'story', 'recap_drill', 'problem_first'].find((a) => a !== approach && a !== 'worked_example' && available.includes(a));
  if (other) out.push({ id: 'other', label: 'Try another way', approach: other });
  out.push({ id: 'topic', label: 'Back to the topic' });
  out.push({ id: 'retry', label: 'I\'ll try again' });
  return out;
}

/**
 * The help for a mistake made `count` times in this visit.
 *   mc: the misconception ({ id, explain, chapter } from the plan) or null; remediated: Set of misconception ids whose
 *   mini-lesson ran in this visit; hint: the step's hint; hasDemo: the step has a ghost-hand demo; check: Check yourself.
 * Returns null (no help: a check) or { level, say: [lines], worked: 'mini-lesson' | 'demo' | null, choices: [] | [...] }.
 */
export function helpFor(count, { line = null, mc = null, remediated = new Set(), hint = null, hasDemo = false, check = false, approach = 'discovery', variant = null, available = [] } = {}) {
  if (check) return null;
  const n = Math.max(1, count | 0);
  const once = mc && remediated.has(mc.id);
  if (n === 1 && !once) return { level: LEVEL.LINE, say: [line].filter(Boolean), worked: null, choices: [] };
  if (n === 2 && !once) {
    const reason = mc?.explain ?? hint ?? null;
    const worked = mc?.chapter ? 'mini-lesson' : hasDemo ? 'demo' : null;
    return { level: LEVEL.REASON, say: [line, reason].filter(Boolean), worked, choices: [] };
  }
  return { level: LEVEL.CHOICE, say: [line, mc?.explain ?? null].filter(Boolean), worked: null, choices: choicesFor({ approach, variant, available }) };
}
