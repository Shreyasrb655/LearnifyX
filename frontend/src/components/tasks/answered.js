import { answered as agent } from './logic/agentRun.js';
import { answered as search } from './logic/searchOrder.js';
import { answered as sql } from './logic/sqlTask.js';
import { answered as norm } from './logic/normalise.js';

const BY_KIND = { agent_run: agent, search_order: search, sql_query: sql, normalise: norm };

/** True once the student has done at least one real action on the task (same rule as the server). */
export function taskAnswered(response) {
  return Boolean(response && typeof response === 'object' && BY_KIND[response.task]?.(response));
}
