import pool from '../config/database.js';

/**
 * The onboarding evaluation powers all personalisation, so a STUDENT must complete it before any
 * learning API answers (branch eval-gate). Admins are never gated.
 *
 * A student is through the gate when:
 *   - users.evaluation_cleared_at is set ('evaluation' = submitted one, 'history' = exempted by
 *     migration 23 because they already had test or learning history), or
 *   - they have a completed evaluation attempt (marked on first check), or
 *   - their branch + semester has no evaluation questions yet ('no_content': let through, with a notice).
 * A student without a branch or semester is gated ('profile_incomplete'): they set it in Profile first.
 */

export const GATE_MESSAGE = 'Take a short check first so Steve can personalise your lessons';
export const NO_CONTENT_NOTICE = "There's no evaluation for your branch and semester yet, so your lessons start at the usual level. Steve will learn from your topic tests instead.";

// Once through, a student stays through: remember it so the gate costs no query per request.
const cleared = new Set();

/** Mark a student through the gate after they submit an evaluation (inside the submit transaction). */
export async function markEvaluationCleared(conn, userId, by = 'evaluation') {
  await conn.execute(
    `UPDATE users SET evaluation_cleared_at = NOW(), evaluation_cleared_by = ?
     WHERE id = ? AND evaluation_cleared_at IS NULL`,
    [by, userId]
  );
  // Not cached here: inside a transaction it may still roll back. The next check reads and caches it.
}

async function hasEvaluationContent(branch, semester) {
  const [[row]] = await pool.execute(
    `SELECT 1 AS ok FROM assessment_questions q
     JOIN topics t ON t.id = q.topic_id
     JOIN subjects s ON s.id = t.subject_id
     WHERE s.branch = ? AND s.semester = ? AND q.is_active = 1 AND q.is_evaluation = 1 AND q.presentation IS NOT NULL
     LIMIT 1`,
    [branch, semester]
  );
  return Boolean(row);
}

/**
 * { required, reason, message?, notice?, in_progress? }
 * reason: admin | done | exempt | no_content | profile_incomplete | required
 */
export async function evaluationGateStatus(userId, role = 'STUDENT') {
  if (role !== 'STUDENT') return { required: false, reason: 'admin' };
  const id = Number(userId);
  if (cleared.has(id)) return { required: false, reason: 'done' };

  const [[user]] = await pool.execute(
    'SELECT branch, semester, evaluation_cleared_at, evaluation_cleared_by FROM users WHERE id = ?', [id]
  );
  if (!user) return { required: true, reason: 'required', message: GATE_MESSAGE };
  if (user.evaluation_cleared_at) {
    cleared.add(id);
    return { required: false, reason: user.evaluation_cleared_by === 'history' ? 'exempt' : 'done' };
  }

  const [[done]] = await pool.execute(
    `SELECT 1 AS ok FROM assessment_attempts WHERE user_id = ? AND kind = 'evaluation' AND status = 'completed' LIMIT 1`, [id]
  );
  if (done) {
    await markEvaluationCleared(pool, id);
    cleared.add(id);
    return { required: false, reason: 'done' };
  }

  if (!user.branch || !user.semester) {
    return { required: true, reason: 'profile_incomplete', message: GATE_MESSAGE };
  }
  // Not cached: content may be added for this branch/semester later, and then the gate applies.
  if (!(await hasEvaluationContent(user.branch, user.semester))) {
    return { required: false, reason: 'no_content', notice: NO_CONTENT_NOTICE };
  }

  const [[open]] = await pool.execute(
    `SELECT 1 AS ok FROM assessment_attempts WHERE user_id = ? AND kind = 'evaluation' AND status = 'in_progress' LIMIT 1`, [id]
  );
  return { required: true, reason: 'required', message: GATE_MESSAGE, in_progress: Boolean(open) };
}

/** For tests and admin tools that change a student's state directly in the DB. */
export function forgetEvaluationGate(userId) {
  if (userId == null) cleared.clear();
  else cleared.delete(Number(userId));
}
