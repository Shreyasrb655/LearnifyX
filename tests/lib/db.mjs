// Builds the test database from nothing: schema.sql, every migration in order, then the fixtures.
import fs from 'node:fs';
import path from 'node:path';
import { ROOT, DB_NAME, TEST_TIMEZONE, TIDB_SQL_MODE, backendRequire, dbTarget, guardDbName } from './env.mjs';

const mysql = backendRequire('mysql2/promise');
export const MIGRATIONS_DIR = path.join(ROOT, 'database/migrations');

/** Numbered files first, then the tidb_* files (the form production applied), each in number order. */
export function migrationFiles() {
  const all = fs.readdirSync(MIGRATIONS_DIR).filter((f) => f.endsWith('.sql'));
  const num = (f) => Number(/(\d+)/.exec(f)[1]);
  const numbered = all.filter((f) => /^\d/.test(f)).sort((a, b) => num(a) - num(b) || a.localeCompare(b));
  const tidb = all.filter((f) => f.startsWith('tidb_')).sort((a, b) => num(a) - num(b));
  const other = all.filter((f) => !numbered.includes(f) && !tidb.includes(f));
  if (other.length) throw new Error(`Migration files with an unexpected name: ${other.join(', ')}`);
  return [...numbered, ...tidb];
}

/** Splits SQL into statements: quotes and comments respected. */
export function splitSql(text) {
  const out = []; let cur = ''; let q = null;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) {
      cur += c;
      if (c === '\\' && q !== '`') cur += text[++i] ?? '';
      else if (c === q) { if (text[i + 1] === q) cur += text[++i]; else q = null; }
    } else if (c === "'" || c === '"' || c === '`') { q = c; cur += c; }
    else if (c === '-' && text[i + 1] === '-' && /\s|$/.test(text[i + 2] ?? '')) { while (i < text.length && text[i] !== '\n') i++; cur += '\n'; }
    else if (c === '/' && text[i + 1] === '*') { i = text.indexOf('*/', i + 2) + 1; cur += ' '; }
    else if (c === ';') { if (cur.trim()) out.push(cur.trim()); cur = ''; }
    else cur += c;
  }
  if (cur.trim()) out.push(cur.trim());
  return out;
}

/** Top-level comma split (parentheses and quotes respected). */
export function splitTop(text) {
  const out = []; let cur = ''; let depth = 0; let q = null;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) { cur += c; if (c === q) { if (text[i + 1] === q) cur += text[++i]; else q = null; } continue; }
    if (c === "'" || c === '"' || c === '`') q = c;
    if (c === '(') depth++;
    if (c === ')') depth--;
    if (c === ',' && !depth) { out.push(cur.trim()); cur = ''; } else cur += c;
  }
  if (cur.trim()) out.push(cur.trim());
  return out;
}

/**
 * One migration statement -> the statements to run on this server.
 * Both servers: "USE learnifyx_db" and "CREATE DATABASE" are dropped (the files name the real database).
 * TiDB only (MariaDB syntax TiDB does not have):
 *  - an ALTER TABLE with several changes becomes one ALTER per change (AFTER a column added in the same statement);
 *  - ADD [UNIQUE] INDEX IF NOT EXISTS becomes CREATE [UNIQUE] INDEX IF NOT EXISTS;
 *  - the CHECK-constraint swaps (DROP CONSTRAINT IF EXISTS / ADD CONSTRAINT chk_*) are skipped, as deploy.ps1 does:
 *    TiDB parses CHECK constraints but does not enforce them by default.
 */
