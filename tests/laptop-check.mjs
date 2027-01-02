// Looks at the laptop's own database around a rehearsal. It only reads (SELECT), and shows no password and no student data.
//   node tests/laptop-check.mjs before     before the new version is started
//   node tests/laptop-check.mjs after      after the rehearsal, and once more after a restart of the backend
// "before" keeps a fingerprint of every table with student data, for the students there are now. "after" compares it: the rehearsal is done
// with NEW demo accounts, so nothing of the earlier students may be different. It also keeps the evaluation results, to see that a restart loses none.
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { BACKEND, RESULTS, backendRequire } from './lib/env.mjs';

const mode = process.argv[2]; const FILE = path.join(RESULTS, 'laptop-check.json');
if (!['before', 'after'].includes(mode)) { console.error('Use: node tests/laptop-check.mjs before | after'); process.exit(2); }
const env = { ...backendRequire('dotenv').parse(fs.readFileSync(process.env.LAPTOP_CHECK_ENV ?? path.join(BACKEND, '.env'))) };
if (!['localhost', '127.0.0.1'].includes(env.DB_HOST)) { console.error('STOP: DB_HOST is not this computer.'); process.exit(2); }
const c = await backendRequire('mysql2/promise').createConnection({ host: env.DB_HOST, port: Number(env.DB_PORT || 3306), user: env.DB_USER, password: env.DB_PASSWORD, database: env.DB_NAME, dateStrings: true });
let bad = 0; const say = (ok, text) => { if (!ok) bad += 1; console.log(`${ok ? 'PASS' : 'FAIL'}  ${text}`); };
try {
  await c.query('SET SESSION TRANSACTION READ ONLY');
  const rows = async (sql, args) => (await c.query(sql, args))[0]; const print = (x) => createHash('sha256').update(JSON.stringify(x)).digest('hex');
  const [{ v, d }] = await rows('SELECT VERSION() AS v, DATABASE() AS d'); console.log(`Database server: ${v}, database: ${d}`);
  const tables = async (upTo) => {
    const cols = await rows("SELECT c.TABLE_NAME AS t, c.COLUMN_NAME AS k FROM information_schema.COLUMNS c JOIN information_schema.TABLES t ON t.TABLE_SCHEMA = c.TABLE_SCHEMA AND t.TABLE_NAME = c.TABLE_NAME AND t.TABLE_TYPE = 'BASE TABLE' WHERE c.TABLE_SCHEMA = DATABASE() AND c.COLUMN_NAME IN ('user_id', 'student_id') ORDER BY 1, 2");
    const out = {}; for (const { t, k } of [...cols.filter((x) => x.t !== 'subject_evaluations'), { t: 'users', k: 'id' }]) { const list = await rows(`SELECT * FROM \`${t}\` WHERE \`${k}\` <= ?`, [upTo]); out[t] = { n: list.length, print: print(list.map((r) => JSON.stringify(r)).sort()) }; } return out;
  };
  const made = (await rows("SELECT 1 FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'subject_evaluations'")).length > 0;
  const results = made ? Object.fromEntries((await rows("SELECT * FROM subject_evaluations WHERE status = 'completed'")).map((r) => [r.id, print(r)])) : {};
  if (mode === 'before') {
    const [{ m, n }] = await rows('SELECT COALESCE(MAX(id), 0) AS m, COUNT(*) AS n FROM users'); fs.mkdirSync(RESULTS, { recursive: true }); fs.writeFileSync(FILE, JSON.stringify({ upTo: m, tables: await tables(m), results }));
    console.log(`Kept: ${n} users, ${Object.keys(await tables(m)).length} tables. Evaluation table: ${made ? 'there already' : 'not there yet (made on first use)'}.`);
  } else {
    if (!fs.existsSync(FILE)) { console.error('Run "before" first.'); process.exit(2); }
    const old = JSON.parse(fs.readFileSync(FILE, 'utf8')); const now = await tables(old.upTo);
    say(made, 'the evaluation table exists'); console.log(`      finished evaluations: ${Object.keys(results).length}`);
    for (const [t, was] of Object.entries(old.tables)) if (was.print !== now[t]?.print) say(false, `${t}: rows of the earlier students are different (${was.n} rows before, ${now[t]?.n ?? 0} now). If one of them signed in meanwhile, that is the reason.`);
    say(Object.entries(old.tables).every(([t, was]) => was.print === now[t]?.print), 'all rows of the earlier students are the same');
    say(Object.entries(old.results).every(([id, p]) => results[id] === p), `the ${Object.keys(old.results).length} finished evaluations of the last look are still the same`);
    fs.writeFileSync(FILE, JSON.stringify({ ...old, results }));
  }
} finally { await c.end(); }
process.exit(bad ? 1 : 0);
