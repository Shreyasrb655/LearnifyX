-- ============================================================
-- 10: Rewards - XP, streaks, badges, selected Koji skin
-- user_rewards: one row per user, created on first award.
-- user_badges: earned badges; the badge catalog lives in code
-- (backend/src/services/rewardService.js), as do the Koji skins,
-- whose "unlocked" is derived from total_xp at read time.
-- Purely additive. Safe to re-run (IF NOT EXISTS).
-- Recovery: C:\Users\Shreyas\learnifyx_db_backup_20261023_164147.sql
-- ============================================================

USE learnifyx_db;

CREATE TABLE IF NOT EXISTS user_rewards (
  id                 INT(11)     NOT NULL AUTO_INCREMENT,
  user_id            INT(11)     NOT NULL,
  total_xp           INT(11)     NOT NULL DEFAULT 0,
  current_streak     INT(11)     NOT NULL DEFAULT 0 COMMENT 'Consecutive days with a completed test',
  longest_streak     INT(11)     NOT NULL DEFAULT 0,
  last_active_date   DATE        NULL COMMENT 'Server-local date of the last completed test',
  selected_koji_skin VARCHAR(32) NOT NULL DEFAULT 'default',
  created_at         TIMESTAMP   NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at         TIMESTAMP   NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uk_rewards_user (user_id),
  CONSTRAINT fk_rewards_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS user_badges (
  id         INT(11)     NOT NULL AUTO_INCREMENT,
  user_id    INT(11)     NOT NULL,
  badge_key  VARCHAR(48) NOT NULL,
  earned_at  TIMESTAMP   NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uk_badges_user_badge (user_id, badge_key),
  CONSTRAINT fk_badges_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
