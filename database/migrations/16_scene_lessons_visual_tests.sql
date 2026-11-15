-- ============================================================
-- 16: Scene lessons + visual topic tests (Phase 5)
-- lessons.scene: the chapter/mission scene lesson as JSON. NULL = the
--   topic keeps the step flow (lessons.steps) or the classic page.
-- assessment_questions.presentation: how a topic-test question is shown.
--   NULL = the standard topic-test pool (text question, as before).
--   Non-NULL = the topic's VISUAL test pool: a scene spec + interaction
--   that answers an existing qtype (multi / ordering / numeric / mcq).
--   It never holds the answer; `correct` stays server-side as before.
-- assessment_attempts.test_pool: which topic-test pool an attempt was
--   served from, so a running standard test and a running visual test
--   resume separately. Grading is unchanged.
-- Purely additive. Safe to re-run (IF NOT EXISTS).
-- Recovery: C:\Users\Shreyas\learnifyx_db_backup_20261115_213200.sql
-- ============================================================

USE learnifyx_db;

ALTER TABLE lessons
  ADD COLUMN IF NOT EXISTS scene JSON NULL
    COMMENT 'Scene lesson (chapters + missions); NULL = step flow / classic page'
    AFTER steps;

ALTER TABLE assessment_questions
  ADD COLUMN IF NOT EXISTS presentation JSON NULL
    COMMENT 'NULL = standard topic-test pool; non-NULL = visual pool (scene spec, never the answer)'
    AFTER options;

ALTER TABLE assessment_attempts
  ADD COLUMN IF NOT EXISTS test_pool ENUM('standard','visual') NOT NULL DEFAULT 'standard'
    COMMENT 'Topic-test pool this attempt was served from'
    AFTER kind;
