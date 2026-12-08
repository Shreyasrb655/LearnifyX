// Demo data freshness: move the synthetic cohort's activity forward in time so it looks current.
//
//   cd backend
//   node scripts/refresh_demo_activity.mjs --local            # the local database from backend/.env
//   node scripts/refresh_demo_activity.mjs                    # a cloud database (TiDB): host, user and
//                                                             # password are typed here, never stored
//   add --dry-run to print the plan and change nothing
//
// Who moves: only users.is_synthetic = 1. Real accounts (admin, demo.student, the persona accounts)
// are never touched; the script refuses to run if any of them is marked synthetic.
//
// How far: each synthetic student is moved by a whole number of days (so times of day, streaks,
// active-day counts and every gap inside their history stay exactly the same). The student whose
// activity runs to the end of the cohort's timeline lands on yesterday; a student who went quiet
// N days before that end lands N+1 days ago, capped at 14. So the latest activity of every
// synthetic student is 1 to 14 days ago, and who is active and who is drifting off is kept.
// Running it again later just moves everyone forward again (same targets relative to today).
//
// What moves: every DATE / DATETIME / TIMESTAMP column of the student's rows in every table with a
// user_id, plus video_feedback (student_id), the answers of their attempts (assessment_answers,
// test_live_answers) and users.created_at / updated_at. Left alone: user_sessions and
// password_resets (sign-in state) and sim_labels (ground-truth metadata).
// All updates run in one transaction: either everything moves or nothing does.
import path from 'node:path';
import readline from 'node:readline';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import mysql from 'mysql2/promise';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: process.env.LEARNIFYX_ENV || path.join(__dirname, '..', '.env') });

const args = new Set(process.argv.slice(2));
const LOCAL = args.has('--local');
const DRY_RUN = args.has('--dry-run');
const MAX_DAYS_AGO = 14;
const REAL_ACCOUNTS = ['admin@learnifyx.com', 'demo.student@learnifyx.com', 'asha.demo@learnifyx.com',
  'rahul.demo@learnifyx.com', 'kiran.demo@learnifyx.com', 'meera.demo@learnifyx.com'];
const SKIP_TABLES = new Set(['users', 'user_sessions', 'password_resets', 'sim_labels']);
// Tables whose rows belong to a student through an attempt, not a user_id column.
const VIA_ATTEMPT = ['assessment_answers', 'test_live_answers'];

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
  const original = rl._writeToOutput;
  rl._writeToOutput = () => {};
  const answer = await nextLine();
  rl._writeToOutput = original;
  process.stdout.write('\n');
  return answer;
}

async function connect() {
  if (LOCAL) {
    return mysql.createConnection({
      host: process.env.DB_HOST || 'localhost', port: parseInt(process.env.DB_PORT || '3306', 10),
      user: process.env.DB_USER || 'root', password: process.env.DB_PASSWORD || '',
      database: process.env.DB_NAME || 'learnifyx_db', dateStrings: true,
    });
  }
  console.log('Cloud database (TiDB Cloud: Connect > "General" shows host, port and user):');
  const host = await ask('  Host');
  const port = parseInt(await ask('  Port', '4000'), 10);
  const user = await ask('  User');
  const password = await askHidden('  Password (hidden)');
  const database = await ask('  Database name', 'learnifyx_db');
  const useTls = (await ask('  Use TLS (y/n)', 'y')).toLowerCase().startsWith('y');
  if (!/^[A-Za-z0-9_]+$/.test(database)) throw new Error('Database name may only use letters, digits and _.');
  return mysql.createConnection({
    host, port, user, password, database, dateStrings: true,
    ssl: useTls ? { minVersion: 'TLSv1.2', rejectUnauthorized: true } : undefined,
  });
}

