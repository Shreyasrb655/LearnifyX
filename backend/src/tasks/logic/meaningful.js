// Phase 1A: what counts as a real attempt in the onboarding evaluation, decided from the question the
// server served (its type, task spec and allowed values), never from correctness. Pure and shared: the
// frontend copy is made by scripts/sync_task_logic.mjs, and the copies must stay identical.
// Topic and class tests keep the older "answered" rule (one real action).
import { meaningful as agentRun } from './agentRun.js';
import { meaningful as searchOrder } from './searchOrder.js';
import { meaningful as sqlQuery } from './sqlTask.js';
import { meaningful as normalise } from './normalise.js';

/** Share of the served evaluation items that must be real attempts (the gate). */
export const EVAL_MIN_ANSWERED = 0.6;
/** Real attempts needed out of `total` served items (11 -> 7). */
export const neededAnswers = (total) => Math.ceil(total * EVAL_MIN_ANSWERED - 1e-9);

const TASKS = { agent_run: agentRun, search_order: searchOrder, sql_query: sqlQuery, normalise };

const parse = (v) => (typeof v === 'string' ? JSON.parse(v) : v ?? null);

/** Older rule ("something was entered"), used for any format this file does not know. */
export function basicAnswered(v) {
  if (v === null || v === undefined) return false;
  if (typeof v === 'string') return v.trim() !== '';
  if (Array.isArray(v)) return v.length > 0;
  if (typeof v === 'number') return Number.isFinite(v);
  if (typeof v === 'object' && 'value' in v) return basicAnswered(v.value);
  if (typeof v === 'object') return Object.keys(v).length > 0;
  return true;
}

/** Tap rows: a non-empty selection of real row keys of the table to tap. A wrong selection counts. */
function tapRows(response, presentation, options) {
  const table = (presentation?.tables ?? []).find((t) => t.name === presentation?.tap_table);
  const keys = new Set((table ? table.rows : options ?? []).map((r) => r.key).filter((k) => k != null));
  return Array.isArray(response) && response.length > 0 && response.every((k) => typeof k === 'string' && keys.has(k));
}

/** Slider: a number inside the configured range, on its step. 0 and the starting position count. */
function slider(response, presentation) {
  const v = response !== null && typeof response === 'object' && !Array.isArray(response) ? response.value : response;
  const { min, max, step } = presentation?.slider ?? {};
  if (typeof v !== 'number' || !Number.isFinite(v) || ![min, max].every(Number.isFinite)) return false;
  if (v < min - 1e-9 || v > max + 1e-9) return false;
  if (!(Number(step) > 0)) return true;
  const n = (v - min) / step;
  return Math.abs(n - Math.round(n)) < 1e-6;
}

/**
 * True when `response` is a real attempt at `question` ({ qtype, presentation, options }, as served).
 * The four solver tasks and the two visual formats of the current bank have their own rule; any other
 * format falls back to basicAnswered.
 */
export function meaningfulAnswer(question, response) {
  const presentation = parse(question?.presentation);
  const options = parse(question?.options);
  if (question?.qtype === 'task') {
    const { task, ...spec } = presentation ?? {};
    const rule = TASKS[task];
    return Boolean(rule && response && typeof response === 'object' && response.task === task && rule(response, spec));
  }
  if (presentation?.kind === 'tap_rows' || presentation?.kind === 'join_pick') return tapRows(response, presentation, options);
  if (presentation?.kind === 'having_slider') return slider(response, presentation);
  return basicAnswered(response);
}
