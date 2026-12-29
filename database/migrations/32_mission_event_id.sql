-- ============================================================
-- Phase 6: one id per finished lesson step, made by the page when the step is played and sent with every try.
-- mission_events.event_id with the unique index: one play is one row, however often and in whatever order it arrives;
-- two plays are two rows, also when everything measured is the same.
-- NULL: a row from before, or a page opened before this release. NULLs never collide, so those rows are saved as always.
-- Purely additive, no backfill. Safe to re-run, also after a stop between the two. The version before runs on this
-- table too: a rollback changes no table, and the column and the index stay.
-- Run after 31 and before the new code. TiDB: tidb_32_mission_event_id.sql (deploy.ps1 step 3d).
-- ============================================================

USE learnifyx_db;

ALTER TABLE mission_events ADD COLUMN IF NOT EXISTS event_id VARCHAR(64) NULL;
CREATE UNIQUE INDEX IF NOT EXISTS uq_me_user_event ON mission_events (user_id, event_id);
