-- ============================================================
-- 23: The onboarding evaluation is required (branch eval-gate).
-- users.evaluation_cleared_at: when the student got past the evaluation gate (NULL = not yet).
-- users.evaluation_cleared_by: 'evaluation' (submitted one) or 'history' (exempted because they
--   already had test or learning history when the gate was introduced).
-- A completed evaluation attempt also clears the gate on its own (the server marks it on first
-- check). Migration 24 is the one-off exemption for students with history.
-- Additive and safe to re-run. TiDB-compatible: one column per ALTER, plain EXISTS subqueries,
-- no JSON functions, no GROUP BY.
-- ============================================================

ALTER TABLE users ADD COLUMN IF NOT EXISTS evaluation_cleared_at DATETIME NULL;
ALTER TABLE users ADD COLUMN IF NOT EXISTS evaluation_cleared_by VARCHAR(20) NULL;

-- Students who already submitted an evaluation.
UPDATE users u
SET u.evaluation_cleared_at = NOW(), u.evaluation_cleared_by = 'evaluation'
WHERE u.role = 'STUDENT' AND u.evaluation_cleared_at IS NULL
  AND EXISTS (SELECT 1 FROM assessment_attempts a
              WHERE a.user_id = u.id AND a.kind = 'evaluation' AND a.status = 'completed');
