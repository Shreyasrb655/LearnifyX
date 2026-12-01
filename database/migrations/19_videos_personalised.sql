-- ============================================================
-- 19: Personalised videos (Phase 12), on top of migration 17.
-- Reuses 17's `videos` and `video_feedback` tables and only adds:
--   videos.misconception_id   the Phase 11 misconception a video fixes (e.g. bayes.inverse);
--                             it ranks first for a student in whom that misconception fired.
--   videos.source 'admin'     a video an admin added by URL (oEmbed-verified).
--   video_feedback.opened_at  the player modal was opened (watched_at = it stayed open 30 s+).
--   video_feedback.watch_seconds   longest time the modal stayed open.
--   video_feedback.context    where it was opened: topic | complete | results.
--   video_feedback.approach   the student's Phase 11 approach for the topic at the time.
--   video_feedback.score_before    the topic test score (topic_mastery.last_topic_test_score)
--                             when the video was watched; the next topic test after watched_at
--                             is the "after" score (read from assessment_attempts, not stored),
--                             so the grader is untouched.
-- Purely additive. Safe to re-run (IF NOT EXISTS; the ENUM change only widens it).
-- ============================================================

USE learnifyx_db;

ALTER TABLE videos
  ADD COLUMN IF NOT EXISTS misconception_id VARCHAR(64) NULL AFTER kind,
  MODIFY source ENUM('curated','youtube','admin') NOT NULL DEFAULT 'curated';

ALTER TABLE video_feedback
  ADD COLUMN IF NOT EXISTS opened_at TIMESTAMP NULL AFTER helpful,
  ADD COLUMN IF NOT EXISTS watch_seconds INT NULL AFTER watched_at,
  ADD COLUMN IF NOT EXISTS context ENUM('topic','complete','results') NULL AFTER watch_seconds,
  ADD COLUMN IF NOT EXISTS approach VARCHAR(32) NULL AFTER context,
  ADD COLUMN IF NOT EXISTS score_before DECIMAL(5,2) NULL AFTER approach;
