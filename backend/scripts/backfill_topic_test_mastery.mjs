// One-off backfill: mastery used to blend in the evaluation (0.4 weight, or 100% when no topic test),
// which inflated topics a student had never studied. Mastery is now topic-test only, so recompute every
// topic_mastery row from best_topic_test_score alone. evaluation_score is kept as the diagnostic.
// Usage (from backend/): node scripts/backfill_topic_test_mastery.mjs [--dry-run]
import pool from '../src/config/database.js';
import { computeMastery } from '../src/services/assessmentService.js';

const dryRun = process.argv.includes('--dry-run');
const num = (v) => (v === null || v === undefined ? null : Number(v));

const [rows] = await pool.execute(
  'SELECT user_id, topic_id, mastery_score, state, evaluation_score, best_topic_test_score FROM topic_mastery'
);

let changed = 0;
for (const row of rows) {
  const { mastery_score, state } = computeMastery({ bestTopicTestScore: num(row.best_topic_test_score) });
  if (num(row.mastery_score) === mastery_score && row.state === state) continue;
  changed++;
  console.log(`user ${row.user_id} topic ${row.topic_id}: mastery ${row.mastery_score}/${row.state} -> ${mastery_score}/${state}`
    + ` (eval ${row.evaluation_score ?? '-'}, best test ${row.best_topic_test_score ?? '-'})`);
  if (!dryRun) {
    await pool.execute(
      'UPDATE topic_mastery SET mastery_score = ?, state = ? WHERE user_id = ? AND topic_id = ?',
      [mastery_score, state, row.user_id, row.topic_id]
    );
  }
}
console.log(`\n${changed} of ${rows.length} rows ${dryRun ? 'would change' : 'updated'}`);
await pool.end();
