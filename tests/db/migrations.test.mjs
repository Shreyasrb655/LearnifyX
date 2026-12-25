// The database can be built from nothing, the migrations can be run again, and no SQL has a shape TiDB refuses.
// Uses its own database, learnifyx_test_db, so the running services are never disturbed.
import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { BACKEND, ROOT, baseEnv, dbTarget } from '../lib/env.mjs';
import { MIGRATIONS_DIR, connect, describeSchema, migrateFromEmpty, migrationFiles, runFile, splitSql, translate } from '../lib/db.mjs';
import { seed } from '../fixtures/seed.mjs';
import { secondsDown } from '../../backend/src/utils/time.js';

const NAME = 'learnifyx_test_db';
const db = dbTarget();
// The first files, from before the rule that a migration must be safe to run again.
const once = ['01_add_interests_to_student_profiles.sql', '04_add_profile_branch_fields.sql', '05_seed_ece_me_subjects.sql', '06_fix_cse_sem3.sql'];
const again = migrationFiles().filter((f) => !once.includes(f));
let conn; let first;
const open = () => connect({ target: db, name: NAME });
async function counts() {
  const [t] = await conn.query("SELECT TABLE_NAME AS t FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE() AND TABLE_TYPE = 'BASE TABLE' ORDER BY TABLE_NAME");
  const out = {};
  for (const { t: name } of t) { const [[{ n }]] = await conn.query(`SELECT COUNT(*) AS n FROM \`${name}\``); out[name] = n; }
  return out;
}
before(async () => { await migrateFromEmpty({ target: db, name: NAME }); conn = await open(); first = await describeSchema(conn); });
after(async () => { if (conn) { await conn.query(`DROP DATABASE IF EXISTS \`${NAME}\``); await conn.end(); } });

test('every migration applies in order on an empty database', async () => {
  const tables = Object.keys(await counts());
  for (const t of ['users', 'student_profiles', 'subjects', 'topics', 'lessons', 'assessment_questions', 'assessment_attempts', 'assessment_answers', 'topic_mastery', 'user_rewards', 'user_quests', 'videos', 'user_sessions', 'class_tests', 'notifications', 'kt_state_cache', 'sim_labels']) assert.ok(tables.includes(t), `${t} is missing`);
  for (const [f, text] of migrationFiles().map((m) => [m, fs.readFileSync(path.join(MIGRATIONS_DIR, m), 'utf8')])) assert.ok(splitSql(text).length > 0, `${f} is empty`);
});

test('every table the code names exists', async () => {
  const tables = new Set(Object.keys(await counts()));
  const files = fs.readdirSync(path.join(BACKEND, 'src'), { recursive: true }).filter((f) => f.endsWith('.js'));
  const missing = new Set();
  for (const f of files) {
    const text = fs.readFileSync(path.join(BACKEND, 'src', f), 'utf8');
    for (const m of text.matchAll(/\b(?:INSERT (?:IGNORE )?INTO|DELETE FROM|(?<!KEY )UPDATE|LEFT JOIN|JOIN|FROM)\s+`?([a-z]+_[a-z_]+)`?/g)) if (!tables.has(m[1]) && !text.includes(`${m[1]} AS (`)) missing.add(`${m[1]} (${f})`);
  }
  assert.deepEqual([...missing].filter((x) => !/^information_schema/.test(x)), []);
});

test('an answer time ending in .900 is not stored later than it was, whatever the database does with the fraction', async (t) => {
  const real = new Date('2026-12-22T18:29:59.900Z');
  await conn.query('SET FOREIGN_KEY_CHECKS = 0'); // one row on its own, removed again below
  const store = async (value) => {
    await conn.execute('INSERT INTO assessment_answers (attempt_id, question_id, topic_id, position, partial_score, answered_at) VALUES (1, 1, 1, 0, 0, ?)', [value]);
    const [[row]] = await conn.query('SELECT answered_at FROM assessment_answers WHERE attempt_id = 1');
    await conn.query('DELETE FROM assessment_answers WHERE attempt_id = 1');
    return row.answered_at;
  };
  t.diagnostic(`written as it is, ${real.toISOString()} is stored as ${(await store(real)).toISOString()}`); // TiDB rounds, MariaDB cuts off
  const kept = await store(secondsDown(real));
  await conn.query('SET FOREIGN_KEY_CHECKS = 1');
  assert.equal(kept.toISOString(), '2026-12-22T18:29:59.000Z');
  assert.ok(kept <= real);
});

test('two builds from empty are the same', async () => {
  await conn.end();
  await migrateFromEmpty({ target: db, name: NAME });
  conn = await open();
  assert.deepEqual(await describeSchema(conn), first);
});

test('every migration since 07 (and 02) can run again and loses no data', async () => {
  await seed(db, { name: NAME });
  const rows = await counts();
  for (const round of [1, 2]) {
    for (const f of again) await runFile(conn, f, db.target);
    assert.deepEqual(await describeSchema(conn), first, `round ${round}: the tables changed`);
    assert.deepEqual(await counts(), rows, `round ${round}: rows changed`);
  }
});

