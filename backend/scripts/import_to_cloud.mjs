// Phase 14a: copy the local learnifyx_db (MariaDB) into the cloud database (TiDB Cloud Starter).
//
//   cd backend
//   node scripts/import_to_cloud.mjs              # copy schema + data, then verify row counts
//   node scripts/import_to_cloud.mjs --ddl-only   # only write the converted schema to a file, no cloud connection
//   node scripts/import_to_cloud.mjs --verify     # only compare row counts (local vs cloud)
//
// The local source comes from backend/.env. The cloud host, user and password are typed in this
// terminal (password hidden) and are never written to disk or printed.
// If the cloud database already has tables, they are dropped and recreated: that needs
// I_UNDERSTAND_THIS_DELETES_DATA=yes and typing the database name again to confirm.
//
// MariaDB-only syntax fixed for TiDB / MySQL 8 (see convertCreateTable):
//   - CHECK (json_valid(col)) on JSON-as-longtext columns: removed (the column stays longtext,
//     so the app reads the same strings it reads locally)
//   - current_timestamp() / current_timestamp(3): CURRENT_TIMESTAMP / CURRENT_TIMESTAMP(3)
//   - MariaDB/Aria table options (PAGE_CHECKSUM, TRANSACTIONAL, ROW_FORMAT): removed
//   - table-level CHECK names (MariaDB's CONSTRAINT_1 is per table; MySQL needs them unique
//     per database): renamed <table>_chk_<n>
//   - utf8mb3 -> utf8
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import readline from 'node:readline';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import mysql from 'mysql2/promise';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.join(__dirname, '..', '.env') });

const args = new Set(process.argv.slice(2));
const DDL_ONLY = args.has('--ddl-only');
const VERIFY_ONLY = args.has('--verify');
const BATCH = 500;

// ─── Terminal input (password hidden, never stored) ─────────────────────
const rl = readline.createInterface({ input: process.stdin, output: process.stdout, terminal: process.stdin.isTTY });
const lineQueue = [];
let lineWaiter = null;
rl.on('line', (line) => {
  if (lineWaiter) { const w = lineWaiter; lineWaiter = null; w(line); } else lineQueue.push(line);
});
function nextLine() {
  if (lineQueue.length) return Promise.resolve(lineQueue.shift());
  return new Promise((resolve) => { lineWaiter = resolve; });
}
async function ask(question, fallback = '') {
  process.stdout.write(question + (fallback ? ` [${fallback}]` : '') + ': ');
  const answer = (await nextLine()).trim();
  return answer || fallback;
}
async function askHidden(question) {
  process.stdout.write(question + ': ');
  if (!process.stdin.isTTY) return (await nextLine()).replace(/\r$/, '');
  // Mute echo while the password is typed.
  const original = rl._writeToOutput;
  rl._writeToOutput = () => {};
  const answer = await nextLine();
  rl._writeToOutput = original;
  process.stdout.write('\n');
  return answer;
}

// ─── Schema conversion ──────────────────────────────────────────────────
export function convertCreateTable(table, ddl) {
  let out = ddl;
  // JSON validity checks on longtext columns (MariaDB's JSON alias)
  // (both "json_valid(`c`)" and "`c` is null or json_valid(`c`)", inline or as a table constraint)
  const jsonCheck = String.raw`CHECK \((?:` + '`[^`]+`' + String.raw` is null or )?json_valid\(` + '`[^`]+`' + String.raw`\)\)`;
  // Table constraints first, so the inline rule can't leave a dangling "CONSTRAINT `name`".
  out = out.replace(new RegExp(',\\s*CONSTRAINT `[^`]+` ' + jsonCheck, 'g'), '');
  out = out.replace(new RegExp(String.raw`\s+` + jsonCheck, 'g'), '');
  // current_timestamp() -> CURRENT_TIMESTAMP
  out = out.replace(/current_timestamp\(\)/gi, 'CURRENT_TIMESTAMP');
  out = out.replace(/current_timestamp\((\d)\)/gi, 'CURRENT_TIMESTAMP($1)');
  // MariaDB / Aria table options
  out = out.replace(/\s+PAGE_CHECKSUM=\d+/gi, '').replace(/\s+TRANSACTIONAL=\d+/gi, '').replace(/\s+ROW_FORMAT=\w+/gi, '');
  out = out.replace(/utf8mb3/g, 'utf8');
  // Unique names for table-level CHECK constraints
  let n = 0;
  out = out.replace(/CONSTRAINT `[^`]+` CHECK/g, () => `CONSTRAINT \`${table}_chk_${++n}\` CHECK`);
  return out;
}

