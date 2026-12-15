// Server side of the SQL task: runs a query in a worker_thread with a hard timeout (terminate()).
import { Worker } from 'node:worker_threads';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { checkQuery, MAX_RESULT_ROWS, gradeResult } from './logic/sqlTask.js';

export const SQL_TIMEOUT_MS = 2000;
const require = createRequire(import.meta.url);

// test-suite B30: a whole class handing in at once started one worker per SQL answer, each compiling
// the sql.js engine (~30-50 MB each). 30 students meant over a gigabyte and several seconds per hand-in.
// Now the engine is compiled once and shared, and at most SQL_WORKERS queries run at a time; the
// others wait their turn (the time limit starts when a query starts, not while it waits).
const SQL_WORKERS = Math.max(1, Number(process.env.SQL_WORKERS) || 4);
let wasm = null; // Promise<WebAssembly.Module>
const engine = () => (wasm ??= WebAssembly.compile(fs.readFileSync(path.join(path.dirname(require.resolve('sql.js/dist/sql-wasm.js')), 'sql-wasm.wasm'))));
let running = 0;
const waiting = [];
async function slot() {
  if (running < SQL_WORKERS) { running += 1; return; }
  await new Promise((r) => waiting.push(r)); // running is handed over, not decremented
}
function release() { const next = waiting.shift(); if (next) next(); else running -= 1; }

export async function runQuery(schema, sql, opts = {}) {
  const problem = checkQuery(sql);
  if (problem) return { error: problem };
  await slot();
  try { return await runInWorker(schema, sql, opts, await engine()); } finally { release(); }
}

function runInWorker(schema, sql, { timeoutMs = SQL_TIMEOUT_MS } = {}, module) {
  return new Promise((resolve) => {
    const worker = new Worker(new URL('./sqlWorker.js', import.meta.url), { workerData: { schema, sql: String(sql).trim().replace(/;+\s*$/, ''), maxRows: MAX_RESULT_ROWS, module } });
    let done = false;
    const finish = (v) => { if (done) return; done = true; clearTimeout(timer); worker.terminate().catch(() => {}).finally(() => resolve(v)); }; // the slot frees once the worker is gone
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
