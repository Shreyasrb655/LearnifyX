USE learnifyx_db;
-- Phase 1C, the TiDB form of 31_answer_order.sql: two nullable columns, one statement per line. Safe to re-run.
-- Run on TiDB after tidb_30 and before the new code (deploy.ps1 does all of them). No backfill; a rollback changes no table.
ALTER TABLE test_live_answers ADD COLUMN IF NOT EXISTS answer_no BIGINT NULL;
ALTER TABLE assessment_attempts ADD COLUMN IF NOT EXISTS hand_in_no BIGINT NULL;
