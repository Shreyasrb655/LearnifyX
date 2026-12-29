USE learnifyx_db;
-- Phase 6, the TiDB form of 32_mission_event_id.sql: a nullable column and its unique index, one statement per line. Safe to re-run.
-- Run on TiDB after tidb_31 and before the new code (deploy.ps1 does all of them). No backfill; a rollback changes no table.
ALTER TABLE mission_events ADD COLUMN IF NOT EXISTS event_id VARCHAR(64) NULL;
CREATE UNIQUE INDEX IF NOT EXISTS uq_me_user_event ON mission_events (user_id, event_id);
