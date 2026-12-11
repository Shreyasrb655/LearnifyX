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
// Prompts that pointed at another question or did not start with a capital.
const PROMPT_FIXES = {
  "dept column holds: HR, IT, HR, IT, Finance. What does SELECT COUNT(DISTINCT dept) FROM emp; return?": "A column named dept holds the values HR, IT, HR, IT, Finance. What does SELECT COUNT(DISTINCT dept) FROM emp; return?",
  "Visual: same tree. Drag the nodes into the order depth-first search expands them.": "A search tree is shown. Drag its nodes into the order depth-first search expands them.",
  "Visual: same crowd and test. Drag the bar to P(sick | +), in percent.": "A crowd is tested for a disease with the test shown. Drag the bar to P(sick | +), in percent.",
  "Visual: same confusion matrix. Drag the bar to the filter's precision.": "A spam filter's confusion matrix is shown. Drag the bar to the filter's precision."
};
const json = (v) => (v == null ? null : typeof v === 'string' ? JSON.parse(v) : v);

try {
  let added = 0; let updated = 0;
  for (const t of TASKS) {
    // The same topic name exists under other branches' subjects: the bank belongs to the ISE semester 4 course.
    const [[topic]] = await pool.execute(
      `SELECT t.id FROM topics t JOIN subjects s ON s.id = t.subject_id WHERE t.name = ? AND s.branch = 'ISE' AND s.semester = 4 ORDER BY t.id LIMIT 1`, [t.topic]);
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

  // 1.3: every prompt is self-contained and starts with a capital letter (old banks too).
  const [prompts] = await pool.query('SELECT id, prompt FROM assessment_questions');
  let fixed = 0;
  for (const q of prompts) {
    let next = PROMPT_FIXES[q.prompt] ?? q.prompt;
    next = next.replace(/^Visual:\s*/, '').replace(/^The same test \(/, 'A test (');
    next = next.charAt(0).toUpperCase() + next.slice(1);
    if (next !== q.prompt) { await pool.execute('UPDATE assessment_questions SET prompt = ? WHERE id = ?', [next, q.id]); fixed++; }
  }
  console.log(`prompts tidied: ${fixed}`);
} finally { await pool.end(); }
