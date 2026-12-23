// Lists the saved SQL answers that were marked 0 because their run ended without a result ("The query took too
// long." or "The query could not be run."). Before docs/PHASE1_FINAL_REPORT.md fix 1 a slow server could cause
// that for a right answer. READ ONLY: SELECT statements, no score is changed. Prints ids and the query, no names.
//   node scripts/list_sql_timeouts.mjs            uses the database in backend/.env
import dotenv from 'dotenv';
dotenv.config({ quiet: true });
const { default: pool } = await import('../src/config/database.js');

try {
  const [rows] = await pool.query(
    `SELECT a.attempt_id, a.question_id, a.response, a.rubric, at.kind, at.status, at.score_pct, at.completed_at
       FROM assessment_answers a JOIN assessment_attempts at ON at.id = a.attempt_id
      WHERE a.partial_score = 0 AND (a.rubric LIKE '%The query took too long.%' OR a.rubric LIKE '%The query could not be run.%')
      ORDER BY a.attempt_id, a.question_id`);
  for (const r of rows) {
    const response = typeof r.response === 'string' ? JSON.parse(r.response) : r.response;
    const rubric = typeof r.rubric === 'string' ? r.rubric : JSON.stringify(r.rubric);
    console.log(`attempt ${r.attempt_id} (${r.kind}, ${r.status}, ${r.score_pct ?? '-'}%, ${r.completed_at ? new Date(r.completed_at).toISOString() : '-'}) question ${r.question_id}: `
      + `${/took too long/.test(rubric) ? 'took too long' : 'could not be run'}: ${String(response?.sql ?? '').replace(/\s+/g, ' ')}`);
  }
  console.log(`${rows.length} saved SQL answer${rows.length === 1 ? '' : 's'} without a result. Nothing was changed.`);
} finally { await pool.end(); }
