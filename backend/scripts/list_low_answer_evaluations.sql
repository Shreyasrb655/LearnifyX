-- logic-fixes 2.7: students whose accepted evaluations all had under 60% of tasks answered. Read only.
SELECT u.id, CONCAT(u.first_name,' ',u.last_name) AS name, u.email, u.is_synthetic, x.attempts, x.best_answered_pct
FROM users u
JOIN (
  SELECT user_id, COUNT(*) AS attempts, MAX(answered * 100.0 / total) AS best_answered_pct
  FROM (
    SELECT at.id, at.user_id, at.total_questions AS total, SUM(a.response IS NOT NULL) AS answered
    FROM assessment_attempts at JOIN assessment_answers a ON a.attempt_id = at.id
    WHERE at.kind = 'evaluation' AND at.status = 'completed' AND at.total_questions > 0
    GROUP BY at.id, at.user_id, at.total_questions
  ) p
  GROUP BY user_id
) x ON x.user_id = u.id
WHERE x.best_answered_pct < 60
ORDER BY u.is_synthetic, u.id;
