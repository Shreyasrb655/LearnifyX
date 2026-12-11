// final-pass B5: the SQL task's query runs in this Web Worker, not on the page, so a query that never
// ends (a CTE that refers to itself, a huge cross join) can be stopped: SqlTask terminates the worker
// after a timeout, like the server does. A fresh in-memory database per run, rows read one at a time.
import initSqlJs from 'sql.js';
import wasmUrl from 'sql.js/dist/sql-wasm.wasm?url';

let sqlPromise = null;
self.onmessage = async ({ data: { schema, sql, maxRows } }) => {
  try {
    sqlPromise ??= initSqlJs({ locateFile: () => wasmUrl });
    const SQL = await sqlPromise;
    self.postMessage({ started: true }); // the page starts the query's timeout now, not while the engine downloads
    const db = new SQL.Database();
    try {
      db.run(schema);
      const stmt = db.prepare(sql);
      const columns = stmt.getColumnNames();
      const rows = [];
      while (stmt.step()) {
        if (rows.length === maxRows) { stmt.free(); self.postMessage({ error: `The query returns more than ${maxRows} rows.` }); return; }
        rows.push(stmt.get());
      }
      stmt.free();
      self.postMessage({ columns, rows });
    } finally { db.close(); }
  } catch (e) {
    if (!(await sqlPromise?.catch(() => null))) sqlPromise = null; // engine failed to load: try again next run
    self.postMessage({ error: String(e?.message ?? e).slice(0, 200) });
  }
};
