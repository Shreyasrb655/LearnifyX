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
-- Part 3.4: teacher messages in a live test (rows are deleted when the test ends).
CREATE TABLE IF NOT EXISTS test_messages (id INT AUTO_INCREMENT PRIMARY KEY, class_test_id INT NULL, attempt_id INT NULL, sender_id INT NULL, body VARCHAR(300) NOT NULL, created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP, KEY idx_tm_attempt (attempt_id), KEY idx_tm_class_test (class_test_id));
CREATE TABLE IF NOT EXISTS test_message_receipts (message_id INT NOT NULL, attempt_id INT NOT NULL, delivered_at DATETIME NULL, seen_at DATETIME NULL, PRIMARY KEY (message_id, attempt_id));
-- Part 3.2: one device per student (only the hash of the device id is stored), its log, and the on/off setting (no row = on).
ALTER TABLE users ADD COLUMN IF NOT EXISTS device_hash CHAR(64) NULL;
ALTER TABLE users ADD COLUMN IF NOT EXISTS device_label VARCHAR(120) NULL;
ALTER TABLE users ADD COLUMN IF NOT EXISTS device_registered_at DATETIME NULL;
CREATE TABLE IF NOT EXISTS device_lock_events (id INT AUTO_INCREMENT PRIMARY KEY, user_id INT NOT NULL, type VARCHAR(20) NOT NULL, device_label VARCHAR(120) NULL, ip VARCHAR(64) NULL, actor_id INT NULL, created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP, KEY idx_dle_user (user_id, type));
CREATE TABLE IF NOT EXISTS app_settings (name VARCHAR(40) PRIMARY KEY, value VARCHAR(255) NOT NULL);
-- Final pass A3 (new line): the last knowledge state the ML service returned per student, shown marked "updating..." while it is asleep.
CREATE TABLE IF NOT EXISTS kt_state_cache (user_id INT PRIMARY KEY, state LONGTEXT NOT NULL, updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP);
