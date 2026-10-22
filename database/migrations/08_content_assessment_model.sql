-- ============================================================
-- 08: Content + multi-type assessment model
-- Five new tables for the blueprint flow (evaluation test ->
-- AI-led topic lesson -> end-of-topic test -> weak/strong):
-- lessons, assessment_questions, assessment_attempts,
-- assessment_answers, topic_mastery.
-- Purely additive: only references users, subjects, topics.
-- Old quizzes/questions/quiz_*/learning_progress/question_bank*
-- are untouched and keep serving the existing flow.
-- Safe to re-run (IF NOT EXISTS).
-- Recovery: base-sprint-start tag + learnifyx_db-20261022-180007.sql
-- ============================================================

USE learnifyx_db;

-- 1. lessons: one grounded lesson per topic, which Koji teaches from
CREATE TABLE IF NOT EXISTS lessons (
  id               INT(11)      NOT NULL AUTO_INCREMENT,
  topic_id         INT(11)      NOT NULL,
  title            VARCHAR(300) NOT NULL,
  summary          TEXT         NULL,
  body_md          LONGTEXT     NULL COMMENT 'Full lesson as markdown',
  sections         JSON         NULL COMMENT '[{heading, body_md}] ordered',
  worked_examples  JSON         NULL COMMENT '[{title, problem, solution_md}]',
  key_points       JSON         NULL COMMENT '["point", ...]',
  source           ENUM('manual','ai_generated','ai_reviewed') NOT NULL DEFAULT 'manual',
  version          INT(11)      NOT NULL DEFAULT 1,
  is_published     TINYINT(1)   NOT NULL DEFAULT 0,
  created_at       TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at       TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uk_lessons_topic (topic_id),
  CONSTRAINT fk_lessons_topic FOREIGN KEY (topic_id) REFERENCES topics (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 2. assessment_questions: multi-type question bank, per topic
CREATE TABLE IF NOT EXISTS assessment_questions (
  id           INT(11)     NOT NULL AUTO_INCREMENT,
  topic_id     INT(11)     NOT NULL,
  difficulty   ENUM('easy','medium','hard') NOT NULL DEFAULT 'medium',
  qtype        ENUM('mcq','multi','fill_blank','numeric','code_output','ordering') NOT NULL,
  prompt       TEXT        NOT NULL,
  options      JSON        NULL COMMENT '[{key:"A",text:"..."}]; NULL for fill_blank/numeric/code_output',
  correct      JSON        NOT NULL COMMENT 'mcq "A" | multi ["A","C"] | fill_blank ["ans1","ans2"] | numeric {value,tolerance,unit?} | code_output "expected" | ordering ["B","A","C"]',
  explanation  TEXT        NULL,
  source       ENUM('manual','ai_generated','ai_reviewed') NOT NULL DEFAULT 'manual',
  is_active    TINYINT(1)  NOT NULL DEFAULT 1,
  created_at   TIMESTAMP   NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at   TIMESTAMP   NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_aq_topic_active_diff (topic_id, is_active, difficulty),
  KEY idx_aq_qtype (qtype),
  CONSTRAINT fk_aq_topic FOREIGN KEY (topic_id) REFERENCES topics (id) ON DELETE CASCADE,
  CONSTRAINT chk_aq_options_by_type CHECK (
    (qtype IN ('mcq','multi','ordering')             AND options IS NOT NULL) OR
    (qtype IN ('fill_blank','numeric','code_output') AND options IS NULL)
  )
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 3. assessment_attempts: one row per evaluation test or end-of-topic test
CREATE TABLE IF NOT EXISTS assessment_attempts (
  id               INT(11)      NOT NULL AUTO_INCREMENT,
  user_id          INT(11)      NOT NULL,
  kind             ENUM('evaluation','topic') NOT NULL,
  subject_id       INT(11)      NULL COMMENT 'Optional scope for evaluation tests',
  topic_id         INT(11)      NULL COMMENT 'Required for topic tests',
  status           ENUM('in_progress','completed','abandoned') NOT NULL DEFAULT 'in_progress',
  total_questions  INT(11)      NOT NULL DEFAULT 0,
  correct_count    INT(11)      NOT NULL DEFAULT 0,
  score_pct        DECIMAL(5,2) NULL,
  time_taken       INT(11)      NULL COMMENT 'Seconds',
  started_at       TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
  completed_at     TIMESTAMP    NULL DEFAULT NULL,
  PRIMARY KEY (id),
  KEY idx_aa_user_kind (user_id, kind, started_at),
  KEY idx_aa_user_topic (user_id, topic_id),
  KEY idx_aa_subject (subject_id),
  KEY idx_aa_topic (topic_id),
  CONSTRAINT fk_aa_user    FOREIGN KEY (user_id)    REFERENCES users (id)    ON DELETE CASCADE,
  CONSTRAINT fk_aa_subject FOREIGN KEY (subject_id) REFERENCES subjects (id) ON DELETE CASCADE,
  CONSTRAINT fk_aa_topic   FOREIGN KEY (topic_id)   REFERENCES topics (id)   ON DELETE CASCADE,
  CONSTRAINT chk_aa_scope CHECK ((kind='topic' AND topic_id IS NOT NULL) OR (kind='evaluation'))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 4. assessment_answers: one row per question shown in an attempt (all qtypes)
CREATE TABLE IF NOT EXISTS assessment_answers (
  id             INT(11)      NOT NULL AUTO_INCREMENT,
  attempt_id     INT(11)      NOT NULL,
  question_id    INT(11)      NOT NULL,
  topic_id       INT(11)      NOT NULL COMMENT 'Copied from question, so evaluation results split per topic',
  position       INT(11)      NOT NULL DEFAULT 0,
  response       JSON         NULL COMMENT 'Same shape as assessment_questions.correct; NULL = skipped',
  is_correct     TINYINT(1)   NULL COMMENT 'NULL until graded',
  partial_score  DECIMAL(4,3) NULL COMMENT '0..1 for multi/ordering partial credit',
  time_taken     INT(11)      NULL COMMENT 'Seconds',
  answered_at    TIMESTAMP    NULL DEFAULT NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uk_ans_attempt_question (attempt_id, question_id),
  KEY idx_ans_question (question_id),
  KEY idx_ans_topic (topic_id),
  CONSTRAINT fk_ans_attempt  FOREIGN KEY (attempt_id)  REFERENCES assessment_attempts (id)  ON DELETE CASCADE,
  CONSTRAINT fk_ans_question FOREIGN KEY (question_id) REFERENCES assessment_questions (id) ON DELETE RESTRICT,
  CONSTRAINT fk_ans_topic    FOREIGN KEY (topic_id)    REFERENCES topics (id)               ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 5. topic_mastery: per user per topic weak/strong state, updated after each graded attempt
CREATE TABLE IF NOT EXISTS topic_mastery (
  id                     INT(11)      NOT NULL AUTO_INCREMENT,
  user_id                INT(11)      NOT NULL,
  topic_id               INT(11)      NOT NULL,
  mastery_score          DECIMAL(5,2) NOT NULL DEFAULT 0.00 COMMENT '0-100',
  state                  ENUM('unassessed','weak','developing','strong') NOT NULL DEFAULT 'unassessed',
  evaluation_score       DECIMAL(5,2) NULL COMMENT 'This topic''s % from the latest evaluation test',
  best_topic_test_score  DECIMAL(5,2) NULL,
  last_topic_test_score  DECIMAL(5,2) NULL,
  attempts_count         INT(11)      NOT NULL DEFAULT 0,
  last_attempt_id        INT(11)      NULL,
  lesson_completed_at    TIMESTAMP    NULL DEFAULT NULL,
  created_at             TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at             TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uk_tm_user_topic (user_id, topic_id),
  KEY idx_tm_user_state (user_id, state),
  KEY idx_tm_topic (topic_id),
  KEY idx_tm_last_attempt (last_attempt_id),
  CONSTRAINT fk_tm_user         FOREIGN KEY (user_id)         REFERENCES users (id)               ON DELETE CASCADE,
  CONSTRAINT fk_tm_topic        FOREIGN KEY (topic_id)        REFERENCES topics (id)              ON DELETE CASCADE,
  CONSTRAINT fk_tm_last_attempt FOREIGN KEY (last_attempt_id) REFERENCES assessment_attempts (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
