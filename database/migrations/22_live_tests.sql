-- ============================================================
-- 22: Live test monitoring (Phase 13 C).
-- assessment_attempts: a time limit for monitored tests (evaluation, topic visual tests), the time
--   an admin added, and who ended the test early (if anyone).
-- test_events: every live event of a monitored test (started, answered, focus lost/regained, idle,
--   disconnected/reconnected, time added, ended by admin, submitted), so a reload of the admin
--   "Live tests" page rebuilds the live view. actor_id is the admin for admin actions.
-- test_live_answers: the latest answer per question while the test runs (for the running score and
--   for "end test", which submits these through the normal grader).
-- Purely additive. Safe to re-run.
-- ============================================================

USE learnifyx_db;

ALTER TABLE assessment_attempts
  ADD COLUMN IF NOT EXISTS time_limit_seconds INT NULL COMMENT 'NULL = untimed',
  ADD COLUMN IF NOT EXISTS extra_seconds INT NOT NULL DEFAULT 0 COMMENT 'Time added by an admin',
  ADD COLUMN IF NOT EXISTS ended_by INT NULL COMMENT 'Admin who ended the test early',
  ADD COLUMN IF NOT EXISTS ended_reason VARCHAR(40) NULL;

CREATE TABLE IF NOT EXISTS test_events (
  id BIGINT NOT NULL AUTO_INCREMENT PRIMARY KEY,
  attempt_id INT NOT NULL,
  user_id INT NOT NULL,
  type VARCHAR(32) NOT NULL,
  payload LONGTEXT CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NULL CHECK (payload IS NULL OR json_valid(payload)),
  actor_id INT NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  KEY idx_te_attempt (attempt_id, id),
  KEY idx_te_created (created_at),
  CONSTRAINT fk_te_attempt FOREIGN KEY (attempt_id) REFERENCES assessment_attempts(id) ON DELETE CASCADE,
  CONSTRAINT fk_te_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS test_live_answers (
  attempt_id INT NOT NULL,
  question_id INT NOT NULL,
  question_index INT NOT NULL,
  response LONGTEXT CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NULL CHECK (response IS NULL OR json_valid(response)),
  is_correct TINYINT(1) NOT NULL DEFAULT 0,
  partial_score DECIMAL(4,3) NOT NULL DEFAULT 0,
  updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (attempt_id, question_id),
  CONSTRAINT fk_tla_attempt FOREIGN KEY (attempt_id) REFERENCES assessment_attempts(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Added before merge: the grader's partial score, so the live score uses the same formula as the final one.
ALTER TABLE test_live_answers
  ADD COLUMN IF NOT EXISTS partial_score DECIMAL(4,3) NOT NULL DEFAULT 0 AFTER is_correct;
