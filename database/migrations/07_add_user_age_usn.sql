-- ============================================================
-- 07: Student age + USN on users
-- Registration redesign. branch/semester/cycle/first_name/last_name
-- already live on users; this adds only age and usn.
-- The student_profiles branch/semester/cycle columns from 04 are
-- dead and are deliberately left untouched.
-- Safe to re-run (IF NOT EXISTS). Multiple NULL usn values are
-- allowed by the UNIQUE index, so existing users are unaffected.
-- Recovery: baseline-19oct tag + learnifyx_db_backup_20261019_192803.sql
-- ============================================================

USE learnifyx_db;

ALTER TABLE users
  ADD COLUMN IF NOT EXISTS age INT NULL,
  ADD COLUMN IF NOT EXISTS usn VARCHAR(20) NULL;

ALTER TABLE users
  ADD UNIQUE INDEX IF NOT EXISTS uk_users_usn (usn);
