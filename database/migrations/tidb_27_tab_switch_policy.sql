-- ============================================================
-- TiDB (production) version of migration 27 (branch class-fix, Part 4: tab-switch policy).
-- Paste into the TiDB Cloud SQL editor and run the statements ONE BY ONE, in order, BEFORE
-- deploying the Part 4 code. Both are additive and safe to re-run.
-- ============================================================

-- 1. Warnings allowed per class test (default 2)
ALTER TABLE class_tests ADD COLUMN IF NOT EXISTS max_warnings TINYINT UNSIGNED NOT NULL DEFAULT 2;

-- 2. Tab switches counted per attempt
ALTER TABLE assessment_attempts ADD COLUMN IF NOT EXISTS tab_switches INT NOT NULL DEFAULT 0;

-- 3. Verify
SHOW COLUMNS FROM class_tests LIKE 'max_warnings';
SHOW COLUMNS FROM assessment_attempts LIKE 'tab_switches';
