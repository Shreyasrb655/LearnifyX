-- ============================================================
-- Phase 1C: the order of a page's answers and hand-ins, kept in the database, so that a restarted server knows it too.
-- test_live_answers.answer_no: the page's number of the message that this row holds, also when it was emptied.
-- assessment_attempts.hand_in_no: the last hand-in of the page in use that could not be graded and was kept.
-- Both count for the page in use (assessment_attempts.active_page) and are emptied when the test is opened on another page.
-- NULL: not known (every row from before, and every test of a client that gives no numbers). Nothing is refused for it.
-- Purely additive, no backfill. Safe to re-run. The version before runs on these tables too: a rollback changes no table.
-- Run after 30 and before the new code. TiDB: tidb_31_answer_order.sql (deploy.ps1 step 3c).
-- ============================================================

USE learnifyx_db;

ALTER TABLE test_live_answers ADD COLUMN IF NOT EXISTS answer_no BIGINT NULL;
ALTER TABLE assessment_attempts ADD COLUMN IF NOT EXISTS hand_in_no BIGINT NULL;
