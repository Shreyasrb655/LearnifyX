-- ============================================================
-- 12: Separate evaluation question pool
-- assessment_questions.is_evaluation marks questions that belong
-- to the one-time diagnostic evaluation. The evaluation samples
-- only is_evaluation = TRUE; topic tests only FALSE, so the two
-- never overlap. Existing questions stay FALSE (topic tests).
-- Purely additive. Safe to re-run (IF NOT EXISTS).
-- Recovery: C:\Users\Shreyas\learnifyx_db_backup_20261026_204424.sql
-- ============================================================

USE learnifyx_db;

ALTER TABLE assessment_questions
  ADD COLUMN IF NOT EXISTS is_evaluation BOOLEAN NOT NULL DEFAULT FALSE
    COMMENT 'TRUE = evaluation (diagnostic) pool, FALSE = topic-test pool'
    AFTER is_active,
  ADD INDEX IF NOT EXISTS idx_aq_topic_pool (topic_id, is_evaluation, is_active);
