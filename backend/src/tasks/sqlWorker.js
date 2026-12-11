// worker_thread: runs ONE query on a fresh in-memory sql.js database. The parent terminates it on timeout.
import { parentPort, workerData } from 'node:worker_threads';
import { createRequire } from 'node:module';
import path from 'node:path';
const require = createRequire(import.meta.url);
const initSqlJs = require('sql.js');
const dist = path.dirname(require.resolve('sql.js/dist/sql-wasm.js'));
const { schema, sql, maxRows } = workerData;
try {
  const SQL = await initSqlJs({ locateFile: (f) => path.join(dist, f) });
  const db = new SQL.Database();
  db.run(schema);
  const res = db.exec(sql);
  const first = res[0];
  const rows = first ? first.values : [];
  if (rows.length > maxRows) parentPort.postMessage({ error: `The query returns more than ${maxRows} rows.` });
  else parentPort.postMessage({ columns: first ? first.columns.length : 0, rows });
  db.close();
} catch (err) {
  parentPort.postMessage({ error: String(err.message || err).slice(0, 200) });
}
