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

/** In-progress answers per attempt: { index, answers, times, saved, page, seen }. saved: what the server confirmed last
 * (savedKeys). seen: who had saved each question when that page opened the test (the server's written_by). */
export const readDraft = (attemptId) => readJson(draftKey(attemptId));
/**
 * A cleared answer is kept as null (JSON leaves undefined out), so the server's copy cannot bring it back.
 * opening: the first time a page saves. After that it never writes over the draft of a page of this browser that opened
 * the test later.
 */
export const saveDraft = (attemptId, draft, { opening = false } = {}) => {
  if (!opening && draft?.page && draftIsNewer(readDraft(attemptId), draft.page)) return;
  writeJson(draftKey(attemptId), draft && {
    ...draft, answers: Object.fromEntries(Object.entries(draft.answers ?? {}).map(([id, v]) => [id, v ?? null])),
  });
};
const draftIsNewer = (draft, page) => Boolean(draft?.page && draft.page !== page);
/** onNewer runs when another tab of this browser opens the same test and starts its own draft. Returns how to stop. */
export function watchDraft(attemptId, page, onNewer) {
  const on = (e) => {
    if (e.key === draftKey(attemptId) && e.newValue && draftIsNewer(readDraft(attemptId), page)) onNewer();
  };
  window.addEventListener('storage', on);
  return () => window.removeEventListener('storage', on);
}
export const clearDraft = (attemptId) => writeJson(draftKey(attemptId), null);

/**
 * What a page says when it opens a test, also one it opens again (the server's takeOver): a new name for this opening, and
 * the names on the drafts this browser keeps. attemptId: open that test again, never start a new one.
 */
export function openingOf(attemptId = null) {
  const page = [...crypto.getRandomValues(new Uint8Array(8))].map((b) => b.toString(16).padStart(2, '0')).join('');
  let drafts = [];
  try {
    // The newest tests first: an old one that was never handed in here keeps its draft.
    drafts = Object.keys(localStorage).filter((k) => k.startsWith(draftKey(''))).sort((a, b) => b.length - a.length || (a < b ? 1 : -1))
      .map((k) => readJson(k)?.page).filter((p) => typeof p === 'string');
  } catch { /* no storage: no drafts */ }
  return { page, drafts: drafts.slice(0, 20), ...(attemptId ? { attempt_id: attemptId } : {}) };
}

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
 * does not know what the server holds, also when the student goes back to what was confirmed before. No itemKey begins like
 * this. What was confirmed before stays behind it (confirmedKey).
 */
export const ON_ITS_WAY = '?';
export const onItsWay = (key) => (String(key ?? '').startsWith(ON_ITS_WAY) ? key : `${ON_ITS_WAY}${key ?? ''}`);
const confirmedKey = (key) => (String(key ?? '').startsWith(ON_ITS_WAY) ? key.slice(1) : key) || undefined;
/** True when this device's draft of a question is what the server had confirmed: whatever the server holds now is newer. */
export const nothingNew = (draft, id, unsure = false) => Boolean(draft?.saved) && draft.saved[id] === itemKey(draft.answers?.[id], unsure);
/** The questions where the page has nothing the server does not know: in a hand-in by the timer the saved answer counts. */
export const settledIds = (questions, answers, unsure, saved) => questions.map((q) => q.question_id)
  .filter((id) => itemKey(answers[id], Boolean(unsure?.[id])) === (saved[id] ?? 'null'));

/** The test went on somewhere else after this draft was written (the server's takeOver knows). */
export const isOvertaken = (attempt, draft) => Boolean(attempt.overtaken || (attempt.draft_page && draft?.page !== attempt.draft_page));
/**
 * Did nobody but the page of this draft save this question since? The server names the page that did it last. Comparing the
 * answers is not enough: one that was emptied, or given again, on the other device looks as if nobody had been there, and
 * a change whose confirmation was lost looks like somebody else's. undefined: a draft or an answer without a name.
 */
function untouched(attempt, draft, id) {
  const now = attempt.written_by;
  if (!now || !draft?.page || !draft.seen) return undefined;
  if (!(id in now)) return true;
  return now[id] ? now[id] === draft.page || now[id] === draft.seen[id] : undefined;
}
/**
 * May a question of an overtaken draft still take what the draft has? Yes when it was changed here without a connection and
 * nobody else touched that question since. Without names: when what the server holds (heldKey) is still what it was changed
 * from; and a draft that does not know what it was changed from only fills in what nobody has answered.
 */
export function draftStillCounts(attempt, draft, id, unsure, heldKey) {
  const alone = untouched(attempt, draft, id);
  if (alone !== undefined) return alone;
  const mine = itemKey(draft?.answers?.[id], unsure);
  const from = confirmedKey(draft?.saved?.[id]);
  return from === undefined ? heldKey === 'null' && !(id in (attempt.written_by ?? {})) && mine !== 'null' : mine !== from && from === heldKey;
}

/**
 * The answers a test page starts with. This device's draft wins for every question where it has something the server does
 * not know, also a cleared one; the others are what the server holds of this attempt (saved_answers: another device went
 * on, or emptied storage). When the test went on somewhere else since: draftStillCounts.
 */
export function startingAnswers(attempt, draft) {
  const out = Object.fromEntries((attempt.saved_answers ?? []).map((a) => [a.question_id, a.response]));
  if (isOvertaken(attempt, draft)) {
    const held = savedAtStart(attempt);
    for (const [id, v] of Object.entries(draft?.answers ?? {})) if (draftStillCounts(attempt, draft, id, false, held[id] ?? 'null')) out[id] = v ?? undefined;
    return out;
  }
  for (const [id, v] of Object.entries(draft?.answers ?? {})) if (!(id in out && nothingNew(draft, id))) out[id] = v ?? undefined;
  return out;
}

/** Last submit result per attempt, so a 409 (already submitted) can still show results. */
export const readCachedResult = (attemptId) => readJson(resultKey(attemptId));
export const cacheResult = (attemptId, result) => writeJson(resultKey(attemptId), result);