// Tables ordered so a table comes after the tables its foreign keys point to (for readability
// of the DDL file; the copy itself runs with FOREIGN_KEY_CHECKS=0).
async function orderedTables(src, db) {
  const [tables] = await src.query(
    "SELECT TABLE_NAME AS name FROM information_schema.TABLES WHERE TABLE_SCHEMA = ? AND TABLE_TYPE = 'BASE TABLE' ORDER BY TABLE_NAME",
    [db]);
  const [fks] = await src.query(
    'SELECT TABLE_NAME AS t, REFERENCED_TABLE_NAME AS r FROM information_schema.KEY_COLUMN_USAGE WHERE TABLE_SCHEMA = ? AND REFERENCED_TABLE_NAME IS NOT NULL',
    [db]);
  const deps = new Map(tables.map((t) => [t.name, new Set()]));
  for (const { t, r } of fks) if (t !== r && deps.has(t) && deps.has(r)) deps.get(t).add(r);
  const out = [];
  const seen = new Set();
  const visit = (name) => {
    if (seen.has(name)) return;
    seen.add(name);
    for (const d of deps.get(name)) visit(d);
    out.push(name);
  };
  for (const t of deps.keys()) visit(t);
  return out;
}

async function checkUnsupported(src, db) {
  const problems = [];
  const q = async (sql) => Number((await src.query(sql, [db]))[0][0].n);
  if (await q("SELECT COUNT(*) AS n FROM information_schema.TABLES WHERE TABLE_SCHEMA = ? AND TABLE_TYPE = 'VIEW'")) problems.push('views');
  if (await q('SELECT COUNT(*) AS n FROM information_schema.TRIGGERS WHERE TRIGGER_SCHEMA = ?')) problems.push('triggers (TiDB has none)');
  if (await q('SELECT COUNT(*) AS n FROM information_schema.ROUTINES WHERE ROUTINE_SCHEMA = ?')) problems.push('stored procedures/functions (TiDB has none)');
  if (await q('SELECT COUNT(*) AS n FROM information_schema.EVENTS WHERE EVENT_SCHEMA = ?')) problems.push('events (TiDB has none)');
  if (await q("SELECT COUNT(*) AS n FROM information_schema.STATISTICS WHERE TABLE_SCHEMA = ? AND INDEX_TYPE IN ('FULLTEXT','SPATIAL')")) problems.push('FULLTEXT/SPATIAL indexes');
  return problems;
}

async function countRows(conn, table) {
  const [[row]] = await conn.query(`SELECT COUNT(*) AS n FROM \`${table}\``);
  return Number(row.n);
}

async function verify(src, dst, tables) {
  console.log('\nRow counts (local -> cloud):');
  let bad = 0;
  for (const t of tables) {
    const [a, b] = [await countRows(src, t), await countRows(dst, t)];
    const ok = a === b;
    if (!ok) bad++;
    console.log(`  ${ok ? 'OK      ' : 'MISMATCH'} ${t.padEnd(32)} ${String(a).padStart(7)} ${String(b).padStart(7)}`);
  }
  console.log(bad ? `\n❌ ${bad} table(s) differ.` : `\n✅ All ${tables.length} tables match.`);
  return bad === 0;
}

