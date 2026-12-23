// Server side of the SQL task: runs a query in a worker_thread with hard limits (terminate()).
import { Worker } from 'node:worker_threads';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { ApiError } from '../utils/ApiError.js';
import { checkQuery, MAX_RESULT_ROWS, gradeResult } from './logic/sqlTask.js';

/** The student's query: from the moment it is handed to an engine that is already running. */
export const SQL_TIMEOUT_MS = 2000;
/** Starting the worker, its engine and the sample database: the server's work, never the student's mistake. */
export const SQL_START_TIMEOUT_MS = 10000;
/**
 * Waiting, starting and running for every SQL answer of one hand-in together. The student's page gives up
 * after 25 s (frontend/src/services/api.js), so the server must have answered before.
 */
export const SQL_HAND_IN_MS = 20000;

const require = createRequire(import.meta.url);

/**
 * The server could not find out whether an SQL answer is right: no worker in time, an engine that did not
 * start, a crash. Never a mark: whoever asked must save no score and try again later.
 */
export function sqlUnavailable(why) {
  console.warn(`[sql] an answer could not be checked: ${why}`); // never the query or the student
  const err = new ApiError(503, "We couldn't finish checking your answer. Please try again.");
  err.code = 'SQL_GRADING_UNAVAILABLE';
  return err;
}
export const isSqlUnavailable = (err) => err?.code === 'SQL_GRADING_UNAVAILABLE';

// test-suite B30: a whole class handing in at once started one worker per SQL answer, each compiling
// the sql.js engine (~30-50 MB each). 30 students meant over a gigabyte and several seconds per hand-in.
// Now the engine is compiled once and shared, and at most SQL_WORKERS queries run at a time; the
// others wait their turn (the time limit starts when a query starts, not while it waits).
const SQL_WORKERS = Math.max(1, Number(process.env.SQL_WORKERS) || 4);
let wasm = null; // Promise<WebAssembly.Module>
async function engine() {
  try {
    return await (wasm ??= WebAssembly.compile(fs.readFileSync(path.join(path.dirname(require.resolve('sql.js/dist/sql-wasm.js')), 'sql-wasm.wasm'))));
  } catch (err) {
    wasm = null; // one failure must not fail every later answer
    throw sqlUnavailable(`the engine did not load (${err.message})`);
  }
}

let running = 0;
const waiting = [];
function slot(deadline) {
  if (running < SQL_WORKERS) { running += 1; return Promise.resolve(); }
  return new Promise((resolve, reject) => {
    const place = { go: () => { clearTimeout(timer); resolve(); } }; // running is handed over, not decremented
    const timer = deadline === Infinity ? undefined : setTimeout(() => {
      waiting.splice(waiting.indexOf(place), 1); // gives its place up, so nobody hands it a slot
      reject(sqlUnavailable('no free worker in time'));
    }, Math.max(0, deadline - Date.now()));
    waiting.push(place);
  });
}
function release() { const next = waiting.shift(); if (next) next.go(); else running -= 1; }

/**
 * Runs one query on a fresh sample database. { columns, rows }, or { error } when the query was refused,
 * failed or ran out of its own time. An { error } with `unclear` ('time' or 'crash') may also be the server's
 * doing: gradeSql finds out. Throws sqlUnavailable when the query could not even be started.
 * deadline: the moment (ms) by which all of it, waiting included, must be over.
 */
export async function runQuery(schema, sql, { timeoutMs = SQL_TIMEOUT_MS, startMs = SQL_START_TIMEOUT_MS, deadline = Infinity } = {}) {
  const problem = checkQuery(sql);
  if (problem) return { error: problem };
  if (deadline <= Date.now()) throw sqlUnavailable('no time left');
  await slot(deadline);
  try { return await runInWorker(schema, sql, { timeoutMs, startMs, deadline }, await engine()); } finally { release(); }
}

function runInWorker(schema, sql, { timeoutMs, startMs, deadline }, module) {
  return new Promise((resolve, reject) => {
    let worker;
    try {
      worker = new Worker(new URL('./sqlWorker.js', import.meta.url), { workerData: { schema, maxRows: MAX_RESULT_ROWS, module } });
    } catch (err) { reject(sqlUnavailable(`no worker (${err.message})`)); return; }
    let handedOver = false; let done = false; let timer; let last;
    const end = (settle, value) => {
      if (done) return;
      done = true;
      clearTimeout(timer); clearTimeout(last);
      worker.terminate().catch(() => {}).finally(() => settle(value)); // the slot frees once the worker is gone
    };
    const failed = (why) => { if (!done) end(reject, sqlUnavailable(why)); };
    // Two clocks: the engine's start, then the query. A slow start used to be read as a slow query.
    timer = setTimeout(() => failed(`the engine did not start within ${startMs} ms`), startMs);
    if (deadline !== Infinity) last = setTimeout(() => failed('out of time'), Math.max(0, deadline - Date.now()));
    worker.on('message', (m) => {
      if (done) return;
      if (!m.ready) { end(resolve, m.result); return; }
      clearTimeout(timer);
      handedOver = true;
      // A result that already arrived while this thread was busy is read first (setImmediate).
      timer = setTimeout(() => setImmediate(() => end(resolve, { error: 'The query took too long.', unclear: 'time' })), timeoutMs);
      worker.postMessage({ sql: String(sql).trim().replace(/;+\s*$/, '') });
    });
    const gone = (why) => { if (handedOver) end(resolve, { error: 'The query could not be run.', unclear: 'crash' }); else failed(why); };
    worker.once('error', (err) => gone(`the worker failed (${String(err?.message).slice(0, 120)})`));
    worker.once('exit', (code) => gone(`the worker stopped (exit ${code})`));
  });
}

/**
 * Grades an SQL answer by running it. When its run ended without a clear reason (out of time, or the worker
 * died), the task's own query is run once on the same server. If that one is not done well inside the limit, the
 * server is to blame and nobody gets a mark. If it is, the student's query gets one second try, and that one
 * decides: only a query that fails twice in the same way is to blame itself, and marked 0 as always.
 */
export async function gradeSql(spec, key, response, options = {}) {
  if (typeof response?.sql !== 'string') return gradeResult(key, { error: 'No query.' });
  const first = await runQuery(spec.schema, response.sql, options);
  if (!first.unclear) return gradeResult(key, first);
  const control = await runQuery(spec.schema, key.sql, { ...options, timeoutMs: (options.timeoutMs ?? SQL_TIMEOUT_MS) / 2 });
  if (control.error) throw sqlUnavailable(`the task's own query also failed (${control.unclear ?? 'error'})`);
  const second = await runQuery(spec.schema, response.sql, options);
  if (second.unclear && second.unclear !== first.unclear) throw sqlUnavailable(`two tries failed in different ways (${first.unclear}, ${second.unclear})`);
  return gradeResult(key, second);
}
