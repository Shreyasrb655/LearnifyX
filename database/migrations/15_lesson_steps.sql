-- Phase 1B: step-by-step lesson flow.
-- lessons.steps holds the ordered flow steps (concept | widget | checkpoint) as JSON.
-- NULL means the topic keeps the classic one-page lesson. Additive and re-runnable.
ALTER TABLE lessons
  ADD COLUMN IF NOT EXISTS steps JSON NULL COMMENT 'Ordered lesson flow steps; NULL = classic page' AFTER key_points;
