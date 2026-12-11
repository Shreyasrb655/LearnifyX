// Server side of the SQL task: runs a query in a worker_thread with a hard timeout (terminate()).
import { Worker } from 'node:worker_threads';
import { checkQuery, MAX_RESULT_ROWS, gradeResult } from './logic/sqlTask.js';

export const SQL_TIMEOUT_MS = 2000;

export function runQuery(schema, sql, { timeoutMs = SQL_TIMEOUT_MS } = {}) {
  const problem = checkQuery(sql);
  if (problem) return Promise.resolve({ error: problem });
  return new Promise((resolve) => {
    const worker = new Worker(new URL('./sqlWorker.js', import.meta.url), { workerData: { schema, sql: String(sql).trim().replace(/;+\s*$/, ''), maxRows: MAX_RESULT_ROWS } });
    let done = false;
    const finish = (v) => { if (done) return; done = true; clearTimeout(timer); worker.terminate().catch(() => {}); resolve(v); };
    const timer = setTimeout(() => finish({ error: 'The query took too long.' }), timeoutMs);
    worker.once('message', finish);
    worker.once('error', (e) => finish({ error: String(e.message).slice(0, 200) }));
    worker.once('exit', () => finish({ error: 'The query could not be run.' }));
  });
}

export async function gradeSql(spec, key, response) {
  if (typeof response?.sql !== 'string') return gradeResult(key, { error: 'No query.' });
  const got = await runQuery(spec.schema, response.sql);
  return gradeResult(key, got);
}
