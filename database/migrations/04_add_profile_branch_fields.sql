-- ============================================================
-- 04: Student branch / semester / cycle on student_profiles
-- Path 1, step 1. Signup needs somewhere to save a student's branch.
-- Runs ONCE. Recovery: baseline-19oct tag + learnifyx_db_backup_20261019_153938.sql
-- ============================================================

USE learnifyx_db;

ALTER TABLE student_profiles
  ADD COLUMN branch VARCHAR(20) NULL,
  ADD COLUMN semester TINYINT NULL,
  ADD COLUMN cycle ENUM('physics','chemistry') NULL;
