-- ============================================================
-- 21: Login sessions per device (Phase 13 A2).
-- user_sessions: one row per login (device/browser label, IP, last active). A JWT carries its
--   session id (sid); a revoked row (revoked_at set) makes that token invalid at once.
-- users.token_version: bumped by "Log out all other devices"; a token whose tv is older is
--   rejected, which also covers tokens issued before this migration (they carry no sid/tv).
-- Purely additive. Safe to re-run.
-- ============================================================

USE learnifyx_db;

ALTER TABLE users
  ADD COLUMN IF NOT EXISTS token_version INT NOT NULL DEFAULT 0;

CREATE TABLE IF NOT EXISTS user_sessions (
  id CHAR(32) NOT NULL PRIMARY KEY,
  user_id INT NOT NULL,
  device_label VARCHAR(120) NOT NULL,
  device_type ENUM('desktop','mobile','tablet','unknown') NOT NULL DEFAULT 'unknown',
  user_agent VARCHAR(512) NULL,
  ip VARCHAR(64) NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  last_active_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  expires_at DATETIME NOT NULL,
  revoked_at DATETIME NULL,
  revoked_reason VARCHAR(40) NULL,
  KEY idx_user_sessions_user (user_id, revoked_at, last_active_at),
  CONSTRAINT fk_user_sessions_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
