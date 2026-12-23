USE learnifyx_db;
-- Phase 1C, the TiDB form of 30_beginner_access.sql: three nullable columns, one statement per line. Safe to re-run.
-- Run on TiDB after tidb_29 and before the new code (deploy.ps1 does both). No backfill; a rollback changes no table.
ALTER TABLE assessment_answers ADD COLUMN IF NOT EXISTS self_report VARCHAR(20) NULL;
ALTER TABLE test_live_answers ADD COLUMN IF NOT EXISTS self_report VARCHAR(20) NULL;
ALTER TABLE assessment_attempts ADD COLUMN IF NOT EXISTS addressed_count SMALLINT NULL;
