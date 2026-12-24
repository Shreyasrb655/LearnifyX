-- ============================================================
-- Phase 1C: "I don't know this yet" and beginner access.
-- self_report: what the student said about a question instead of answering it. NULL (every ordinary answer and every
--   row from before) or 'unsure'. An unsure row keeps response and is_correct NULL and partial_score 0, so nothing
--   that reads answers can take it for one. (test_live_answers.is_correct is NOT NULL: 0 there.)
-- addressed_count: real attempts plus "unsure" of an evaluation that was not accepted, written once at the hand-in and
--   only when it holds at least one "unsure". NULL on every other attempt, also the old ones: those never open lessons.
-- active_page: the page a running test is open on now, by a name that page made up. Only that one writes to the test. NULL:
--   opened by a client that gives no name.
-- current_pages: the page that saved something last and those that opened the test since (assessmentService.takeOver).
-- test_live_answers.page: the page that saved this answer, so an old draft can tell whether somebody else was there since.
-- Purely additive, no backfill. Safe to re-run. The version before runs on these tables too: a rollback changes no table.
-- Run before the new code. TiDB: tidb_30_beginner_access.sql (deploy.ps1 step 3).
-- ============================================================

USE learnifyx_db;

ALTER TABLE assessment_answers ADD COLUMN IF NOT EXISTS self_report VARCHAR(20) NULL;
ALTER TABLE test_live_answers ADD COLUMN IF NOT EXISTS self_report VARCHAR(20) NULL;
ALTER TABLE assessment_attempts ADD COLUMN IF NOT EXISTS addressed_count SMALLINT NULL;
ALTER TABLE assessment_attempts ADD COLUMN IF NOT EXISTS active_page VARCHAR(20) NULL;
ALTER TABLE assessment_attempts ADD COLUMN IF NOT EXISTS current_pages VARCHAR(255) NULL;
ALTER TABLE test_live_answers ADD COLUMN IF NOT EXISTS page VARCHAR(20) NULL;
