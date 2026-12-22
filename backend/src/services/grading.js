// Pure grading for assessment_questions. No DB access.
// gradeAnswer(qtype, correct, response) -> { is_correct, partial_score }
// `correct` and `response` use the shapes stored in assessment_questions.correct:
//   mcq "A" | multi ["A","C"] | fill_blank ["ans1","ans2"] | numeric {value,tolerance,unit?}
//   code_output "expected" | ordering ["B","A","C"]

const WRONG = Object.freeze({ is_correct: false, partial_score: 0 });
const result = (ok, partial = ok ? 1 : 0) => ({ is_correct: ok, partial_score: partial });

const isEmpty = (v) =>
  v === null || v === undefined ||
  (typeof v === 'string' && v.trim() === '') ||
  (Array.isArray(v) && v.length === 0) ||
  (typeof v === 'object' && !Array.isArray(v) && Object.keys(v).length === 0);

const key = (v) => String(v).trim().toUpperCase();
const normalizeText = (v) => String(v).trim().toLowerCase().replace(/\s+/g, ' ');
const normalizeCode = (v) => String(v).split(/\r?\n/).map((line) => line.trimEnd()).join('\n').trim();
const asArray = (v) => (Array.isArray(v) ? v : [v]);

// Small epsilon so tolerance 0 still matches values like 0.1 + 0.2.
const FLOAT_EPSILON = 1e-9;

const graders = {
  mcq(correct, response) {
    return result(key(response) === key(correct));
  },

  multi(correct, response) {
    const want = new Set(asArray(correct).map(key));
    const got = new Set(asArray(response).map(key));
    const intersection = [...got].filter((k) => want.has(k)).length;
    const union = new Set([...want, ...got]).size;
    const ok = intersection === want.size && got.size === want.size;
    return result(ok, union === 0 ? 0 : intersection / union);
  },

  fill_blank(correct, response) {
    const answer = normalizeText(Array.isArray(response) ? response[0] ?? '' : response);
    return result(asArray(correct).some((accepted) => normalizeText(accepted) === answer));
  },

  numeric(correct, response) {
    const raw = typeof response === 'object' ? response.value : response;
    if (raw === null || raw === undefined || String(raw).trim() === '') return WRONG;
    const value = Number(raw);
    const expected = Number(correct.value);
    const tolerance = Math.abs(Number(correct.tolerance ?? 0));
    if (!Number.isFinite(value) || !Number.isFinite(expected) || !Number.isFinite(tolerance)) return WRONG;
    return result(Math.abs(value - expected) <= tolerance + FLOAT_EPSILON);
  },

  code_output(correct, response) {
    return result(normalizeCode(response) === normalizeCode(correct));
  },

  ordering(correct, response) {
    const want = asArray(correct).map(key);
    const got = asArray(response).map(key);
    const matches = want.filter((k, i) => got[i] === k).length;
    const extras = Math.max(0, got.length - want.length);
    if (want.length === 0 || matches < want.length) return result(false, want.length === 0 ? 0 : matches / want.length);
    return result(extras === 0, want.length / (want.length + extras)); // extras cost marks, as in tasks/logic/steps.js
  },
};

/** Marks as the database keeps them: three decimals. Every sum uses these, so a result and its reload agree. */
export const roundMarks = (n) => Math.round(Number(n) * 1000) / 1000;

/** The one rule for a percentage: marks earned out of `count` questions, two decimals. In whole thousandths, so a half is never lost. */
export const percentOf = (marks, count) => {
  if (!count) return 0;
  const thousandths = Math.round(Number(marks) * 1000);
  return Math.round((thousandths * 10) / count) / 100;
};

/**
 * A grader must never call an answer not correct and still give it full marks. If one does, say so in the
 * server log (ids only). It changes no score and never throws, so a hand-in goes through.
 */
export function reportFullMarksWrong(graded, { where, attemptId, questionId, kind }) {
  if (!graded || graded.is_correct || !(roundMarks(graded.partial_score) >= 1)) return false;
  console.error(`[grading] full marks for an answer that is not correct: ${where}, attempt ${attemptId}, question ${questionId}, kind ${kind}, partial_score ${graded.partial_score}`);
  return true;
}

export const QTYPES = Object.freeze(Object.keys(graders));

export function gradeAnswer(qtype, correct, response) {
  const grader = graders[qtype];
  if (!grader) throw new Error(`Unknown qtype: ${qtype}`);
  if (isEmpty(response)) return { ...WRONG };
  return grader(correct, response);
}

export default gradeAnswer;
