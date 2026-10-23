// One-off backfill: evaluations used to record a 0 evaluation_score for topics the student skipped
// entirely. Re-derive each topic_mastery.evaluation_score from the latest completed evaluation in
// which the student answered >= 1 question for that topic (NULL if none), then recompute mastery.
// Usage (from backend/): node scripts/fix_skipped_eval_mastery.mjs [--dry-run]
import pool from '../src/config/database.js';
import { computeMastery } from '../src/services/assessmentService.js';

const dryRun = process.argv.includes('--dry-run');
const num = (v) => (v === null || v === undefined ? null : Number(v));
const round2 = (n) => Math.round(n * 100) / 100;

const [rows] = await pool.execute(
  `SELECT user_id, topic_id, mastery_score, state, evaluation_score, best_topic_test_score
   FROM topic_mastery WHERE evaluation_score IS NOT NULL`
);

let changed = 0;
for (const row of rows) {
  // Per evaluation attempt: topic score over all served questions, and how many were answered.
  const [evals] = await pool.execute(
    `SELECT at.id, AVG(a.partial_score) AS score, SUM(a.response IS NOT NULL) AS answered
     FROM assessment_attempts at
     JOIN assessment_answers a ON a.attempt_id = at.id AND a.topic_id = ?
     WHERE at.user_id = ? AND at.kind = 'evaluation' AND at.status = 'completed'
     GROUP BY at.id
     ORDER BY at.completed_at DESC, at.id DESC`,
    [row.topic_id, row.user_id]
  );
  const latest = evals.find((e) => Number(e.answered) > 0);
  const evaluation = latest ? round2(Number(latest.score) * 100) : null;
  // Stored partial scores are rounded to 3 dp, so re-derived scores can drift by a few hundredths.
  const prev = num(row.evaluation_score);
  if (evaluation === prev || (evaluation !== null && prev !== null && Math.abs(evaluation - prev) < 0.1)) continue;

  const { mastery_score, state } = computeMastery({
    evaluationScore: evaluation,
    bestTopicTestScore: num(row.best_topic_test_score),
  });
  changed++;
  console.log(`user ${row.user_id} topic ${row.topic_id}: eval ${row.evaluation_score} -> ${evaluation}, `
    + `mastery ${row.mastery_score}/${row.state} -> ${mastery_score}/${state}`);
  if (!dryRun) {
    await pool.execute(
      `UPDATE topic_mastery SET evaluation_score = ?, mastery_score = ?, state = ?
       WHERE user_id = ? AND topic_id = ?`,
      [evaluation, mastery_score, state, row.user_id, row.topic_id]
    );
  }
}
console.log(`\n${changed} of ${rows.length} rows ${dryRun ? 'would change' : 'updated'}`);
await pool.end();
