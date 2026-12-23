// The SQL task runner under a whole class: many answers at once stay correct and stay small in memory
// (bug 30: one sql.js engine per answer took ~1 GB for 90 answers and crashed the test server).
import './../lib/unit-env.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { runQuery } from '../../backend/src/tasks/sqlRunner.js';

const schema = 'CREATE TABLE t(a INT); INSERT INTO t VALUES (1),(2);';

test('90 SQL answers at once: all right, memory stays under 300 MB', async () => {
  let peak = 0;
  const iv = setInterval(() => { peak = Math.max(peak, process.memoryUsage().rss); }, 10);
  const r = await Promise.all(Array.from({ length: 90 }, (_, i) => runQuery(schema, `SELECT a + ${i} FROM t ORDER BY a`)));
  clearInterval(iv);
  r.forEach((x, i) => assert.deepEqual(x, { columns: 1, rows: [[1 + i], [2 + i]] }));
  assert.ok(peak < 300e6, `peak ${Math.round(peak / 1e6)} MB`);
});

test('the limits still hold with the shared engine: memory cap, time limit, one statement', async () => {
  assert.deepEqual(await runQuery(schema, 'SELECT hex(zeroblob(400000000))'), { error: 'out of memory' });
  const slow = await runQuery(schema, 'SELECT count(*) FROM ' + Array.from({ length: 34 }, (_, i) => 't t' + i).join(', '), { timeoutMs: 300 });
  assert.equal(slow.error, 'The query took too long.');
  assert.ok((await runQuery(schema, 'SELECT 1; DROP TABLE t')).error);
});

// Render's server has 512 MB for everything. Sorting used memory outside the engine's limit (345 MB for one query),
// and rows of megabytes were all copied to the server (775 MB).
test('a query that sorts, joins or returns huge texts ends early and stays small in memory', async () => {
  const eight = `${schema} INSERT INTO t SELECT a FROM t; INSERT INTO t SELECT a FROM t;`;
  for (const [sql, error] of [
    ['WITH n(x) AS (SELECT 1 UNION ALL SELECT x + 1 FROM n LIMIT 100000000) SELECT x, hex(randomblob(500)) AS h FROM n ORDER BY h', 'out of memory'],
    ['WITH n(x, y) AS (SELECT 1, hex(zeroblob(100000)) UNION SELECT x + 1, y || x FROM n) SELECT count(*) FROM n', 'out of memory'],
    ['SELECT hex(zeroblob(1000000)) FROM t p, t q, t r LIMIT 150', 'The query returns too much data.'],
  ]) {
    const base = process.memoryUsage().rss; let peak = 0;
    const iv = setInterval(() => { peak = Math.max(peak, process.memoryUsage().rss); }, 5);
    const r = await runQuery(eight, sql, { timeoutMs: 20000 });
    clearInterval(iv);
    assert.deepEqual(r, { error }, sql);
    assert.ok(peak - base < 150e6, `${Math.round((peak - base) / 1e6)} MB for ${sql}`);
  }
  // 200 rows of ordinary text are nowhere near the limit.
  const all = await runQuery(eight, "SELECT 'a name of ordinary length ' || p.a, q.a, r.a FROM t p, t q, t r LIMIT 200");
  assert.equal(all.rows.length, 200);
});
