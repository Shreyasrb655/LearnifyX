// The deterministic seed of the test database: the real course content (through the project's own loaders),
// a few legacy quiz/resource rows and a small cohort of simulated students. No real people, no randomness
// beyond a fixed seed. Runs after the migrations; every run starts from an empty database.
import path from 'node:path';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import { BACKEND, DB_NAME, RUN_DIR, baseEnv, dbEnv } from '../lib/env.mjs';
import { connect } from '../lib/db.mjs';

// Same names and topic ids as the live database: the ML models and the video catalogue refer to these ids.
export const SUBJECTS = [
  { id: 410, name: 'Database Management Systems', branch: 'ISE', semester: 4 },
  { id: 411, name: 'Introduction to Artificial Intelligence', branch: 'ISE', semester: 4 },
  { id: 412, name: 'Analysis and Design of Algorithms', branch: 'ISE', semester: 4 },
  { id: 413, name: 'Universal Human Values', branch: 'ISE', semester: 4, is_elective: 1 },
  { id: 420, name: 'Strength of Materials', branch: 'CV', semester: 3 },
  { id: 421, name: 'Surveying', branch: 'CV', semester: 3 },
  { id: 430, name: 'Engineering Physics', branch: 'ISE', semester: null, cycle: 'physics' },
  { id: 431, name: 'Engineering Chemistry', branch: 'ISE', semester: null, cycle: 'chemistry' },
];
export const TOPICS = [
  [40, 410, 'Introduction to DBMS and Data Models', 'BEGINNER', 1],
  [41, 410, 'The Relational Model and ER Modelling', 'INTERMEDIATE', 2],
  [42, 410, 'SQL and Relational Algebra', 'INTERMEDIATE', 3],
  [43, 410, 'Normalization', 'INTERMEDIATE', 4],
  [44, 410, 'Transactions and Concurrency Control', 'ADVANCED', 5],
  [45, 411, 'Intelligent Agents', 'BEGINNER', 1],
  [46, 411, 'Problem Solving and Search', 'INTERMEDIATE', 2],
  [47, 411, 'Informed Search and Heuristics', 'INTERMEDIATE', 3],
  [48, 411, 'Knowledge Representation and Logic', 'INTERMEDIATE', 4],
  [49, 411, 'Reasoning under Uncertainty', 'ADVANCED', 5],
  [50, 411, 'Introduction to Machine Learning', 'ADVANCED', 6],
];
export const TASK_TOPICS = [42, 43, 45, 46]; // the topics with interactive tasks
export const CONTENT_FILES = [
  'ise4_dbms_normalization', 'ise4_dbms', 'ise4_ai',
  'ise4_dbms_intro_scene', 'ise4_dbms_er_scene', 'ise4_dbms_sql_scene', 'ise4_dbms_normalization_scene', 'ise4_dbms_transactions_scene',
  'ise4_ai_agents_scene', 'ise4_ai_search_scene', 'ise4_ai_informed_scene', 'ise4_ai_logic_scene', 'ise4_ai_bayes_scene', 'ise4_ai_ml_scene',
  'ise4_dbms_intro_approaches', 'ise4_dbms_er_approaches', 'ise4_dbms_sql_approaches', 'ise4_dbms_normalization_approaches', 'ise4_dbms_transactions_approaches',
  'ise4_ai_agents_approaches', 'ise4_ai_search_approaches', 'ise4_ai_informed_approaches', 'ise4_ai_logic_approaches', 'ise4_ai_bayes_approaches', 'ise4_ai_ml_approaches',
  'ise4_dbms_eval', 'ise4_ai_eval', 'ise4_eval_visual', 'cv3_strength_of_materials', 'cv3_surveying',
];
export const COHORT = 24; // simulated students, ids 101..124