async function main() {
  const localDb = process.env.DB_NAME || 'learnifyx_db';
  const src = await mysql.createConnection({
    host: process.env.DB_HOST || 'localhost',
    port: parseInt(process.env.DB_PORT || '3306', 10),
    user: process.env.DB_USER || 'root',
    password: process.env.DB_PASSWORD || '',
    database: localDb,
    dateStrings: true,
    supportBigNumbers: true,
    bigNumberStrings: true,
  });
  // Copy timestamps in the local server's own offset on both sides, so instants don't shift.
  const [[{ off }]] = await src.query("SELECT TIME_FORMAT(TIMEDIFF(NOW(), UTC_TIMESTAMP()), '%H:%i') AS off");
  const tz = off.startsWith('-') ? off : `+${off}`;
  await src.query('SET time_zone = ?', [tz]);
  const [[ver]] = await src.query('SELECT VERSION() AS v');
  console.log(`Local source: ${localDb} (${ver.v}), time zone ${tz}`);

  const problems = await checkUnsupported(src, localDb);
  if (problems.length) {
    console.error(`❌ The local database uses features this script does not convert: ${problems.join(', ')}.`);
    process.exit(1);
  }
  const tables = await orderedTables(src, localDb);
  const ddl = [];
  for (const t of tables) {
    const [[row]] = await src.query(`SHOW CREATE TABLE \`${t}\``);
    ddl.push({ table: t, sql: convertCreateTable(t, row['Create Table']) });
  }

  if (DDL_ONLY) {
    const file = path.join(os.tmpdir(), `learnifyx_cloud_schema_${Date.now()}.sql`);
    fs.writeFileSync(file, ddl.map((d) => d.sql + ';\n').join('\n'));
    console.log(`Converted schema for ${tables.length} tables written to ${file}`);
    await src.end();
    rl.close();
    return;
  }

  console.log('\nCloud target (TiDB Cloud: Connect > "General" shows host, port and user):');
  const host = await ask('  Host');
  const port = parseInt(await ask('  Port', '4000'), 10);
  const user = await ask('  User');
  const password = await askHidden('  Password (hidden)');
  const database = await ask('  Database name', localDb);
  const useTls = (await ask('  Use TLS (y/n)', 'y')).toLowerCase().startsWith('y');
  if (!host || !user) { console.error('Host and user are required.'); process.exit(1); }
  if (!/^[A-Za-z0-9_]+$/.test(database)) { console.error('Database name may only use letters, digits and _.'); process.exit(1); }

  const dst = await mysql.createConnection({
    host, port, user, password,
    ssl: useTls ? { minVersion: 'TLSv1.2', rejectUnauthorized: true } : undefined,
    dateStrings: true,
    supportBigNumbers: true,
    bigNumberStrings: true,
    connectTimeout: 20000,
  });
  const [[dver]] = await dst.query('SELECT VERSION() AS v');
  console.log(`Connected to cloud: ${dver.v}`);
  await dst.query(`CREATE DATABASE IF NOT EXISTS \`${database}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`);
  await dst.query(`USE \`${database}\``);
  await dst.query('SET time_zone = ?', [tz]);

  if (VERIFY_ONLY) {
    const ok = await verify(src, dst, tables);
    await Promise.all([src.end(), dst.end()]);
    rl.close();
    process.exit(ok ? 0 : 2);
  }

  const [existing] = await dst.query(
    "SELECT TABLE_NAME AS name FROM information_schema.TABLES WHERE TABLE_SCHEMA = ? AND TABLE_TYPE = 'BASE TABLE'", [database]);
  if (existing.length) {
    if (process.env.I_UNDERSTAND_THIS_DELETES_DATA !== 'yes') {
      console.error(`\n❌ Cloud database "${database}" already has ${existing.length} table(s). Re-run with ` +
        'I_UNDERSTAND_THIS_DELETES_DATA=yes to drop and recreate them.');
      process.exit(1);
    }
    const typed = await ask(`\nThis DROPS ${existing.length} table(s) in the cloud database "${database}". Type its name to continue`);
    if (typed !== database) { console.error('Not confirmed; nothing changed.'); process.exit(1); }
    await dst.query('SET FOREIGN_KEY_CHECKS = 0');
    for (const { name } of existing) await dst.query(`DROP TABLE IF EXISTS \`${name}\``);
    await dst.query('SET FOREIGN_KEY_CHECKS = 1');
    console.log(`Dropped ${existing.length} table(s).`);
  }

  // Schema
  await dst.query('SET FOREIGN_KEY_CHECKS = 0');
  // Keep explicit ids (including 0) exactly as they are locally.
  await dst.query("SET SESSION sql_mode = 'NO_AUTO_VALUE_ON_ZERO'");
  for (const { table, sql } of ddl) {
    try {
      await dst.query(sql);
    } catch (error) {
      console.error(`\n❌ CREATE TABLE ${table} failed: ${error.message}`);
      process.exit(1);
    }
  }
  console.log(`\nCreated ${ddl.length} tables. Copying rows...`);

  // Data
  for (const t of tables) {
    const [cols] = await src.query(
      "SELECT COLUMN_NAME AS c FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = ? AND TABLE_NAME = ? AND EXTRA NOT LIKE '%GENERATED%' ORDER BY ORDINAL_POSITION",
      [localDb, t]);
    const names = cols.map((c) => c.c);
    const colList = names.map((c) => `\`${c}\``).join(', ');
    const [pk] = await src.query(
      "SELECT COLUMN_NAME AS c FROM information_schema.KEY_COLUMN_USAGE WHERE TABLE_SCHEMA = ? AND TABLE_NAME = ? AND CONSTRAINT_NAME = 'PRIMARY' ORDER BY ORDINAL_POSITION",
      [localDb, t]);
    const order = pk.length ? ` ORDER BY ${pk.map((p) => `\`${p.c}\``).join(', ')}` : '';
    const total = await countRows(src, t);
    let copied = 0;
    for (let offset = 0; offset < total; offset += BATCH) {
      const [rows] = await src.query({ sql: `SELECT ${colList} FROM \`${t}\`${order} LIMIT ${Number(BATCH)} OFFSET ${Number(offset)}`, rowsAsArray: true });
      if (!rows.length) break;
      // Split into INSERTs of at most ~4 MB, well under TiDB's packet and transaction limits.
      let chunk = [];
      let size = 0;
      const flush = async () => {
        if (!chunk.length) return;
        await dst.query(`INSERT INTO \`${t}\` (${colList}) VALUES ?`, [chunk]);
        copied += chunk.length;
        chunk = [];
        size = 0;
      };
      for (const row of rows) {
        const bytes = row.reduce((sum, v) => sum + (v === null ? 4 : String(v).length + 4), 0);
        if (size + bytes > 4 * 1024 * 1024) await flush();
        chunk.push(row);
        size += bytes;
      }
      await flush();
    }
    console.log(`  ${t.padEnd(32)} ${String(copied).padStart(7)} rows`);
  }
  await dst.query('SET FOREIGN_KEY_CHECKS = 1');

  const ok = await verify(src, dst, tables);
  await Promise.all([src.end(), dst.end()]);
  rl.close();
  process.exit(ok ? 0 : 2);
}

main().catch((error) => {
  // Connection errors can echo the host/user but never the password.
  console.error('\n❌ Import failed:', error.code || '', error.message);
  process.exit(1);
});
