# PROGRESS (branch logic-fixes). Tick only when finished, verified and committed.

BUILD ORDER (approved): 3.5 -> Part 1 -> Part 2 -> 3.1/3.3/3.4 -> 3.2 last. SQL file: database/migrations/tidb_29_logic_fixes.sql. Server SQL grading: sql.js in worker_thread + terminate on timeout, capped rows/length, no node:sqlite. Topics 41,44,48,49 'Not assessed' until after demo. class-fix abandoned.

Backup: C:\Users\Shreyas\learnifyx_db_backup_20261211_084625.sql

## Part 0
- [x] 0.1 AUDIT.md
- [x] 0.2 scene interactions + task proposals
- [x] 0.3 other topics' evaluation questions
- [x] 0.4 PART0_REPORT.md written; waiting for "approved"

## Part 1: interactive task engine
- [x] 1.1 shared task component per kind (mobile first; 360px checked in browser)
- [x] 1.2 no hints / no reveal / Steve blind / Reset per task
- [x] 1.3 self-contained prompts (all banks)
- [x] 1.4 solvers + scripts/verify_task_keys.mjs 100% (20/20)
- [x] 1.5 step-wise grading, rubric, trace view
- [x] 1.6 class-test creation by topic + count, verified bank only, shuffle (scripts/test_logic_fixes.mjs 15/15)
- [x] 1.7 evaluation + topic visual tests interactive only (scripts/test_logic_fixes.mjs)

## Part 2: evidence rules
- [x] 2.1 answered = real action
- [x] 2.2 evaluation 60% acceptance (7 of 11 accepted, 6 rejected)
- [x] 2.3 "Not assessed"
- [x] 2.4 Knowledge label + info tip
- [x] 2.5 dashboard strong claim + empty states
- [x] 2.6 "Not attempted · 0/M", answered vs score
- [x] 2.7 list of <60% accepted evaluations (report only) (local: 0 of 176; query in backend/scripts/list_low_answer_evaluations.sql)

## Part 3: live monitoring, device lock, messages, loading
- [x] 3.1 live monitor fields (scripts/test_live_tests.mjs; browser check in final verify)
- [x] 3.2 single-device login (scripts/test_logic_fixes.mjs; browser check in final verify)
- [x] 3.3 tab switching re-verify (added desktop blur > 2 s; server policy in test_live_tests.mjs; browser check in final verify)
- [x] 3.4 teacher → student messages (test_live_tests.mjs; browser check in final verify)
- [x] 3.5 live-test loading bug (commit logic-fixes 3.5; evidence: backend/scripts/test_live_schedule.mjs passed with DB_TIMEZONE unset, +00:00, +05:30; tidb_audit 0/0)

## Final
- [x] SQL file database/migrations/tidb_29_logic_fixes.sql + tidb_audit.mjs (0/0)
- [x] FINAL VERIFY + FINAL_REPORT.md; test data deleted

# FINAL PASS (started 2026-12-11 21:00 IST). Resume from the first unticked item.

Backup: C:\Users\Shreyas\learnifyx_db_backup_20261211_210023.sql

## Part A
- [x] A1 UCS unique path + tie check in verify_task_keys
- [x] A2 evaluation-only topic level agrees everywhere
- [x] A3 ML asleep shows last stored knowledge + "updating..."
- [x] A4 test_class_tests.mjs + seed scripts for task types
- [x] A5 monitor live score wording with partial marks

