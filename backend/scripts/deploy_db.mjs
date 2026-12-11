// Database steps of deploy.ps1. The connection comes from DB_* environment variables (deploy.ps1 sets
// them for TiDB; the password only ever travels in the process environment), falling back to
// backend/.env for anything not set (the local database in a dry run). Nothing secret is printed.
//
//   node scripts/deploy_db.mjs check --expect tidb|local    connection works + it is the right kind of server
//   node scripts/deploy_db.mjs backup <dir>                 every table -> <dir>/<table>.json, counts verified
//   node scripts/deploy_db.mjs migrate <file.sql> [--skip <text>]...
//                                                           runs the file statement by statement
// Exit code 0 = success. Any failure exits 1 with a line starting "FAILED:".
import fs from 'node:fs';
import path from 'node:path';
import dotenv from 'dotenv';
import mysql from 'mysql2/promise';

dotenv.config({ quiet: true }); // never overrides variables deploy.ps1 already set

const [cmd, ...rest] = process.argv.slice(2);
const fail = (msg) => { console.log(`FAILED: ${msg}`); process.exit(1); };
const truthy = (v) => /^(1|true|yes|on)$/i.test(String(v ?? '').trim());

const cfg = {
  host: process.env.DB_HOST || 'localhost',
  port: Number(process.env.DB_PORT || 3306),
  user: process.env.DB_USER || 'root',
  password: process.env.DB_PASSWORD ?? '',
  database: process.env.DB_NAME || 'learnifyx_db',
  ssl: truthy(process.env.DB_SSL) ? { minVersion: 'TLSv1.2', rejectUnauthorized: true } : undefined,
  dateStrings: true, // backups keep values exactly as stored
  connectTimeout: 15000,
};
const where = `${cfg.host}:${cfg.port} as ${cfg.user}, database ${cfg.database}${cfg.ssl ? ' (TLS)' : ''}`;

async function connect() {
  try {
    const conn = await mysql.createConnection(cfg);
    const mode = (process.env.DB_SESSION_SQL_MODE || '').trim();
    if (mode) await conn.query('SET SESSION sql_mode = ?', [mode]);
    return conn;
  } catch (err) {
    // err.message never contains the password (mysql2 says "using password: YES")
    fail(`cannot connect to ${where}: ${err.code ?? ''} ${err.message}`);
  }
}

async function check() {
  const expect = rest[rest.indexOf('--expect') + 1];
  const conn = await connect();
  const [[v]] = await conn.query('SELECT VERSION() AS version, @@SESSION.sql_mode AS mode, DATABASE() AS db');
  const [[t]] = await conn.query("SELECT COUNT(*) AS n FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE() AND TABLE_TYPE = 'BASE TABLE'");
  await conn.end();
  console.log(`connected: ${where}`);
  console.log(`server: ${v.version}`);
  console.log(`sql_mode: ${v.mode}`);
  console.log(`tables: ${t.n}`);
  const isTidb = /tidb/i.test(v.version);
  if (expect === 'tidb' && !isTidb) fail(`expected TiDB but the server is "${v.version}"`);
  if (expect === 'local') {
    if (isTidb) fail('the dry run must use the local database, but this is TiDB');
    if (!['localhost', '127.0.0.1', '::1'].includes(cfg.host)) fail(`the dry run must use the local database, but DB_HOST is ${cfg.host}`);
  }
  if (!Number(t.n)) fail(`database ${cfg.database} has no tables`);
  console.log('OK: connection works');
}

