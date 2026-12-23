// worker_thread: runs ONE query on a fresh in-memory sql.js database. It first starts the engine and builds the
// sample database, says { ready }, and only then gets the query. A failure before "ready" ends the worker (the
// server's problem); an error of the query comes back as { result: { error } }. The parent terminates it on timeout.
import { parentPort, workerData } from 'node:worker_threads';
import { createRequire } from 'node:module';
import path from 'node:path';
const require = createRequire(import.meta.url);
const initSqlJs = require('sql.js');
const dist = path.dirname(require.resolve('sql.js/dist/sql-wasm.js'));
const { schema, maxRows, module } = workerData;
// The parent compiles the engine once and hands it over; this only instantiates it.
const SQL = await initSqlJs(module
  ? { instantiateWasm: (imports, done) => { WebAssembly.instantiate(module, imports).then((i) => done(i, module)); return {}; } }
  : { locateFile: (f) => path.join(dist, f) });
const db = new SQL.Database();
db.run(schema);
// One query like SELECT hex(zeroblob(400000000)) took over 1 GB, more than the hosted server has.
db.run('PRAGMA hard_heap_limit = 33554432');
// Sorting, DISTINCT and UNION write to temporary files, which here are memory outside that limit (300 MB in 2 s).
// Kept inside the engine they count, so such a query ends with "out of memory".
db.run('PRAGMA temp_store = 2');
/** 200 rows of this data are a few thousand characters. Rows of megabytes would all be copied to the server. */
const MAX_RESULT_CHARS = 200000;

function run(sql) {
  // final-pass B5: rows are read one at a time and reading stops past maxRows, so a huge cross join
  // never builds millions of rows in memory before the timeout.
  const stmt = db.prepare(sql);
  const columns = stmt.getColumnNames().length;
  const rows = []; let chars = 0;
  while (stmt.step()) {
    if (rows.length === maxRows) return { error: `The query returns more than ${maxRows} rows.` };
    const row = stmt.get();
    for (const cell of row) chars += cell?.length ?? 1;
    if (chars > MAX_RESULT_CHARS) return { error: 'The query returns too much data.' };
    rows.push(row);
  }
  return { columns: rows.length ? columns : 0, rows }; // 0 for no rows, as db.exec gave (keys rely on it)
}

parentPort.once('message', ({ sql }) => {
  let result;
  try { result = run(sql); } catch (err) { result = { error: String(err.message || err).slice(0, 200) }; }
  parentPort.postMessage({ result });
});
parentPort.postMessage({ ready: true });
