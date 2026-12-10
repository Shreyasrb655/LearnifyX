-- class-fix Part 4: tab-switch policy for class tests.
-- class_tests.max_warnings: warnings a student gets before the test is auto-submitted (default 2;
-- leaving once more than that submits it). assessment_attempts.tab_switches: counted on the server
-- per attempt (so a refresh does not reset it); an admin "Reset warnings" sets it back to 0.
ALTER TABLE class_tests ADD COLUMN IF NOT EXISTS max_warnings TINYINT UNSIGNED NOT NULL DEFAULT 2;
ALTER TABLE assessment_attempts ADD COLUMN IF NOT EXISTS tab_switches INT NOT NULL DEFAULT 0;
