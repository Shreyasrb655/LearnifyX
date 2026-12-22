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

/** In-progress answers per attempt: { index, answers, times }. */
export const readDraft = (attemptId) => readJson(draftKey(attemptId));
export const saveDraft = (attemptId, draft) => writeJson(draftKey(attemptId), draft);
export const clearDraft = (attemptId) => writeJson(draftKey(attemptId), null);

/** Last submit result per attempt, so a 409 (already submitted) can still show results. */
export const readCachedResult = (attemptId) => readJson(resultKey(attemptId));
export const cacheResult = (attemptId, result) => writeJson(resultKey(attemptId), result);
