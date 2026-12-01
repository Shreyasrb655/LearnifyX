-- ============================================================
-- 20: Video level + pace ranking and understanding checks (Phase 12 ranking change).
-- videos: pace (how fast/compressed the teaching is), the concepts it covers, the prerequisites it
--   assumes, the reason for the classification, and who classified it (rules or an admin edit, so a
--   catalogue reload never overwrites an admin's level/pace).
-- video_checks: the 2-question ungraded understanding check after a watched video. Never touches
--   assessment_attempts, topic_mastery or the grader.
-- Purely additive. Safe to re-run.
-- ============================================================

USE learnifyx_db;

ALTER TABLE videos
  ADD COLUMN IF NOT EXISTS pace ENUM('slow','normal','dense') NULL AFTER level,
  ADD COLUMN IF NOT EXISTS concepts TEXT NULL AFTER misconception_id,
  ADD COLUMN IF NOT EXISTS prerequisites TEXT NULL AFTER concepts,
  ADD COLUMN IF NOT EXISTS class_reason TEXT NULL AFTER prerequisites,
  ADD COLUMN IF NOT EXISTS classified_by ENUM('rules','admin') NOT NULL DEFAULT 'rules' AFTER class_reason;

CREATE TABLE IF NOT EXISTS video_checks (
  id INT AUTO_INCREMENT PRIMARY KEY,
  student_id INT NOT NULL,
  video_id INT NOT NULL,
  topic_id INT NOT NULL,
  video_level ENUM('basic','intermediate','advanced') NOT NULL,
  question_ids TEXT NOT NULL,
  answers TEXT NOT NULL,
  correct INT NOT NULL,
  total INT NOT NULL,
  passed TINYINT(1) NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  KEY idx_video_checks_student_topic (student_id, topic_id, created_at),
  CONSTRAINT fk_video_checks_user FOREIGN KEY (student_id) REFERENCES users(id) ON DELETE CASCADE,
  CONSTRAINT fk_video_checks_video FOREIGN KEY (video_id) REFERENCES videos(id) ON DELETE CASCADE,
  CONSTRAINT fk_video_checks_topic FOREIGN KEY (topic_id) REFERENCES topics(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
