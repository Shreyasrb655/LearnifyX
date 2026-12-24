import { taskAnswered } from '../tasks/answered.js';

/** True when a value counts as an answer worth sending (unanswered ones are omitted from submit). */
export function isAnswered(value) {
  if (value === undefined || value === null) return false;
  if (typeof value === 'string') return value.trim() !== '';
  if (Array.isArray(value)) return value.length > 0;
  if (typeof value === 'number') return Number.isFinite(value);
  // An interactive task counts only after a real action on it (an untouched or reset task is not an answer).
  if (typeof value === 'object' && 'task' in value) return taskAnswered(value);
  return true;
}

const draftKey = (attemptId) => `learnifyx.assessment.${attemptId}`;
const resultKey = (attemptId) => `learnifyx.assessment-result.${attemptId}`;

// Storage can be unavailable (private mode, blocked site data); tests must still work without it.
function readJson(key) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

function writeJson(key, value) {
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* ignore */
  }
}

/** In-progress answers per attempt: { index, answers, times, saved }. saved: what the server confirmed last (savedKeys). */
export const readDraft = (attemptId) => readJson(draftKey(attemptId));
/** A cleared answer is kept as null (JSON leaves undefined out), so the server's copy cannot bring it back. */
export const saveDraft = (attemptId, draft) => writeJson(draftKey(attemptId), draft && {
  ...draft, answers: Object.fromEntries(Object.entries(draft.answers ?? {}).map(([id, v]) => [id, v ?? null])),
});
export const clearDraft = (attemptId) => writeJson(draftKey(attemptId), null);

/** One question as the page shows it, as a key to compare: 'unsure', or its answer ('null' when there is none). */
export const itemKey = (value, unsure = false) => (unsure ? 'unsure' : JSON.stringify(value ?? null));
/** What the server holds of a test that is opened again: { question id: key }. */
export const savedKeys = (attempt) => Object.fromEntries((attempt?.saved_answers ?? []).map((a) => [a.question_id, a.self_report ?? itemKey(a.response)]));
/** The same for every question, 'null' where it holds nothing (all of a new test): what the page knows as saved when it opens the test. */
export const savedAtStart = (attempt) => ({
  ...(attempt?.saved_answers || attempt?.resumed === false ? Object.fromEntries(attempt.questions.map((q) => [q.question_id, 'null'])) : {}), ...savedKeys(attempt),
});
/**
 * Stands for a question with a change on its way: it may have arrived or not, so until its confirmation comes the page
 * does not know what the server holds, also when the student goes back to what was confirmed before. No itemKey looks like this.
 */
export const ON_ITS_WAY = '?';
/** True when this device's draft of a question is what the server had confirmed: whatever the server holds now is newer. */
export const nothingNew = (draft, id, unsure = false) => Boolean(draft?.saved) && draft.saved[id] === itemKey(draft.answers?.[id], unsure);
/** The questions where the page has nothing the server does not know: in a hand-in by the timer the saved answer counts. */
export const settledIds = (questions, answers, unsure, saved) => questions.map((q) => q.question_id)
  .filter((id) => itemKey(answers[id], Boolean(unsure?.[id])) === (saved[id] ?? 'null'));

/**
 * The answers a test page starts with. This device's draft wins for every question where it has something the server does
 * not know, also a cleared one; the others are what the server holds of this attempt (saved_answers: another device went
 * on, or emptied storage).
 */
export function startingAnswers(attempt, draft) {
  const out = Object.fromEntries((attempt.saved_answers ?? []).map((a) => [a.question_id, a.response]));
  for (const [id, v] of Object.entries(draft?.answers ?? {})) if (!(id in out && nothingNew(draft, id))) out[id] = v ?? undefined;
  return out;
}

/** Last submit result per attempt, so a 409 (already submitted) can still show results. */
export const readCachedResult = (attemptId) => readJson(resultKey(attemptId));
export const cacheResult = (attemptId, result) => writeJson(resultKey(attemptId), result);
