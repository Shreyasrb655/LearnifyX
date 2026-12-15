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
