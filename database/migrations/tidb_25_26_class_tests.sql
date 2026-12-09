-- ============================================================
-- TiDB (production) version of migrations 25 + 26 (branch class-tests).
-- Paste into the TiDB Cloud SQL editor and run the statements ONE BY ONE, in order, BEFORE
-- deploying the class-tests code (the new code reads these tables and columns).
-- Every statement is additive and safe to re-run. No JSON functions, no MariaDB-only syntax.
-- ============================================================

-- 1. Class tests
CREATE TABLE IF NOT EXISTS class_tests (
  id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
  title VARCHAR(160) NOT NULL,
  subject_id INT NOT NULL,
  topic_ids LONGTEXT NULL,
  question_ids LONGTEXT NOT NULL,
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
);

-- 2. Attempts: the new kind (appends one enum value; existing rows are untouched)
ALTER TABLE assessment_attempts MODIFY COLUMN kind ENUM('evaluation','topic','class_test') NOT NULL;

-- 3. Attempts: which class test
ALTER TABLE assessment_attempts ADD COLUMN IF NOT EXISTS class_test_id INT NULL;

-- 4. One attempt per student per class test
CREATE UNIQUE INDEX IF NOT EXISTS uq_aa_class_test_user ON assessment_attempts (class_test_id, user_id);

-- 5. Notifications (the bell)
CREATE TABLE IF NOT EXISTS notifications (
  id BIGINT NOT NULL AUTO_INCREMENT PRIMARY KEY,
  user_id INT NOT NULL,
  type VARCHAR(40) NOT NULL,
  title VARCHAR(200) NOT NULL,
  body VARCHAR(1000) NULL,
  link VARCHAR(500) NULL,
  ref_key VARCHAR(80) NULL,
  read_at DATETIME NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  KEY idx_nt_user (user_id, id),
  UNIQUE KEY uq_nt_user_ref (user_id, ref_key),
  CONSTRAINT fk_nt_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

-- 6. Announcements
CREATE TABLE IF NOT EXISTS announcements (
  id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
  title VARCHAR(200) NOT NULL,
  body VARCHAR(1000) NOT NULL,
  branch VARCHAR(20) NULL,
  semester TINYINT UNSIGNED NULL,
  recipients INT NOT NULL DEFAULT 0,
  sent_by INT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  KEY idx_an_created (created_at)
);

-- 7. Check (read-only): any CHECK constraint on assessment_attempts that still allows only
--    'evaluation' / 'topic'? TiDB normally does not keep CHECK constraints, so expect no rows.
--    If a row mentions kind, run statement 8 with its CONSTRAINT_NAME.
SELECT CONSTRAINT_NAME, CHECK_CLAUSE FROM information_schema.CHECK_CONSTRAINTS
 WHERE CONSTRAINT_SCHEMA = DATABASE() AND CHECK_CLAUSE LIKE '%kind%';

-- 8. Only if statement 7 returned a row (replace NAME_FROM_STEP_7):
-- ALTER TABLE assessment_attempts DROP CONSTRAINT NAME_FROM_STEP_7;

-- 9. Verify
SHOW COLUMNS FROM assessment_attempts LIKE 'kind';
SHOW COLUMNS FROM assessment_attempts LIKE 'class_test_id';
SELECT COUNT(*) AS class_tests FROM class_tests;
SELECT COUNT(*) AS notifications FROM notifications;