export function translate(sql, target) {
  if (/^USE\s+/i.test(sql) || /^CREATE\s+DATABASE/i.test(sql)) return [];
  if (target !== 'tidb') return [sql];
  const m = /^ALTER\s+TABLE\s+(\S+)\s+([\s\S]+)$/i.exec(sql);
  if (!m) return [sql];
  const [, table, body] = m;
  return splitTop(body).flatMap((part) => {
    if (/^DROP\s+CONSTRAINT\s+IF\s+EXISTS\s+chk_/i.test(part) || /^ADD\s+CONSTRAINT\s+chk_/i.test(part)) return [];
    const idx = /^ADD\s+(UNIQUE\s+)?(?:INDEX|KEY)\s+IF\s+NOT\s+EXISTS\s+(\S+)\s*(\([\s\S]+\))$/i.exec(part);
    if (idx) return [`CREATE ${idx[1] ? 'UNIQUE ' : ''}INDEX IF NOT EXISTS ${idx[2]} ON ${table} ${idx[3]}`];
    return [`ALTER TABLE ${table} ${part}`];
  });
}

export async function connect({ target, name = DB_NAME, create = false } = {}) {
  const db = typeof target === 'object' ? target : dbTarget(target);
  guardDbName(name);
  const opts = { host: db.host, port: db.port, user: db.user, password: db.password, timezone: TEST_TIMEZONE, connectTimeout: 15000 };
  if (create) {
    const c = await mysql.createConnection(opts);
    await c.query(`DROP DATABASE IF EXISTS \`${name}\``);
    await c.query(`CREATE DATABASE \`${name}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`);
    await c.end();
  }
  const conn = await mysql.createConnection({ ...opts, database: name });
  await conn.query('SET time_zone = ?', [TEST_TIMEZONE]);
  if (db.target === 'local') await conn.query('SET SESSION sql_mode = ?', [TIDB_SQL_MODE]);
  const [[row]] = await conn.query('SELECT DATABASE() AS db');
  guardDbName(row.db);
  return conn;
}

export function pool({ target, name = DB_NAME, size = 4 } = {}) {
  const db = typeof target === 'object' ? target : dbTarget(target);
  const p = mysql.createPool({ host: db.host, port: db.port, user: db.user, password: db.password, database: guardDbName(name), timezone: TEST_TIMEZONE, connectionLimit: size });
  p.pool.on('connection', (c) => { c.query('SET time_zone = ?', [TEST_TIMEZONE]); });
  return p;
}

export async function runFile(conn, file, target) {
  const full = path.isAbsolute(file) ? file : path.join(MIGRATIONS_DIR, file);
  let n = 0;
  for (const raw of splitSql(fs.readFileSync(full, 'utf8'))) {
    for (const sql of translate(raw, target)) {
      try { await conn.query(sql); n += 1; } catch (err) {
        err.message = `${path.basename(full)}: ${err.message}\n  ${sql.replace(/\s+/g, ' ').slice(0, 300)}`;
        throw err;
      }
    }
  }
  return n;
}

/** schema.sql + every migration on a new, empty database. */
export async function migrateFromEmpty({ target, name = DB_NAME, log = () => {} } = {}) {
  const db = typeof target === 'object' ? target : dbTarget(target);
  const conn = await connect({ target: db, name, create: true });
  try {
    for (const f of [path.join(ROOT, 'database/schema.sql'), ...migrationFiles()]) log(`${path.basename(f)}: ${await runFile(conn, f, db.target)} statements`);
  } finally { await conn.end(); }
}

/** Table -> columns/indexes, for comparing two databases. */
export async function describeSchema(conn) {
  const [cols] = await conn.query(`SELECT TABLE_NAME t, COLUMN_NAME c, COLUMN_TYPE ty, IS_NULLABLE n, EXTRA e FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() ORDER BY TABLE_NAME, COLUMN_NAME`);
  const [idx] = await conn.query(`SELECT TABLE_NAME t, INDEX_NAME i, NON_UNIQUE u, GROUP_CONCAT(COLUMN_NAME ORDER BY SEQ_IN_INDEX) cols FROM information_schema.STATISTICS WHERE TABLE_SCHEMA = DATABASE() GROUP BY TABLE_NAME, INDEX_NAME, NON_UNIQUE ORDER BY TABLE_NAME, INDEX_NAME`);
  return { cols: cols.map((r) => `${r.t}.${r.c} ${r.ty} ${r.n} ${r.e}`), idx: idx.map((r) => `${r.t}.${r.i} u${r.u} ${r.cols}`) };
}
