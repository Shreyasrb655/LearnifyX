// worker_thread: runs ONE query on a fresh in-memory sql.js database. The parent terminates it on timeout.
import { parentPort, workerData } from 'node:worker_threads';
import { createRequire } from 'node:module';
import path from 'node:path';
const require = createRequire(import.meta.url);
const initSqlJs = require('sql.js');
const dist = path.dirname(require.resolve('sql.js/dist/sql-wasm.js'));
const { schema, sql, maxRows, module } = workerData;
try {
  // The parent compiles the engine once and hands it over; this only instantiates it.
  const SQL = await initSqlJs(module
    ? { instantiateWasm: (imports, done) => { WebAssembly.instantiate(module, imports).then((i) => done(i, module)); return {}; } }
    : { locateFile: (f) => path.join(dist, f) });
  const db = new SQL.Database();
  db.run(schema);
  // One query like SELECT hex(zeroblob(400000000)) took over 1 GB, more than the hosted server has.
  db.run('PRAGMA hard_heap_limit = 33554432');
  // final-pass B5: rows are read one at a time and reading stops past maxRows, so a huge cross join
  // never builds millions of rows in memory before the timeout.
  const stmt = db.prepare(sql);
  const columns = stmt.getColumnNames().length;
  const rows = [];
  let tooMany = false;
  while (stmt.step()) {
    if (rows.length === maxRows) { tooMany = true; break; }
    rows.push(stmt.get());
  }
  stmt.free();
  if (tooMany) parentPort.postMessage({ error: `The query returns more than ${maxRows} rows.` });
  else parentPort.postMessage({ columns: rows.length ? columns : 0, rows }); // 0 for no rows, as db.exec gave (keys rely on it)
  db.close();
} catch (err) {
  parentPort.postMessage({ error: String(err.message || err).slice(0, 200) });
}
