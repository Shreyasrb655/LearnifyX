-- ============================================================
-- 18: Personalised learning (Phase 11)
-- (17 is the videos migration on branch `videos`, already applied to the
--  local DB; this file does not depend on it.)
--
-- lessons.approaches: per-topic content for the non-discovery approaches
--   (worked_example, problem_first, story, recap_drill) and the topic's
--   misconceptions with their remediation mini-lessons. NULL = the topic
--   only has the discovery approach (lessons.scene, unchanged).
-- mission_events: one row per scene mission finished or abandoned, with
--   its duration and wrong moves (feeds pace, engagement, effectiveness).
-- misconception_events: a tagged wrong move fired, or its mini-lesson ran.
-- approach_choices: every approach choice with its rule and reason
--   (rules, the effectiveness loop, or the student's own switch).
-- learner_profiles: the latest computed profile per student per topic.
--
-- Grading, scoring, topic_mastery and the ML models are untouched.
-- Purely additive. Safe to re-run (IF NOT EXISTS).
-- ============================================================

USE learnifyx_db;

ALTER TABLE lessons
  ADD COLUMN IF NOT EXISTS approaches JSON NULL
    COMMENT 'Phase 11 approach content + misconceptions; NULL = discovery only'
    AFTER scene;

CREATE TABLE IF NOT EXISTS mission_events (
  id INT AUTO_INCREMENT PRIMARY KEY,
  user_id INT NOT NULL,
  topic_id INT NOT NULL,
  approach ENUM('worked_example','discovery','problem_first','story','recap_drill') NOT NULL,
  chapter_id VARCHAR(64) NOT NULL,
  mission_id VARCHAR(64) NOT NULL,
  outcome ENUM('completed','abandoned') NOT NULL,
  duration_ms INT NOT NULL DEFAULT 0,
  wrong_moves INT NOT NULL DEFAULT 0,
  hints INT NOT NULL DEFAULT 0,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  KEY idx_me_user_topic (user_id, topic_id, created_at),
  KEY idx_me_mission (mission_id, outcome),
  CONSTRAINT fk_me_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  CONSTRAINT fk_me_topic FOREIGN KEY (topic_id) REFERENCES topics(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS misconception_events (
  id INT AUTO_INCREMENT PRIMARY KEY,
  user_id INT NOT NULL,
  topic_id INT NOT NULL,
  misconception_id VARCHAR(64) NOT NULL,
  event ENUM('fired','remediated') NOT NULL,
  approach ENUM('worked_example','discovery','problem_first','story','recap_drill') NULL,
  mission_id VARCHAR(64) NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  KEY idx_mc_user_topic (user_id, topic_id, misconception_id, created_at),
  CONSTRAINT fk_mc_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  CONSTRAINT fk_mc_topic FOREIGN KEY (topic_id) REFERENCES topics(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS approach_choices (
  id INT AUTO_INCREMENT PRIMARY KEY,
  user_id INT NOT NULL,
  topic_id INT NOT NULL,
  approach ENUM('worked_example','discovery','problem_first','story','recap_drill') NOT NULL,
  source ENUM('rules','effectiveness','student') NOT NULL,
  rule VARCHAR(32) NOT NULL,
  reason VARCHAR(500) NOT NULL,
  mastery_at_choice DECIMAL(5,2) NULL COMMENT 'topic_mastery.mastery_score when chosen (NULL = no test yet)',
  profile JSON NULL COMMENT 'the profile the choice was made from',
  created_at TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  KEY idx_ac_user_topic (user_id, topic_id, created_at),
  CONSTRAINT fk_ac_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  CONSTRAINT fk_ac_topic FOREIGN KEY (topic_id) REFERENCES topics(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS learner_profiles (
  user_id INT NOT NULL,
  topic_id INT NOT NULL,
  knowledge ENUM('unknown','weak','developing','strong') NOT NULL DEFAULT 'unknown',
  knowledge_score DECIMAL(5,2) NULL,
  knowledge_source VARCHAR(16) NULL COMMENT 'kt | topic_test | none',
  pace ENUM('unknown','slow','normal','fast') NOT NULL DEFAULT 'unknown',
  pace_ratio DECIMAL(6,3) NULL COMMENT 'student median mission time / cohort median',
  misconceptions JSON NULL,
  engagement JSON NULL,
  effectiveness JSON NULL,
  reasons JSON NULL,
  computed_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (user_id, topic_id),
  CONSTRAINT fk_lp_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  CONSTRAINT fk_lp_topic FOREIGN KEY (topic_id) REFERENCES topics(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
