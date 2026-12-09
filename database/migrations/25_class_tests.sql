-- ============================================================
-- 25: Teacher-hosted class tests (branch class-tests).
-- class_tests: one scheduled test for a branch + semester: its questions (ordered id list as JSON
--   text, picked from the topic-test banks, text and visual), duration and start time.
--   status is 'scheduled' or 'cancelled'; live/finished come from starts_at + duration.
--   start_notified_at / results_notified_at: the "starting now" and "result ready" notifications
--   went out (so a restart never sends them twice).
-- assessment_attempts: kind 'class_test' + class_test_id; one attempt per student per class test
--   (unique index). Class tests never touch topic_mastery or KT.
-- Additive and safe to re-run. TiDB-compatible: one change per ALTER, no JSON functions.
-- ============================================================

CREATE TABLE IF NOT EXISTS class_tests (
  id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
  title VARCHAR(160) NOT NULL,
  subject_id INT NOT NULL,
  topic_ids LONGTEXT NULL COMMENT 'JSON array: the topic filter used when picking',
  question_ids LONGTEXT NOT NULL COMMENT 'JSON array: assessment_questions.id, in test order',
  duration_minutes INT NOT NULL,
  starts_at DATETIME NOT NULL,
  branch VARCHAR(20) NOT NULL,
  semester TINYINT UNSIGNED NOT NULL,
  status VARCHAR(20) NOT NULL DEFAULT 'scheduled',
  created_by INT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  cancelled_at DATETIME NULL,
  start_notified_at DATETIME NULL,
  results_notified_at DATETIME NULL,
  KEY idx_ct_starts (starts_at),
  KEY idx_ct_audience (branch, semester, starts_at),
  CONSTRAINT fk_ct_subject FOREIGN KEY (subject_id) REFERENCES subjects(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

ALTER TABLE assessment_attempts MODIFY COLUMN kind ENUM('evaluation','topic','class_test') NOT NULL;

ALTER TABLE assessment_attempts ADD COLUMN IF NOT EXISTS class_test_id INT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS uq_aa_class_test_user ON assessment_attempts (class_test_id, user_id);

-- MariaDB only (local): the old scope check allowed only 'evaluation' or a topic test with a topic.
-- TiDB does not keep CHECK constraints by default, so these two are not needed there.
ALTER TABLE assessment_attempts DROP CONSTRAINT IF EXISTS chk_aa_scope;
ALTER TABLE assessment_attempts ADD CONSTRAINT chk_aa_scope CHECK (kind = 'topic' AND topic_id IS NOT NULL OR kind IN ('evaluation', 'class_test'));