/** What each step of Phase 1C adds, and its files. */
const PHASE_1C = {
  '30, "I do not know this yet" and one page at a time': { files: ['30_beginner_access.sql', 'tidb_30_beginner_access.sql'], added: [['assessment_answers', 'self_report'], ['test_live_answers', 'self_report'], ['assessment_attempts', 'addressed_count'], ['assessment_attempts', 'active_page'], ['assessment_attempts', 'current_pages'], ['test_live_answers', 'page']] },
  '31, the order of the answers': { files: ['31_answer_order.sql', 'tidb_31_answer_order.sql'], added: [['test_live_answers', 'answer_no'], ['assessment_attempts', 'hand_in_no']] },
};
for (const [what, { files, added }] of Object.entries(PHASE_1C)) test(`Phase 1C on a database with students, answers and results, ${what}: ${added.length} empty columns, nothing else changes, also when run again`, async () => { // on the rows seeded above
  for (const [t, c] of added) await conn.query(`ALTER TABLE ${t} DROP COLUMN ${c}`); // the database as it was before
  const [[u]] = await conn.query("SELECT id FROM users WHERE role = 'STUDENT' LIMIT 1");
  const [[q]] = await conn.query('SELECT id, topic_id FROM assessment_questions LIMIT 1');
  const [a] = await conn.query("INSERT INTO assessment_attempts (user_id, kind, status, total_questions, correct_count, score_pct, ended_reason, completed_at) VALUES (?, 'evaluation', 'abandoned', 11, 0, 0, 'not_accepted', NOW()), (?, 'evaluation', 'completed', 11, 7, 63.64, NULL, NOW())", [u.id, u.id]);
  await conn.query("INSERT INTO assessment_answers (attempt_id, question_id, topic_id, position, response, is_correct, partial_score) VALUES (?, ?, ?, 0, NULL, NULL, 0), (?, ?, ?, 0, '\"A\"', 1, 1)", [a.insertId, q.id, q.topic_id, a.insertId + 1, q.id, q.topic_id]);
  await conn.query("INSERT INTO test_live_answers (attempt_id, question_id, question_index, response) VALUES (?, ?, 0, '\"A\"')", [a.insertId, q.id]);
  const tables = ['assessment_answers', 'assessment_attempts', 'test_live_answers', 'users', 'topic_mastery', 'user_rewards'];
  const all = async () => Object.fromEntries(await Promise.all(tables.map(async (t) => [t, (await conn.query(`SELECT * FROM ${t}`))[0]])));
  const old = await all();
  for (const f of [...files, files[0]]) {
    await runFile(conn, f, db.target);
    const now = await all();
    for (const [t, c] of added) for (const r of now[t]) { assert.equal(r[c], null, `${t}.${c} was filled in`); delete r[c]; }
    assert.deepEqual(now, old, f);
  }
  assert.deepEqual(await describeSchema(conn), first, 'the same tables as a new database');
  await conn.query('DELETE FROM assessment_attempts WHERE id IN (?, ?)', [a.insertId, a.insertId + 1]);
});

test('a file that says it can run again is never on the run-once list', () => {
  for (const f of once) assert.doesNotMatch(fs.readFileSync(path.join(MIGRATIONS_DIR, f), 'utf8'), /safe to re-run/i, f);
});

test('the TiDB form of a migration keeps every change', () => {
  assert.deepEqual(translate('USE learnifyx_db', 'tidb'), []);
  assert.deepEqual(translate('ALTER TABLE a ADD COLUMN x INT, ADD UNIQUE INDEX IF NOT EXISTS u (x, y), DROP CONSTRAINT IF EXISTS chk_a', 'tidb'), ['ALTER TABLE a ADD COLUMN x INT', 'CREATE UNIQUE INDEX IF NOT EXISTS u ON a (x, y)']);
  assert.deepEqual(splitSql("INSERT INTO a VALUES ('x;y', 'it''s'); -- c;\nSELECT 1;"), ["INSERT INTO a VALUES ('x;y', 'it''s')", 'SELECT 1']);
});

test('the SQL audit finds nothing TiDB would refuse', () => {
  const r = spawnSync(process.execPath, [path.join(BACKEND, 'scripts/tidb_audit.mjs')], { cwd: ROOT, env: baseEnv(), encoding: 'utf8' });
  assert.equal(r.status, 0, r.stdout + r.stderr);
});

test('deleting a student leaves no row behind in any table', async () => {
  const [cols] = await conn.query("SELECT TABLE_NAME t, COLUMN_NAME c FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND COLUMN_NAME IN ('user_id', 'student_id') AND TABLE_NAME IN (SELECT TABLE_NAME FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE() AND TABLE_TYPE = 'BASE TABLE')");
  const cleanup = fs.readFileSync(path.join(BACKEND, 'src/services/userCleanup.js'), 'utf8');
  const [fk] = await conn.query("SELECT k.TABLE_NAME t FROM information_schema.KEY_COLUMN_USAGE k JOIN information_schema.REFERENTIAL_CONSTRAINTS r ON r.CONSTRAINT_NAME = k.CONSTRAINT_NAME AND r.CONSTRAINT_SCHEMA = k.TABLE_SCHEMA WHERE k.TABLE_SCHEMA = DATABASE() AND k.REFERENCED_TABLE_NAME = 'users' AND r.DELETE_RULE IN ('CASCADE', 'SET NULL')");
  const cascades = new Set(fk.map((r) => r.t));
  assert.deepEqual([...new Set(cols.map((c) => c.t))].filter((t) => !cascades.has(t) && !cleanup.includes(t)), [], 'tables with a student’s rows that nothing deletes');
});