const q = (conn, sql, params = []) => conn.query(sql, params).then(([rows]) => rows);
const id = (name) => '`' + name.replace(/`/g, '``') + '`';

// Every date-like column of every table, and which tables own rows through user_id.
async function schema(conn) {
  const cols = await q(conn,
    `SELECT TABLE_NAME AS t, COLUMN_NAME AS c, DATA_TYPE AS type FROM information_schema.COLUMNS
     WHERE TABLE_SCHEMA = DATABASE() ORDER BY TABLE_NAME, ORDINAL_POSITION`);
  const byTable = new Map();
  for (const { t, c, type } of cols) {
    if (!byTable.has(t)) byTable.set(t, { cols: new Set(), dates: [], dateOnly: new Set() });
    const info = byTable.get(t);
    info.cols.add(c);
    const ty = String(type).toLowerCase();
    if (['date', 'datetime', 'timestamp'].includes(ty)) info.dates.push(c);
    if (ty === 'date') info.dateOnly.add(c);
  }
  return byTable;
}

async function main() {
  const conn = await connect();
  try {
    const [{ db, today }] = await q(conn, 'SELECT DATABASE() AS db, CAST(CURDATE() AS CHAR) AS today');
    console.log(`\nDatabase: ${db}   today (database clock): ${today}${DRY_RUN ? '   [dry run]' : ''}`);

    // Safety: no real account may be marked synthetic.
    const bad = await q(conn, 'SELECT email FROM users WHERE is_synthetic = 1 AND email IN (?)', [REAL_ACCOUNTS]);
    if (bad.length) throw new Error(`Real accounts are marked synthetic, refusing: ${bad.map((r) => r.email).join(', ')}`);

    // Each synthetic student's latest activity (attempts and study sessions), as a date.
    const students = await q(conn, `
      SELECT u.id, CAST(DATE(GREATEST(
               COALESCE(a.last_a, '1970-01-02'), COALESCE(s.last_s, '1970-01-02'))) AS CHAR) AS last_day,
             (a.last_a IS NOT NULL OR s.last_s IS NOT NULL) AS has_activity
      FROM users u
      LEFT JOIN (SELECT user_id, MAX(GREATEST(started_at, COALESCE(completed_at, started_at))) AS last_a
                 FROM assessment_attempts GROUP BY user_id) a ON a.user_id = u.id
      LEFT JOIN (SELECT user_id, MAX(GREATEST(started_at, COALESCE(ended_at, started_at))) AS last_s
                 FROM learning_sessions GROUP BY user_id) s ON s.user_id = u.id
      WHERE u.is_synthetic = 1`);
    const active = students.filter((s) => Number(s.has_activity));
    if (!active.length) { console.log('No synthetic students with activity: nothing to do.'); return; }

    const dayNum = (d) => Math.round(Date.parse(d + 'T00:00:00Z') / 86400000);
    const todayN = dayNum(today);
    const endN = Math.max(...active.map((s) => dayNum(s.last_day)));
    // Students with no activity at all move with the cohort's end (their sign-up date still moves).
    const plan = students.map((s) => {
      const lastN = Number(s.has_activity) ? dayNum(s.last_day) : endN;
      const daysAgo = Math.min(MAX_DAYS_AGO, endN - lastN + 1);
      return { id: Number(s.id), shift: todayN - daysAgo - lastN, daysAgo };
    });

    const shifts = plan.map((p) => p.shift);
    const hist = {};
    for (const p of plan) hist[p.daysAgo] = (hist[p.daysAgo] || 0) + 1;
    console.log(`${plan.length} synthetic students; cohort's latest activity: ${new Date(endN * 86400000).toISOString().slice(0, 10)}`);
    console.log(`Shift: ${Math.min(...shifts)} to ${Math.max(...shifts)} days forward`);
    console.log('Latest activity after the shift (days ago: students): ' +
      Object.entries(hist).sort((a, b) => a[0] - b[0]).map(([d, n]) => `${d}: ${n}`).join(', '));
    if (plan.every((p) => p.shift === 0)) { console.log('Already fresh: nothing to do.'); return; }

    const byTable = await schema(conn);
    const targets = []; // { t, dates, join, dateOnly }  join: SQL that maps a row to its student's shift (alias x)
    for (const [t, info] of byTable) {
      if (SKIP_TABLES.has(t) || !info.dates.length) continue;
      const base = { t, dates: info.dates, dateOnly: info.dateOnly };
      if (info.cols.has('user_id')) targets.push({ ...base, join: `JOIN tmp_shift x ON x.user_id = r.user_id` });
      else if (t === 'video_feedback' && info.cols.has('student_id')) targets.push({ ...base, join: `JOIN tmp_shift x ON x.user_id = r.student_id` });
      else if (VIA_ATTEMPT.includes(t) && info.cols.has('attempt_id'))
        targets.push({ ...base, join: `JOIN assessment_attempts aa ON aa.id = r.attempt_id JOIN tmp_shift x ON x.user_id = aa.user_id` });
    }
    targets.push({ t: 'users', dates: byTable.get('users').dates, dateOnly: byTable.get('users').dateOnly, join: `JOIN tmp_shift x ON x.user_id = r.id` });

    if (!LOCAL && !DRY_RUN) {
      const typed = await ask(`\nThis moves the activity of ${plan.length} synthetic students in "${db}". Type the database name to continue`);
      if (typed !== db) { console.log('Not confirmed; nothing changed.'); return; }
    }

    // A real (not TEMPORARY) helper table: TiDB and MariaDB both handle it inside multi-table UPDATEs.
    await q(conn, 'DROP TABLE IF EXISTS tmp_shift');
    await q(conn, 'CREATE TABLE tmp_shift (user_id INT PRIMARY KEY, days INT NOT NULL)');
    try {
      await q(conn, 'INSERT INTO tmp_shift (user_id, days) VALUES ?', [plan.map((p) => [p.id, p.shift])]);
      await conn.beginTransaction();
      // Attempt-owned tables first, while assessment_attempts still maps rows to students (it never
      // changes owner, so order only matters for readability).
      const order = [...targets].sort((a, b) => VIA_ATTEMPT.includes(b.t) - VIA_ATTEMPT.includes(a.t));
      for (const { t, dates, dateOnly, join } of order) {
        // Setting every date column explicitly also stops ON UPDATE CURRENT_TIMESTAMP from firing.
        // Rows written after the student's last activity (e.g. recommendations generated later by the
        // app) would land in the future: those stop at now.
        const set = dates.map((c) => `r.${id(c)} = LEAST(r.${id(c)} + INTERVAL x.days DAY, ${dateOnly.has(c) ? 'CURDATE()' : 'NOW()'})`).join(', ');
        const [res] = await conn.query(`UPDATE ${id(t)} r ${join} SET ${set} WHERE x.days <> 0`);
        console.log(`  ${t.padEnd(22)} ${String(res.affectedRows).padStart(6)} rows  (${dates.join(', ')})`);
      }
      if (DRY_RUN) { await conn.rollback(); console.log('\nDry run: rolled back, nothing changed.'); }
      else { await conn.commit(); console.log('\nDone: committed.'); }
    } catch (error) {
      await conn.rollback().catch(() => {});
      throw error;
    } finally {
      await q(conn, 'DROP TABLE IF EXISTS tmp_shift');
    }

    const [check] = await q(conn, `
      SELECT CAST(MIN(d) AS CHAR) AS oldest, CAST(MAX(d) AS CHAR) AS newest FROM (
        SELECT u.id, DATE(MAX(GREATEST(s.started_at, COALESCE(s.ended_at, s.started_at)))) AS d
        FROM users u JOIN learning_sessions s ON s.user_id = u.id WHERE u.is_synthetic = 1 GROUP BY u.id) z`);
    console.log(`Synthetic students' latest study session now falls between ${check.oldest} and ${check.newest}.`);
  } finally {
    await conn.end();
    rl.close();
  }
}

main().catch((error) => {
  console.error('\n❌ Failed:', error.code || '', error.message);
  rl.close();
  process.exit(1);
});
