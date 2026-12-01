-- ============================================================
-- 17: Personalized video recommendations (Phase 10)
-- videos: the per-topic catalogue. source='curated' rows come from
--   backend/scripts/content/videos_ise4.json (oEmbed-verified);
--   source='youtube' rows are the cached YouTube Data API fallback
--   (fetched_at drives the 7-day cache). approved=0 hides a row.
-- video_feedback: one row per student and video. watched_at is set when
--   the player is opened; helpful is NULL until thumbs up (1) / down (0).
-- Purely additive. Safe to re-run (IF NOT EXISTS).
-- Recovery: C:\Users\Shreyas\learnifyx_db_backup_20261122_201928.sql
-- ============================================================

USE learnifyx_db;

CREATE TABLE IF NOT EXISTS videos (
  id INT AUTO_INCREMENT PRIMARY KEY,
  topic_id INT NOT NULL,
  youtube_id VARCHAR(16) NOT NULL,
  title VARCHAR(255) NOT NULL,
  channel VARCHAR(255) NOT NULL,
  duration_sec INT NULL,
  level ENUM('basic','intermediate','advanced') NOT NULL DEFAULT 'basic',
  kind ENUM('explainer','worked_example','deep_dive','recap','motivation') NOT NULL DEFAULT 'explainer',
  source ENUM('curated','youtube') NOT NULL DEFAULT 'curated',
  approved TINYINT(1) NOT NULL DEFAULT 1,
  fetched_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_videos_topic_youtube (topic_id, youtube_id),
  KEY idx_videos_topic (topic_id, approved),
  CONSTRAINT fk_videos_topic FOREIGN KEY (topic_id) REFERENCES topics(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS video_feedback (
  id INT AUTO_INCREMENT PRIMARY KEY,
  student_id INT NOT NULL,
  video_id INT NOT NULL,
  helpful TINYINT(1) NULL,
  watched_at TIMESTAMP NULL,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uq_video_feedback (student_id, video_id),
  KEY idx_video_feedback_video (video_id, helpful),
  CONSTRAINT fk_video_feedback_user FOREIGN KEY (student_id) REFERENCES users(id) ON DELETE CASCADE,
  CONSTRAINT fk_video_feedback_video FOREIGN KEY (video_id) REFERENCES videos(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
