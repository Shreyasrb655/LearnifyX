-- ============================================================
-- 24: One-off exemption from the evaluation gate (branch eval-gate). Run after 23.
-- Students who already have test or learning history count as done: demo.student, the demo
-- personas (asha/rahul have topic tests; kiran/meera only scene missions + approach choices)
-- and the synthetic cohort. Marked evaluation_cleared_by = 'history'.
-- Students whose branch/semester has no evaluation questions need no mark: the server lets them
-- through with a notice for as long as there are none.
-- Safe to re-run (only touches students not yet cleared). TiDB-compatible.
-- ============================================================

UPDATE users u
SET u.evaluation_cleared_at = NOW(), u.evaluation_cleared_by = 'history'
WHERE u.role = 'STUDENT' AND u.evaluation_cleared_at IS NULL
  AND (
    EXISTS (SELECT 1 FROM assessment_attempts a WHERE a.user_id = u.id AND a.status = 'completed')
    OR EXISTS (SELECT 1 FROM mission_events m WHERE m.user_id = u.id)
    OR EXISTS (SELECT 1 FROM approach_choices c WHERE c.user_id = u.id)
    OR EXISTS (SELECT 1 FROM learning_progress p WHERE p.user_id = u.id)
  );

-- Check: how many students are cleared, and how.
SELECT COALESCE(evaluation_cleared_by, 'not yet') AS cleared_by, COUNT(*) AS students
FROM users WHERE role = 'STUDENT'
GROUP BY COALESCE(evaluation_cleared_by, 'not yet');