## Part B (findings in BUGS.md)
- [x] B1 automated suites
- [x] B2 consistency audit
- [x] B3 role and access (63 admin routes 403 with a student token, 101 routes 401 without one, forged tokens 401, 28 learning routes gated, IDOR on attempts, class tests, sessions, notifications, logins: all 404; driver kt/fp/b3_access.mjs)
- [x] B4 test-taking edge cases (refresh keeps answers + server timer, two tabs one attempt, +5 min live, back button, blur warning, Reset clears server copy, fast taps, double submit, offline answer + offline submit, teacher End, timer end, late join, ended link, API double submits; driver kt/fp/b4_edges.mjs)
- [x] B5 task engine layouts + SQL safety (4 kinds x 360/390/768/desktop/landscape: no sideways scroll, buttons >= 44px, no overlapping text; Undo/Reset per kind; 13 unsafe or broken queries in the browser and 15 on the server; driver kt/fp/b5_tasks.mjs)
- [x] B6 live monitor and messages (5 students at once, XSS text shown as text on both sides, one-student message reaches no one else, message-to-all once each, teacher refresh, finished rows show no Online, closed socket shows Disconnected; driver kt/fp/b6_live.mjs)
- [x] B7 device lock (first login registers, incognito refused with the message on the login page + teacher bell, cleared localStorage or cookie still allowed, both cleared refused, reset ends the old session and frees the next device, lock off/on, admin on two devices; driver kt/fp/b7_device.mjs)
- [x] B8 auth and sessions (wrong password message, logout, expired token API + page, token_version bump, password reset signs out, single-use link, 9 registration validation cases, empty register form; driver kt/fp/b8_auth.mjs; sleeping server in B10)
- [x] B9 every page 360px + desktop (14 student, 17 admin, 6 public pages x 360/desktop x light/dark + empty-state student: 161 checks, 0 console errors, 0 failed requests, 0 5xx in the backend log, no undefined/NaN/null/[object Object]/raw ids, no sideways scroll; empty states make no false claims; driver kt/fp/b9_pages.mjs)
- [x] B10 cold start and failure (ML down: dashboard, progress, subjects, topic, admin detail, admin list and overview keep last values with "updating"; API asleep with Render 503s or network errors: "Waking the server...", no sign-out, recovers alone; sign-in on a sleeping server; submit while asleep then after; slow 3G on a production build: page 13 s, SQL engine 14 s, submit ok; driver kt/fp/b10_cold.mjs PHASE=ml|sleep|3g)
- [x] B11 TiDB compatibility (tidb_audit now scans src, scripts and ml-service/app: 163 files, 0 errors, 0 warnings; all suites + every desktop page run with TiDB's sql_mode (ONLY_FULL_GROUP_BY, STRICT_TRANS_TABLES, ERROR_FOR_DIVISION_BY_ZERO) on local MariaDB, 2 GROUP BY shapes fixed, then 0 SQL errors; sql_mode restored; time: both services set DB_TIMEZONE +05:30 in render.yaml, day boundaries are IST, JS compares instants)
- [x] B12 content (23 servable items, 11 in the evaluation: all prompts capitalised, full sentences, self-contained, no cross-references; each task kind sits in its right subject and topic; 7 topics with no verified tasks: topic test start 404, no attempt rows, class test picker hides them and the API refuses them (400); the evaluation draws only topics with items; driver kt/fp/b12_content.mjs, 101 checks; no findings)

## Part C
- [x] C1 backend/scripts/smoke_live.mjs (21 steps; run on local :5000: ALL PASSED; delete via the admin API checked; prompts for teacher sign-in with hidden password, or prints the SQL)
- [x] C2 SMOKE_TEST.md (how to run smoke_live + 10-step phone + laptop checklist)

## Final
- [x] test data deleted (2 users, 1 class test, 52 device-log rows, 17 cache rows; device lock on; 0 test users or class tests left), all suites rerun green, FINAL_REPORT_2.md written

## Decisions (11 Dec 2026, evening)
- [x] 1 at-risk "Too new to tell" under 7 days (92f1dc0)
- [x] 2 test scores as numbers only, quest wording (07d2d53)
- [x] 3 late submits: 2 min grace, then saved + marked Late (2437309)
- [x] 4 "Joined (incl. finished in last 30 min)", empty Progress wording (9977166)
- [x] 5 deleting a student removes kt_state_cache + device_lock_events rows (dcc8568)
- [x] 6 smoke_live unchanged checks, 21/21; all suites + tidb_audit green; FINAL_REPORT_2.md "Decisions applied"

# TEST SUITE (branch test-suite, started 2026-12-12 07:06 IST). Resume from the first unticked item.

Backup: C:\Users\Shreyas\learnifyx_db_backup_20261212_070648.sql
Rules: learnifyx_test only, external services mocked, fix the app and not the test, nothing pushed. Bugs in BUGS_2.md.

## Part 0
- [x] 0.1 Inventory of routes, socket events, pages, ML endpoints, migrations, content, scripts (tests/inventory.mjs, TEST_PLAN.md)

## Part 1
- [x] 1.1 One command, summary table, JUnit/HTML report, exit code
- [x] 1.2 --db=local and --db=tidb (tidb target runs in CI only: no Docker here)
- [x] 1.3 GitHub Actions workflow (.github/workflows/tests.yml; not run yet: nothing pushed)
- [x] 1.4 Coverage gates + backend line coverage (tests/gates; services 96.8%)

## Part 2
- [x] 2.1 DB and migrations
- [x] 2.2 API, every route
- [x] 2.3 Business logic
- [x] 2.4 Live tests and sockets
- [x] 2.5 Auth and device lock (tests/api/auth.test.mjs; sleeping-server retry in tests/e2e/teacher.spec.mjs)
- [x] 2.6 ML service
- [x] 2.7 E2E (pages, journey in chromium + webkit-iphone, teacher)
- [x] 2.8 Content
- [x] 2.9 Security basics (tests/api/security, jwt, probes; tests/e2e/bundle; XSS rendered as text in tests/e2e/teacher)
- [x] 2.10 Accessibility (tests/e2e/a11y: 0 violations on 12 pages x 2 widths)

## Part 3
- [ ] 3.1 Run on local and TiDB, fix every bug (BUGS_2.md)
- [ ] 3.2 Three runs in a row
- [x] 3.3 test:live runs the three live scripts (tests/live-site.mjs; not run against the live site)
- [x] 3.4 TESTING.md
- [x] FINAL_REPORT_3.md

# PERSONALISE FIXES (branch personalise-fixes off master 8ff4602, started 2026-12-21). Tick when done, verified, committed.

Backup: C:\Users\Shreyas\learnifyx_db_backup_20261221_182454.sql

- [x] 1 Split the weak band: < 45 worked examples (full demo), 45-61 guided worked examples (faded demo); same rule in approach selector, video ranker, dashboard reasons
- [x] 2 Roadmap / today's lesson reasons match the real level (topicReason.js, ML reco reasons)
- [x] 3 One-item topics (Intro DBMS, Informed Search, ML): rule left as is, viva note in the report (their only items are visual tap_rows / having_slider items; the task engine has no solver kind for them: a second verified item needs a new task kind)
- [x] 4 Submit dialog wording (evaluation vs topic/class tests)
- [x] 5 Dashboard stuck after the evaluation + test (cause: Render ML_SERVICE_TIMEOUT_MS 30 s > browser 25 s, ML asleep after the evaluation; fix: student reads wait 8 s then stale state, ML woken on submit, stale re-ask every 10 s; tests/unit/ml-wait.test.mjs)
- [x] 6 Steve chat models: key fine (54 models listed); flash models 503 high demand / hung; lite models added, no same-model retry, one reason per model + summary line; scripts/check_steve_models.mjs
- [x] 7 Steve bubble contrast (AA, light + dark): caption measured >= 6.04 on all 11 topics, 360 + desktop, light + dark; real failures: the "Steve suggests" label (dark topic ink on the gradient, 1.0-1.4:1) and no solid colour under the gradient (a dropped image left white on the pale wash); fix: fallback 95209b (7.1:1) + children inherit the bubble ink; tests/unit/bubble-contrast.test.mjs
- [x] VERIFY 3 throwaway students (weak / average / strong), table, 360 px + desktop shots (C:\Users\Shreyas\learnifyx_pf_shots)
- [x] VERIFY full suite (8/8 suites green), verify_task_keys 20/20, tidb_audit 0/0; throwaway students 2667-2670 deleted
- [x] REPORT (PERSONALISE_FIXES_REPORT.md)
- [x] FOLLOW-UP mobile overlap: --fixed-bottom padding, worked card clears the dock, tests/e2e/overlap.spec.mjs 14/14; videos 447-452 unapproved locally
