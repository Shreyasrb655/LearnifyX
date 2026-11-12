// Lesson-flow progress, kept per topic in localStorage under learnifyx.lessonflow.<topicId>:
// furthest_index runs 0..stepCount, where stepCount means the end screen was reached.
//   { furthest_index, completed_step_ids: [], checkpoints: { [stepId]: { status: 'correct'|'needs_review', value } },
//     predictions: { [stepId]: { value, correct } } }
// checkpoints also holds token_assembly results (value = the token in each blank).
// Storage can be blocked (private mode, previews), so every access is guarded and the flow still
// works in memory without it.

export const storageKey = (topicId) => `learnifyx.lessonflow.${topicId}`;

export const emptyProgress = () => ({ furthest_index: 0, completed_step_ids: [], checkpoints: {}, predictions: {} });

/** Coerces whatever was stored into a valid progress object for a flow of `stepCount` steps. */
export function sanitizeProgress(raw, stepCount) {
  const p = emptyProgress();
  if (!raw || typeof raw !== 'object') return p;
  const max = Math.max(0, stepCount);
  const f = Number(raw.furthest_index);
  p.furthest_index = Number.isInteger(f) ? Math.min(Math.max(f, 0), max) : 0;
  if (Array.isArray(raw.completed_step_ids)) p.completed_step_ids = raw.completed_step_ids.filter((id) => typeof id === 'string');
  if (raw.checkpoints && typeof raw.checkpoints === 'object' && !Array.isArray(raw.checkpoints)) {
    for (const [id, c] of Object.entries(raw.checkpoints)) {
      if (c && (c.status === 'correct' || c.status === 'needs_review')) p.checkpoints[id] = { status: c.status, value: c.value };
    }
  }
  if (raw.predictions && typeof raw.predictions === 'object' && !Array.isArray(raw.predictions)) {
    for (const [id, c] of Object.entries(raw.predictions)) {
      if (c && typeof c.correct === 'boolean') p.predictions[id] = { value: c.value, correct: c.correct };
    }
  }
  return p;
}

export function loadProgress(topicId, stepCount) {
  try {
    const raw = window.localStorage.getItem(storageKey(topicId));
    return sanitizeProgress(raw ? JSON.parse(raw) : null, stepCount);
  } catch {
    return emptyProgress();
  }
}

export function saveProgress(topicId, progress) {
  try {
    window.localStorage.setItem(storageKey(topicId), JSON.stringify(progress));
  } catch {
    // Storage blocked or full: progress lives for this visit only.
  }
}