async function backup() {
  const dir = rest[0];
  if (!dir) fail('usage: backup <dir>');
  if (fs.existsSync(dir) && fs.readdirSync(dir).length) fail(`${dir} already exists and is not empty`);
  fs.mkdirSync(dir, { recursive: true });
  const conn = await connect();
  const started = new Date().toISOString();
  // One snapshot for every table, so each export and its COUNT(*) see the same rows.
  await conn.query('START TRANSACTION WITH CONSISTENT SNAPSHOT');
  const [tables] = await conn.query(
    "SELECT TABLE_NAME AS name FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE() AND TABLE_TYPE = 'BASE TABLE' ORDER BY TABLE_NAME");
  const counts = {};
  let bad = 0;
  for (const { name } of tables) {
    try {
      const [rows] = await conn.query(`SELECT * FROM \`${name}\``);
      const [[c]] = await conn.query(`SELECT COUNT(*) AS n FROM \`${name}\``);
      const file = path.join(dir, `${name}.json`);
      fs.writeFileSync(file, JSON.stringify(rows));
      const back = JSON.parse(fs.readFileSync(file, 'utf8')).length; // the file on disk, read back
      const ok = rows.length === Number(c.n) && back === rows.length;
      if (!ok) bad += 1;
      counts[name] = rows.length;
      console.log(`${ok ? 'ok  ' : 'BAD '} ${name.padEnd(30)} ${String(rows.length).padStart(7)} rows (COUNT(*) ${c.n}, file ${back})`);
    } catch (err) {
      bad += 1;
      console.log(`BAD  ${name}: ${err.code ?? ''} ${err.message}`);
    }
  }
  await conn.query('COMMIT');
  await conn.end();
  fs.writeFileSync(path.join(dir, 'manifest.json'), JSON.stringify({ host: cfg.host, database: cfg.database, started_at: started, finished_at: new Date().toISOString(), tables: counts }, null, 2));
  const total = Object.values(counts).reduce((a, b) => a + b, 0);
  if (bad || !tables.length) fail(`${bad} of ${tables.length} tables failed to back up`);
  console.log(`OK: ${tables.length} tables, ${total} rows backed up to ${dir}`);
}

const ALREADY = /duplicate column|already exists|duplicate key name/i;
const ALREADY_CODES = new Set([1050, 1060, 1061]);
async function migrate() {
  const file = rest[0];
  if (!file || !fs.existsSync(file)) fail(`migration file not found: ${file}`);
  const skips = rest.flatMap((a, i) => (a === '--skip' ? [rest[i + 1]] : []));
  const statements = fs.readFileSync(file, 'utf8').split(/\r?\n/)
    .filter((l) => l.trim() && !l.trim().startsWith('--'))
    .join('\n').split(/;\s*(?:\n|$)/).map((s) => s.trim()).filter(Boolean);
  const conn = await connect();
  let applied = 0; let already = 0; let skipped = 0;
  for (const [i, sql] of statements.entries()) {
    const label = `[${i + 1}/${statements.length}] ${sql.replace(/\s+/g, ' ').slice(0, 110)}${sql.length > 110 ? '...' : ''}`;
    const skip = skips.find((s) => sql.includes(s));
    if (skip) { skipped += 1; console.log(`SKIP     ${label}  (contains ${skip})`); continue; }
    try {
      const [res] = await conn.query(sql);
      const [warnings] = await conn.query('SHOW WARNINGS');
      const dup = warnings.find((w) => ALREADY_CODES.has(Number(w.Code)) || ALREADY.test(w.Message));
      if (dup) { already += 1; console.log(`ALREADY  ${label}  (already applied: ${dup.Message})`); }
      else { applied += 1; console.log(`OK       ${label}  (affected rows: ${res?.affectedRows ?? 0}${warnings.length ? `, ${warnings.length} warning(s): ${warnings.map((w) => w.Message).join('; ')}` : ''})`); }
    } catch (err) {
      if (ALREADY_CODES.has(err.errno) || ALREADY.test(err.message)) { already += 1; console.log(`ALREADY  ${label}  (already applied: ${err.message})`); continue; }
      console.log(`ERROR    ${label}  (${err.code ?? ''} ${err.message})`);
      await conn.end();
      fail(`statement ${i + 1} of ${statements.length} failed. Statements 1-${i} ran (${applied} applied, ${already} already applied, ${skipped} skipped); nothing after it ran.`);
    }
  }
  await conn.end();
  console.log(`OK: ${statements.length} statements: ${applied} applied, ${already} already applied, ${skipped} skipped`);
}

const run = { check, backup, migrate }[cmd];
if (!run) fail('usage: deploy_db.mjs check|backup|migrate ...');
await run().catch((err) => fail(`${err.code ?? ''} ${err.message}`));
