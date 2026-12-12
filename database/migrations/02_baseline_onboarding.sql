-- ============================================================
-- 02: Baseline that migrations 02 and 03 left out (reconstructed 12 Dec 2026)
-- The original 02 and 03 were never committed, so a new database could not be built from
-- schema.sql + migrations: 05 inserts into subjects.branch/semester/cycle/is_elective and 06 reads
-- question_bank and user_subject_focus, which nothing created. Definitions copied from the live schema.
-- Databases made before today already have all of this: every statement then does nothing.
-- One change per statement and IF [NOT] EXISTS throughout, so it runs on MariaDB and TiDB. Safe to re-run.
-- ============================================================

USE learnifyx_db;

ALTER TABLE users ADD COLUMN IF NOT EXISTS first_name VARCHAR(100) NULL AFTER id;
ALTER TABLE users ADD COLUMN IF NOT EXISTS last_name VARCHAR(100) NULL AFTER first_name;
ALTER TABLE users ADD COLUMN IF NOT EXISTS branch VARCHAR(20) NULL AFTER last_name;
ALTER TABLE users ADD COLUMN IF NOT EXISTS semester TINYINT UNSIGNED NULL AFTER branch;
ALTER TABLE users ADD COLUMN IF NOT EXISTS cycle ENUM('physics','chemistry') NULL AFTER semester;
ALTER TABLE users ADD COLUMN IF NOT EXISTS onboarding_completed TINYINT(1) NOT NULL DEFAULT 0;

ALTER TABLE subjects ADD COLUMN IF NOT EXISTS branch VARCHAR(20) NULL AFTER name;
ALTER TABLE subjects ADD COLUMN IF NOT EXISTS semester TINYINT UNSIGNED NULL AFTER branch;
ALTER TABLE subjects ADD COLUMN IF NOT EXISTS cycle ENUM('physics','chemistry') NULL AFTER semester;
ALTER TABLE subjects ADD COLUMN IF NOT EXISTS is_elective TINYINT(1) NOT NULL DEFAULT 0 AFTER cycle;
ALTER TABLE subjects ADD COLUMN IF NOT EXISTS needs_review TINYINT(1) NOT NULL DEFAULT 0;

-- The same subject name exists in several branches.
CREATE UNIQUE INDEX IF NOT EXISTS uk_subjects_branch_sem_cycle_name ON subjects (branch, semester, cycle, name);
DROP INDEX IF EXISTS uk_subjects_name ON subjects;

CREATE TABLE IF NOT EXISTS question_bank (
  id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
  subject_id INT NOT NULL,
  topic_id INT NOT NULL,
  question_text TEXT NOT NULL,
  difficulty ENUM('easy','medium','hard') NOT NULL DEFAULT 'medium',
  explanation TEXT NULL,
  is_active TINYINT(1) NOT NULL DEFAULT 1,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  KEY idx_qb_subject (subject_id),
  KEY idx_qb_topic (topic_id),
  KEY idx_qb_difficulty (difficulty),
  CONSTRAINT fk_qb_subject FOREIGN KEY (subject_id) REFERENCES subjects (id) ON DELETE CASCADE,
  CONSTRAINT fk_qb_topic FOREIGN KEY (topic_id) REFERENCES topics (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS question_bank_options (
  id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
  question_id INT NOT NULL,
  option_text TEXT NOT NULL,
  is_correct TINYINT(1) NOT NULL DEFAULT 0,
  option_order INT NOT NULL DEFAULT 0,
  KEY idx_qbo_question (question_id),
  CONSTRAINT fk_qbo_question FOREIGN KEY (question_id) REFERENCES question_bank (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS user_subject_focus (
  id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
  user_id INT NOT NULL,
  subject_id INT NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY unique_user_subject (user_id, subject_id),
  KEY idx_usf_subject (subject_id),
  CONSTRAINT fk_usf_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE,
  CONSTRAINT fk_usf_subject FOREIGN KEY (subject_id) REFERENCES subjects (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