/** Runs one backend/scripts file against the test database. cwd has no .env, so no real key is ever read. */
export function runScript(db, file, args = [], { env = {}, name = DB_NAME } = {}) {
  fs.mkdirSync(RUN_DIR, { recursive: true });
  return new Promise((res) => {
    const p = spawn(process.execPath, [path.join(BACKEND, 'scripts', file), ...args], {
      cwd: RUN_DIR, env: { ...baseEnv(), ...dbEnv(db, name), JWT_SECRET: 'x'.repeat(40), ...env }, windowsHide: true });
    let out = '';
    p.stdout.on('data', (d) => { out += d; }); p.stderr.on('data', (d) => { out += d; });
    p.once('close', (code) => res({ code, out }));
  });
}
async function must(db, file, args, opts) {
  const r = await runScript(db, file, args, opts);
  if (r.code !== 0) throw new Error(`${file} ${args.map((a) => path.basename(a)).join(' ')} failed:\n${r.out.slice(-3000)}`);
  return r.out;
}

export function mulberry32(a) {
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

async function insert(conn, table, rows) {
  if (!rows.length) return;
  const cols = Object.keys(rows[0]);
  for (let i = 0; i < rows.length; i += 200) {
    await conn.query(`INSERT INTO ${table} (${cols.join(', ')}) VALUES ?`, [rows.slice(i, i + 200).map((r) => cols.map((c) => r[c]))]);
  }
}

/** Simulated students with topic tests and study sessions over the last five weeks; even ids do well, every third one stops early. */
async function cohort(conn) {
  const rand = mulberry32(20261212);
  const now = new Date(); now.setUTCHours(6, 30, 0, 0); if (now > new Date()) now.setUTCDate(now.getUTCDate() - 1);
  const at = (days, min = 0) => new Date(now.getTime() - days * 86400e3 + min * 60e3);
  const [qs] = await conn.query('SELECT id, topic_id FROM assessment_questions WHERE is_evaluation = 0 ORDER BY topic_id, id');
  const users = []; const labels = []; const attempts = []; const answers = []; const sessions = []; const mastery = []; const rewards = [];
  let attemptId = 1000;
  for (let i = 0; i < COHORT; i++) {
    const id = 101 + i;
    const strong = i % 2 === 0; const quits = i % 3 === 0;
    users.push({ id, name: `Sim Student${i + 1}`, first_name: 'Sim', last_name: `Student${i + 1}`, email: `sim${i + 1}@sim.test.local`, password_hash: 'x', role: 'STUDENT', is_synthetic: 1,
      branch: 'ISE', semester: 4, usn: `SIM${i + 1}`, age: 20, created_at: at(40), evaluation_cleared_at: at(38), evaluation_cleared_by: 'history' });
    let strongCount = 0;
    for (const [k, [topic]] of TOPICS.entries()) {
      const day = 36 - k * 3;
      if (quits && day < 18) break;
      const pool = qs.filter((q) => q.topic_id === topic).slice(0, 5);
      const p = strong ? 0.85 : 0.4;
      const marks = pool.map(() => (rand() < p ? 1 : 0));
      const score = Math.round((10000 * marks.reduce((a, b) => a + b, 0)) / pool.length) / 100;
      attemptId += 1;
      attempts.push({ id: attemptId, user_id: id, kind: 'topic', test_pool: 'visual', topic_id: topic, status: 'completed', total_questions: pool.length, served_question_ids: JSON.stringify(pool.map((q) => q.id)),
        correct_count: marks.reduce((a, b) => a + b, 0), score_pct: score, time_taken: 300, started_at: at(day), completed_at: at(day, 5) });
      pool.forEach((q, j) => answers.push({ attempt_id: attemptId, question_id: q.id, topic_id: topic, position: j, response: '"A"', is_correct: marks[j], partial_score: marks[j], time_taken: 20 + Math.floor(rand() * 60), answered_at: at(day, j + 1) }));
      sessions.push({ user_id: id, topic_id: topic, started_at: at(day, -40), ended_at: at(day, -20), duration: 1200 });
      const state = score >= 80 ? 'strong' : score >= 50 ? 'developing' : 'weak'; strongCount += state === 'strong';
      mastery.push({ user_id: id, topic_id: topic, mastery_score: score, state, best_topic_test_score: score, last_topic_test_score: score, attempts_count: 1, last_attempt_id: attemptId });
    }
    rewards.push({ user_id: id, total_xp: 50 + strongCount * 15, current_streak: 0, longest_streak: 2 });
    labels.push({ user_id: id, at_risk: quits || !strong ? 1 : 0, at_risk_reason: quits ? 'low engagement' : strong ? null : 'low performance', risk_low_performance: strong ? 0 : 1, risk_low_engagement: quits ? 1 : 0, risk_declining: 0 });
  }
  await insert(conn, 'users', users); await insert(conn, 'assessment_attempts', attempts); await insert(conn, 'assessment_answers', answers);
  await insert(conn, 'learning_sessions', sessions); await insert(conn, 'topic_mastery', mastery); await insert(conn, 'user_rewards', rewards);
  const [cols] = await conn.query('SHOW COLUMNS FROM sim_labels');
  const req = cols.filter((c) => c.Null === 'NO' && c.Default === null && !/auto_increment/.test(c.Extra) && !(c.Field in labels[0]));
  await insert(conn, 'sim_labels', labels.map((l) => ({ ...l, ...Object.fromEntries(req.map((c) => [c.Field, /^enum/.test(c.Type) ? /'([^']+)'/.exec(c.Type)[1] : /int|dec|float|double/.test(c.Type) ? 0 : /date|time/.test(c.Type) ? at(1) : /json|text/.test(c.Type) ? '{}' : 'test'])) })));
}

/** Rows of the first version of the app (quizzes, resources): still served by the API. */
async function legacy(conn) {
  await insert(conn, 'learning_resources', [
    { id: 1, topic_id: 42, title: 'SQL cheat sheet', description: 'One page of SQL.', resource_type: 'PDF', resource_url: 'https://example.com/sql.pdf', difficulty: 'BEGINNER', duration: 10 },
    { id: 2, topic_id: 42, title: 'Joins explained', description: 'An article about joins.', resource_type: 'ARTICLE', resource_url: 'https://example.com/joins', difficulty: 'INTERMEDIATE', duration: 15 },
  ]);
  await insert(conn, 'quizzes', [{ id: 1, topic_id: 42, title: 'SQL basics quiz', description: 'Three questions.', difficulty: 'BEGINNER', time_limit: 600, total_questions: 3 }]);
  const q = (id, text, correct) => ({ id, quiz_id: 1, question_text: text, option_a: 'SELECT', option_b: 'INSERT', option_c: 'DELETE', option_d: 'UPDATE', correct_option: correct, difficulty: 'EASY', explanation: 'From the SQL lesson.' });
  await insert(conn, 'questions', [q(1, 'Which keyword reads rows?', 'A'), q(2, 'Which keyword adds rows?', 'B'), q(3, 'Which keyword removes rows?', 'C')]);
}

export async function seed(db, { name = DB_NAME, log = () => {}, content = true } = {}) {
  const conn = await connect({ target: db, name });
  try {
    await insert(conn, 'subjects', SUBJECTS.map((s) => ({ id: s.id, name: s.name, description: `${s.name} (test data)`, branch: s.branch, semester: s.semester, cycle: s.cycle ?? null, is_elective: s.is_elective ?? 0 })));
    await insert(conn, 'topics', TOPICS.map(([id, subject_id, n, difficulty, order_index]) => ({ id, subject_id, name: n, description: `${n} (test data)`, difficulty, order_index })));
    if (!content) return;
    for (const f of CONTENT_FILES) await must(db, 'load_content.mjs', [path.join(BACKEND, 'scripts/content', `${f}.json`)], { name });
    log(`content: ${CONTENT_FILES.length} files`);
    await must(db, 'load_tasks.mjs', [], { name });
    await must(db, 'load_videos.mjs', [path.join(BACKEND, 'scripts/content/videos_ise4.json'), '--no-verify'], { name });
    log((await must(db, 'verify_task_keys.mjs', ['--mark'], { name })).trim().split('\n').at(-1));
    await legacy(conn);
    await cohort(conn);
  } finally { await conn.end(); }
}
