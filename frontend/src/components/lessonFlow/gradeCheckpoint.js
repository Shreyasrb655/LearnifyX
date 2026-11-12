// Grades a lesson-flow checkpoint in the browser. Mirrors backend/src/services/grading.js for the
// checkpoint qtypes so a checkpoint and a topic test agree on what "right" means:
//   mcq        "B"                 option key, case-insensitive
//   numeric    12.5 | {value}      within correct.tolerance of correct.value
//   fill_blank "candidate"         trimmed, lowercased, whitespace collapsed; any accepted answer
//   ordering   ["B","A","C"]       exact order
// Checkpoints never touch mastery or XP; only the topic test does.

const FLOAT_EPSILON = 1e-9;
const key = (v) => String(v).trim().toUpperCase();
const normalizeText = (v) => String(v).trim().toLowerCase().replace(/\s+/g, ' ');
const asArray = (v) => (Array.isArray(v) ? v : [v]);

const isEmpty = (v) =>
  v === null || v === undefined ||
  (typeof v === 'string' && v.trim() === '') ||
  (Array.isArray(v) && v.length === 0);

const graders = {
  mcq: (correct, response) => key(response) === key(correct),
  numeric(correct, response) {
    const raw = typeof response === 'object' ? response?.value : response;
    if (raw === null || raw === undefined || String(raw).trim() === '') return false;
    const value = Number(raw);
    const expected = Number(correct?.value);
    const tolerance = Math.abs(Number(correct?.tolerance ?? 0));
    if (!Number.isFinite(value) || !Number.isFinite(expected) || !Number.isFinite(tolerance)) return false;
    return Math.abs(value - expected) <= tolerance + FLOAT_EPSILON;
  },
  fill_blank(correct, response) {
    const answer = normalizeText(Array.isArray(response) ? response[0] ?? '' : response);
    return asArray(correct).some((accepted) => normalizeText(accepted) === answer);
  },
  ordering(correct, response) {
    const want = asArray(correct).map(key);
    const got = asArray(response).map(key);
    return want.length > 0 && got.length === want.length && want.every((k, i) => got[i] === k);
  },
};

export const CHECKPOINT_QTYPES = Object.freeze(Object.keys(graders));

/** True when `response` answers the checkpoint `question` ({ qtype, correct }) correctly. */
export function gradeCheckpoint(question, response) {
  const grader = graders[question?.qtype];
  if (!grader || isEmpty(response)) return false;
  return grader(question.correct, response);
}

export default gradeCheckpoint;

const tokenText = (t) => String(t ?? '').trim().replace(/\s+/g, ' ');

/**
 * Token assembly: right only when every blank holds the solution's token for it, in order.
 * filled: one token string (or null for an empty blank) per blank.
 */
export function gradeAssembly(solution, filled) {
  if (!Array.isArray(solution) || !Array.isArray(filled) || solution.length === 0 || filled.length !== solution.length) return false;
  return solution.every((want, i) => filled[i] != null && tokenText(filled[i]) === tokenText(want));
}

/** Splits a skeleton on its {{n}} blank markers: ['SELECT ', {blank: 0}, '\nFROM ...']. */
export function parseSkeleton(skeleton) {
  const parts = [];
  let last = 0;
  for (const m of String(skeleton ?? '').matchAll(/\{\{(\d+)\}\}/g)) {
    if (m.index > last) parts.push(skeleton.slice(last, m.index));
    parts.push({ blank: Number(m[1]) - 1 });
    last = m.index + m[0].length;
  }
  if (last < String(skeleton ?? '').length) parts.push(skeleton.slice(last));
  return parts;
}

/** The skeleton with each blank replaced by its token, or null while any blank is empty. */
export function fillSkeleton(skeleton, filled) {
  if (filled.some((t) => t == null)) return null;
  return parseSkeleton(skeleton).map((p) => (typeof p === 'string' ? p : filled[p.blank] ?? '')).join('');
}
