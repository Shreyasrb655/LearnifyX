-- ============================================================
-- 13: Quests - one row per quest a user has completed.
-- The quest catalog and its live progress live in code
-- (backend/src/services/rewardService.js QUESTS); this table only
-- records completion so each quest's XP (and badge) is awarded once.
-- Purely additive. Safe to re-run (IF NOT EXISTS).
-- Recovery: C:\Users\Shreyas\learnifyx_db_backup_20261026_220903.sql
-- ============================================================

USE learnifyx_db;

CREATE TABLE IF NOT EXISTS user_quests (
  id           INT(11)     NOT NULL AUTO_INCREMENT,
  user_id      INT(11)     NOT NULL,
  quest_key    VARCHAR(48) NOT NULL,
  completed_at TIMESTAMP   NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uk_quests_user_quest (user_id, quest_key),
  CONSTRAINT fk_quests_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
