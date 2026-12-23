// Interactive tasks: one registry for the four kinds. qtype 'task' questions store the public spec in
// `presentation` ({ task: kind, ...spec }) and the solver-computed key in `correct`.
import * as agentRun from './logic/agentRun.js';
import * as searchOrder from './logic/searchOrder.js';
import * as normalise from './logic/normalise.js';
import * as sqlTask from './logic/sqlTask.js';
import { runQuery, gradeSql } from './sqlRunner.js';

export const TASK_KINDS = ['agent_run', 'search_order', 'sql_query', 'normalise'];
const sync = { agent_run: agentRun, search_order: searchOrder, normalise };

/** The spec a question stores in `presentation`: the public part + its kind. */
export const toPresentation = (kind, spec) => ({ task: kind, ...spec });
export const specOf = (presentation) => { const { task, ...spec } = presentation ?? {}; return { kind: task, spec }; };

/** Computes the answer key with the solver of the kind. `entry.reference` is the SQL reference query. */
export async function computeKey(kind, spec, entry = {}) {
  if (kind === 'sql_query') {
    const got = await runQuery(spec.schema, entry.reference);
    if (got.error) throw new Error(`sql reference failed: ${got.error}`);
    return { sql: entry.reference, columns: got.columns, rows: got.rows, ordered: Boolean(spec.ordered) };
  }
  return sync[kind].solve(spec);
}

/**
 * Grades a response (shape: { task: kind, ... }) -> { is_correct, partial_score, rubric }. Deterministic.
 * An SQL answer is run (options: see runQuery) and throws SQL_GRADING_UNAVAILABLE when the server cannot check it.
 */
export async function gradeTask(presentation, key, response, options = {}) {
  const { kind, spec } = specOf(presentation);
  if (!response || response.task !== kind) return { is_correct: false, partial_score: 0, rubric: { steps: [], first_mistake: 1, counted: 0, of: 0 } };
  if (kind === 'sql_query') return gradeSql(spec, key, response, options);
  return sync[kind].grade(spec, key, response);
}

// A Map: the kind comes from the request, and an object would also "know" a kind called "constructor".
const ANSWERED = new Map([['agent_run', agentRun.answered], ['search_order', searchOrder.answered], ['sql_query', sqlTask.answered], ['normalise', normalise.answered]]);

/** "Answered" = at least one real action on the task (a default or untouched state is not). */
export function taskAnswered(response) {
  if (!response || typeof response !== 'object') return false;
  return Boolean(ANSWERED.get(response.task)?.(response));
}
