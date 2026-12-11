# BUGS.md: final pass bug hunt (branch logic-fixes, 11 Dec 2026)

Severity: critical (breaks the demo or leaks data), major (wrong result or a broken flow), minor (confusing or cosmetic).

| # | Area | Steps to reproduce | Severity | Status |
|---|---|---|---|---|
| 1 | Test suite (B1) | `node scripts/test_sessions.mjs` with the device lock on (the default): the second device's login is refused, so the script crashed; it also left its test student behind | minor | Fixed (see commit for B1): the script switches the lock off for its run, restores it, and deletes its student |
| 2 | Dashboard / subjects (B2) | Fresh student skips or never sees some evaluation topics, then opens the dashboard: the DBMS path said "2/2 topics started" and listed only the evaluated topics (DBMS has 5), and Progress said "Strong topics x/4" | major | Fixed (B2 commit): /assessments/mastery lists every topic of the student's own subjects, unassessed ones with no score |
| 3 | Admin student detail (B2) | Student finishes a topic test; their own dashboard shows the new knowledge but the admin student detail page kept the old value for 1 to 5 minutes (server cache) | minor | Fixed (B2 commit): the per-student KT state and trajectory are fetched fresh; only cohort-wide calls stay cached |
| 4 | Quests (B2) | Evaluation puts Normalization at "Strong"; the "Triple Mastery" quest said "reach Strong" but stayed 0/3, because it counts topic-test mastery | minor | Fixed (B2 commit): wording now "Master 3 topics (Strong in a topic test)" |
| 5 | At-risk (B2) | A student who registered today, took the evaluation and one lesson shows "High risk" (p 0.83) on the admin list | major | Not fixed: product decision (how to treat students with under a week of activity); listed in FINAL_REPORT_2.md |
| 6 | Bands (B2) | Topic-test score bands (Weak < 50, Strong >= 80) differ from knowledge bands (Weak < 62, Strong >= 80), so a 55% topic test reads "Developing" while knowledge 55 reads "Weak" | minor | Not fixed: product decision (one band system or two); listed in FINAL_REPORT_2.md |
| 7 | Lessons and knowledge (B2) | After a lesson the topic still shows the evaluation's starting level; KT only moves after a topic test, because lessons save no graded answers | minor | Not fixed: by design today (A2 rule: KT takes over once there are test answers); listed as a decision |
| 8 | Lesson page vs other screens (B2) | Student with KT knowledge 62.6 in Intelligent Agents: dashboard, progress and admin pages say "Knowledge 62", the lesson's approach line said "63 (Developing)"; an evaluation start of 57.5 read 57 vs 58 | minor | Fixed (B2 commit): the personalise reasons floor knowledge like every screen; test scores keep one decimal (66.7%) |
