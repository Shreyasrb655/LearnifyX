// The time of an answer is never stored later than it was. DATETIME columns keep whole seconds: MariaDB (the
// laptop) cuts the fraction off, TiDB and MySQL round it, so 10:00:00.900 was stored as 10:00:01. Until that
// second the answers lay in the future and the roadmap was empty (GitHub run 18, second try).
import '../lib/unit-env.mjs';
import test, { mock } from 'node:test';
import assert from 'node:assert/strict';

const { gradeAttempt } = await import('../../backend/src/services/assessmentService.js');

const QUESTIONS = [11, 12, 13].map((id) => ({ id, topic_id: 45, topic_name: 'T', subject_name: 'S', qtype: 'mcq', options: '["A","B"]', presentation: null, correct: '"A"' }));
const answers = [{ question_id: 11, response: 'A' }, { question_id: 12, response: 'B' }]; // 13 is not answered
/** What a DATETIME(0) column holds afterwards on a database that rounds, as TiDB does. */
const storedByTidb = (d) => Math.round(d.getTime() / 1000) * 1000;

/** Hands in at a fixed moment; returns the answered_at values given to the database, in question order. */
async function answeredAt(iso, kind) {
  const attempt = { id: 7, user_id: 3, kind, test_pool: 'visual', status: 'in_progress', served_question_ids: '[11,12,13]', total_questions: 3 };
  const out = [];
  const run = async (sql, params = []) => {
    const m = /INSERT INTO assessment_answers\s*\(([^)]*)\)/.exec(sql);
    if (m) { out.push(params[m[1].split(',').findIndex((c) => c.trim() === 'answered_at')]); return [{}]; }
    if (/FROM assessment_attempts/.test(sql)) return [[attempt]];
    if (/FROM assessment_questions/.test(sql)) return [QUESTIONS];
    return [[]];
  };
  mock.timers.enable({ apis: ['Date'], now: new Date(iso) });
  try { await gradeAttempt(7, answers, { execute: run, query: run }); } finally { mock.timers.reset(); }
  return out;
}

test('answered_at is stored in whole seconds and never later than the real time', async () => {
  for (const kind of ['topic', 'class_test', 'evaluation']) for (const fraction of ['.900', '.500', '.999', '.499', '.001', '.000']) {
    const real = Date.parse(`2026-12-22T18:29:59${fraction}Z`);
    const [first, second, none] = await answeredAt(new Date(real).toISOString(), kind);
    assert.equal(none, null, 'a question that was not answered has no time');
    for (const t of [first, second]) {
      assert.ok(storedByTidb(t) <= real, `${kind}: answered at ${new Date(real).toISOString()}, stored as ${new Date(storedByTidb(t)).toISOString()}`);
      assert.equal(new Date(t).toISOString(), '2026-12-22T18:29:59.000Z'); // the same on every database
    }
  }
});
