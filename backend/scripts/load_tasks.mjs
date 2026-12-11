// Loads the interactive task bank (src/tasks/bank.js) into assessment_questions with SOLVER-COMPUTED keys,
// then retires the old question types the evaluation, class tests and visual tests no longer use.
//   node scripts/load_tasks.mjs [--no-retire]      (DB_* env + DB_SSL=true for TiDB, like import_to_cloud.mjs)
// Idempotent: a task is matched by task_key. Back the database up first.
import dotenv from 'dotenv';
dotenv.config({ quiet: true });
const { default: pool } = await import('../src/config/database.js');
const { TASKS } = await import('../src/tasks/bank.js');
const { computeKey, toPresentation } = await import('../src/tasks/index.js');

// Evaluation questions kept for the 7 topics that have no new tasks: the existing interactive scene question.
const KEEP_EVAL = [
  { topic: 'Introduction to DBMS and Data Models', kinds: ['tap_rows'] },
  { topic: 'Informed Search and Heuristics', kinds: ['having_slider'] },
  { topic: 'Introduction to Machine Learning', kinds: ['having_slider'] },
];
const json = (v) => (v == null ? null : typeof v === 'string' ? JSON.parse(v) : v);

try {
  let added = 0; let updated = 0;
  for (const t of TASKS) {
    const [[topic]] = await pool.execute('SELECT id FROM topics WHERE name = ? LIMIT 1', [t.topic]);
    if (!topic) throw new Error(`Topic not found: ${t.topic}`);
    const key = await computeKey(t.kind, t.spec, t);
    const args = [topic.id, t.difficulty, t.prompt, JSON.stringify(toPresentation(t.kind, t.spec)), JSON.stringify(key), t.pool === 'eval' ? 1 : 0];
    const [[had]] = await pool.execute('SELECT id FROM assessment_questions WHERE task_key = ?', [t.id]);
    if (had) {
      await pool.execute(
        `UPDATE assessment_questions SET topic_id = ?, difficulty = ?, qtype = 'task', prompt = ?, options = NULL, presentation = ?, correct = ?, is_evaluation = ?, is_active = 1, task_verified = 0 WHERE id = ?`,
        [...args, had.id]);
      updated++;
    } else {
      await pool.execute(
        `INSERT INTO assessment_questions (topic_id, difficulty, qtype, prompt, options, presentation, correct, is_evaluation, is_active, task_key, task_verified, source)
         VALUES (?, ?, 'task', ?, NULL, ?, ?, ?, 1, ?, 0, 'manual')`, [...args, t.id]);
      added++;
    }
  }
  console.log(`tasks: ${added} added, ${updated} updated`);

  if (!process.argv.includes('--no-retire')) {
    const [old] = await pool.query(
      `SELECT q.id, q.is_evaluation, q.presentation, t.name AS topic FROM assessment_questions q JOIN topics t ON t.id = q.topic_id
        WHERE q.is_active = 1 AND q.qtype <> 'task' AND (q.is_evaluation = 1 OR q.presentation IS NOT NULL)`);
    const retire = old.filter((q) => {
      if (!q.is_evaluation) return true; // old visual test items: all banned kinds or hidden topics
      const kind = json(q.presentation)?.kind;
      return !KEEP_EVAL.some((k) => k.topic === q.topic && k.kinds.includes(kind));
    }).map((q) => q.id);
    if (retire.length) await pool.query('UPDATE assessment_questions SET is_active = 0 WHERE id IN (?)', [retire]);
    console.log(`retired ${retire.length} old questions (kept ${old.length - retire.length} evaluation scene questions); old results stay readable`);
  }
} finally { await pool.end(); }
