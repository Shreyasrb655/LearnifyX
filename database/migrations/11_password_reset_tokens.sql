-- ============================================================
-- 11: Password reset by emailed link
-- The reset flow now emails a one-time link instead of a 6-digit
-- code. Only the SHA-256 hash of the link's token is stored, so a
-- leaked table cannot be replayed. reset_code becomes nullable and
-- is no longer written; existing rows are left as they are.
-- Purely additive. Safe to re-run (IF NOT EXISTS).
-- Recovery: C:\Users\Shreyas\learnifyx_db_backup_20261023_170710.sql
-- ============================================================

USE learnifyx_db;

ALTER TABLE password_resets
  MODIFY COLUMN reset_code VARCHAR(6) NULL,
  ADD COLUMN IF NOT EXISTS token_hash CHAR(64) NULL AFTER email,
  ADD UNIQUE INDEX IF NOT EXISTS uk_password_resets_token (token_hash);
