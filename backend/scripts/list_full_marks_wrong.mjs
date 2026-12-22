// Lists saved answers that were marked "not correct" and still got full marks (is_correct = 0 and
// partial_score = 1): search, robot and ordering answers with extra steps, saved before the grading fix.
// READ ONLY: one SELECT. It changes no score and prints ids only, no names or emails.
// Usage (from backend/): node scripts/list_full_marks_wrong.mjs
import pool from '../src/config/database.js';

try {
  const [rows] = await pool.query(
    `SELECT a.attempt_id, at.kind AS test_kind, at.status, at.score_pct, at.completed_at, a.question_id, a.position,
            q.qtype, q.task_key, a.topic_id, t.name AS topic
       FROM assessment_answers a
       JOIN assessment_attempts at ON at.id = a.attempt_id
       JOIN assessment_questions q ON q.id = a.question_id
       JOIN topics t ON t.id = a.topic_id
      WHERE a.is_correct = 0 AND a.partial_score = 1
      ORDER BY a.attempt_id, a.position`);
  for (const r of rows) {
    console.log(`attempt ${r.attempt_id} | ${r.test_kind} (${r.status}, ${r.score_pct == null ? 'no score' : `${Number(r.score_pct)}%`}, ${r.completed_at ? new Date(r.completed_at).toISOString() : 'not finished'})`
      + ` | topic ${r.topic_id} ${r.topic} | question ${r.position + 1}: ${r.qtype}${r.task_key ? ` ${r.task_key}` : ''} (id ${r.question_id})`);
  }
  const attempts = new Set(rows.map((r) => r.attempt_id)).size;
  console.log(`${rows.length} answer${rows.length === 1 ? '' : 's'} in ${attempts} attempt${attempts === 1 ? '' : 's'} marked not correct with full marks. Nothing was changed.`);
} catch (e) {
  console.error('Could not read the answers:', e.message);
  process.exitCode = 1;
} finally { await pool.end(); }
