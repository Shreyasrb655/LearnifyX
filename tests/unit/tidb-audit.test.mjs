// backend/scripts/tidb_audit.mjs: SQL that works on the laptop's MariaDB and fails on TiDB is found here,
// not in the GitHub run (run 13: a bracket after INTERVAL, in a test).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { BACKEND } from '../lib/env.mjs';

const audit = (...args) => {
  const r = spawnSync(process.execPath, ['scripts/tidb_audit.mjs', ...args], { cwd: BACKEND, encoding: 'utf8' });
  return { code: r.status, out: r.stdout + r.stderr };
};
const I = 'INTERVAL'; // kept apart from the bracket, so this file is not flagged itself

function auditOf(name, text) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tidb-audit-'));
  try { fs.writeFileSync(path.join(dir, name), text); return audit(`--root=${dir}`); } finally { fs.rmSync(dir, { recursive: true, force: true }); }
}

test('every INTERVAL followed by a bracket is an error', () => {
  for (const [name, text] of [
    ['a.mjs', `db.execute("UPDATE t SET a = NOW() - ${I} (b - 15) SECOND WHERE id = ?", [1]);`],
    ['b.mjs', `db.execute('UPDATE t SET a = NOW() - ${I}(b) SECOND');`],
    ['c.js', `const q = \`SELECT 1 FROM t WHERE a > NOW() - ${I}\n    (b * 60) SECOND\`;`],
    ['d.mjs', `const part = ' AND a > NOW() - ${I.toLowerCase()} (? * 60) SECOND';`], // a piece that does not start with a SQL word
    ['e.py', `cur.execute("""SELECT 1 FROM t\n  WHERE a > NOW() - ${I} (b) DAY""")`],
  ]) {
    const { code, out } = auditOf(name, text);
    assert.equal(code, 1, `${name}: ${out}`); assert.match(out, /ERROR interval-bracket/, name);
  }
});

test('a plain INTERVAL and a comment are fine; the exception marker does not work outside tests/', () => {
  for (const text of [`db.execute('SELECT 1 FROM t WHERE a > NOW() - ${I} 30 DAY');`, `// the old shape was ${I} (a + b) SECOND`]) {
    const { code, out } = auditOf('a.mjs', text);
    assert.equal(code, 0, out);
  }
  const { code } = auditOf('a.mjs', `// tidb-audit: allow interval-bracket (try)\ndb.execute('SELECT NOW() - ${I} (1) DAY');`);
  assert.equal(code, 1);
});

test('a time from JavaScript in a *_at column nobody has checked is an error', () => {
  for (const text of [
    "db.execute('INSERT INTO t (a, done_at) VALUES (?, ?)', [1, new Date()]);",
    "db.execute(`INSERT INTO t (a, done_at, b)\n  VALUES (COALESCE(?, 1), ?, NOW())`, [1, now]);",
    "db.query('INSERT INTO t (a, done_at) VALUES ?', [rows]);",
    "db.execute('UPDATE t SET a = ?, done_at = ? WHERE id = ?', [1, now, 2]);",
    "db.execute('INSERT INTO t (a) VALUES (?) ON DUPLICATE KEY UPDATE done_at = ?', [1, now]);",
  ]) {
    const { code, out } = auditOf('a.js', text);
    assert.equal(code, 1, text); assert.match(out, /ERROR time-from-js/, text);
  }
});

test('no false alarm: NOW(), NULL, a time that is only read, other columns and the checked ones', () => {
  for (const text of [
    "db.execute('INSERT INTO t (a, done_at) VALUES (?, NOW())', [1]);",
    "db.execute('INSERT INTO t (done_at, a) VALUES (FROM_UNIXTIME(?), ?)', [1, 2]);",
    "db.execute('UPDATE t SET a = ?, done_at = NOW() WHERE done_at < ?', [1, now]);",
    "db.execute('SELECT a FROM t WHERE done_at >= ?', [now]);",
    "db.execute('DELETE FROM t WHERE done_at < ?', [now]);",
    "db.execute('INSERT INTO t (a, answered_at) VALUES (?, ?)', [1, secondsDown()]);",
  ]) {
    const { code, out } = auditOf('a.js', text);
    assert.equal(code, 0, `${text}\n${out}`);
  }
});

test('the whole project passes the audit, tests included', () => {
  const { code, out } = audit();
  assert.match(out, /TiDB audit \(\d+ files in src, scripts, ml-service\/app, tests\): 0 error\(s\), 0 warning\(s\)/, out);
  assert.equal(code, 0);
});
