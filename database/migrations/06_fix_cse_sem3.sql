-- ============================================================
-- 06: Clean up CSE sem-3 (Path 1, step 3)
-- id 75: fix cut-off name. ids 74, 77: stray rows with nothing attached.
-- Ids 3 and 4 (which carry questions) are not touched.
-- Runs ONCE. Recovery: baseline-19oct tag + learnifyx_db_backup_20261019_153938.sql
-- ============================================================

USE learnifyx_db;

START TRANSACTION;

UPDATE subjects SET name = 'Logic Design and Computer Organization'
  WHERE id = 75 AND branch = 'CSE' AND semester = 3 AND name = 'Logic Design and Computer...';

DELETE FROM subjects WHERE id IN (74, 77) AND branch = 'CSE' AND semester = 3
  AND name IN ('Computer Organization', 'Programming')
  AND NOT EXISTS (SELECT 1 FROM topics WHERE subject_id IN (74, 77))
  AND NOT EXISTS (SELECT 1 FROM question_bank WHERE subject_id IN (74, 77))
  AND NOT EXISTS (SELECT 1 FROM user_subject_focus WHERE subject_id IN (74, 77));

COMMIT;
