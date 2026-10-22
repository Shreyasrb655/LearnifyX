-- ============================================================
-- 09: Record which questions an attempt served
-- assessment_attempts.served_question_ids holds the ordered list
-- of assessment_questions.id chosen when the attempt started, so
-- a resume is stable and submit can reject unseen question ids.
-- Purely additive. Safe to re-run (IF NOT EXISTS).
-- Recovery: learnifyx_db-assess-20261022-214900.sql
-- ============================================================

USE learnifyx_db;

ALTER TABLE assessment_attempts
  ADD COLUMN IF NOT EXISTS served_question_ids JSON NULL
    COMMENT 'Ordered assessment_questions.id list served for this attempt'
    AFTER total_questions;
