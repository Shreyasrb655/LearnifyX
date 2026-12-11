USE learnifyx_db;
-- logic-fixes: ONE file for every schema change of the branch. One statement per line. Safe to re-run.
-- Run on TiDB after tidb_27 (it does NOT depend on class-fix's migration 28, which is abandoned).
-- Part 1: interactive tasks (qtype 'task'; the enum keeps the two class-fix values so a database that already has them is unchanged).
ALTER TABLE assessment_questions MODIFY COLUMN qtype ENUM('mcq','multi','fill_blank','numeric','code_output','ordering','descriptive','sql_query','task') NOT NULL;
ALTER TABLE assessment_questions ADD COLUMN IF NOT EXISTS task_key VARCHAR(40) NULL;
ALTER TABLE assessment_questions ADD COLUMN IF NOT EXISTS task_verified TINYINT(1) NOT NULL DEFAULT 0;
ALTER TABLE assessment_answers ADD COLUMN IF NOT EXISTS rubric LONGTEXT NULL;
ALTER TABLE class_tests ADD COLUMN IF NOT EXISTS task_count TINYINT UNSIGNED NULL;
-- MariaDB (local) only: the options-by-type CHECK must allow 'task' (TiDB does not keep this CHECK, skip these two lines there).
ALTER TABLE assessment_questions DROP CONSTRAINT IF EXISTS chk_aq_options_by_type;
ALTER TABLE assessment_questions ADD CONSTRAINT chk_aq_options_by_type CHECK (qtype IN ('mcq','multi','ordering') AND options IS NOT NULL OR qtype IN ('fill_blank','numeric','code_output','descriptive','sql_query','task') AND options IS NULL);
