# Final pass: report (11 Dec 2026)

Branch `logic-fixes`, one commit per fix (e1b29b5 to e61b2b6, then the decisions 92f1dc0 to dcc8568). **Nothing is pushed** and master is untouched.
- Local DB backup taken first: `C:\Users\Shreyas\learnifyx_db_backup_20261211_210023.sql`.
- All test students, class tests and their rows are deleted, and the device lock is back **on**.
- Every numbered item is ticked in PROGRESS.md (section "FINAL PASS"). Every finding is in BUGS.md.

## One-command deploy (12 Dec 2026)

Run `.\deploy.ps1` in PowerShell from the repo root, on branch `logic-fixes` with a clean tree. Use `.\deploy.ps1 -DryRun` for the same steps against the local database with TiDB's sql_mode, with no tags, push or live checks. `.\deploy.ps1 -CheckOnly` runs step 0 exactly as the real run does, including the settings prompts and save, the TiDB connection check and `git fetch origin`, then stops. Run it first.

**What it asks:**
- **First run only:** TiDB host, port and user, and the three Render URLs. Press Enter to accept the default `https://learnifyx-*.onrender.com` URLs. They are saved in `deploy.local.json`, which is gitignored.
- **Every run:**
  - The TiDB password, hidden.
  - "Continue? (y/n)" before the push.
  - The teacher email and hidden password for the live checks.
  - The real-phone question.

**Steps:**
1. Checks.
2. Tags.
3. TiDB backup to `backups\tidb_<timestamp>\`, with every table's count checked.
4. The `tidb_29` migration, skipping `chk_aq_options_by_type`. "already applied" counts as OK.
5. `load_tasks`, `verify_task_keys --mark` (20/20) and `tidb_audit` (0 errors).
6. Push master and the tags.
7. Wait up to 20 minutes for Render. The API and ML service report `commit` on `/health/live`, and the web build serves `/version.json`.
8. `smoke_live.mjs`, then `smoke_live_ui.mjs`, which takes about 12 minutes.
9. The phone question, then the `demo-saturday` tag.
10. The cron-job.org pinger URLs.

**Other details:**
- **Logs:** every run writes `deploy_logs\deploy_<timestamp>.log`.
- **GitHub sign-in:** this PC has no saved GitHub sign-in, so Git Credential Manager will ask you to sign in during step 0's `git fetch` and again at the push.
- **Who sees the UI check:** it schedules its class test for **ISE semester 4**, the only class with an evaluation. That class, including demo.student and the personas, sees the test and its notifications for about 10 minutes. Cleanup then deletes them through the new `DELETE /api/admin/class-tests/:id`. Two teacher alerts about the throwaway student stay in every teacher's bell: one tab-switch alert and one refused-device alert. There is no API to delete them.

## Decisions applied (11 Dec 2026, evening)

Your decisions on the open items, one commit each on `logic-fixes` (92f1dc0 to dcc8568). Nothing is pushed, and there is no schema change.

1. **At-risk (#5).** A student registered less than 7 days ago shows **"Too new to tell"** instead of a risk level everywhere:
   - The Monitoring Students list, which also gets a "Too new to tell" filter.
   - The student detail page, whose panel explains why.
   - The Overview KPI, which counts them separately ("· N too new to tell") and leaves them out of the at-risk count and percentage.
   - The `/ml/atrisk/cohort` API summary.
   - The model is unchanged: only its output is replaced for display. None of the current demo, persona or synthetic students is under 7 days old, so the demo's risk figures do not change.
2. **Bands (#6).** Test scores are numbers only, with no Weak/Developing/Strong word:
   - Topic and class test results show "Score 55%" per topic. The Weak/Developing/Strong lists now appear only on the evaluation result, where they describe starting knowledge.
   - The topic page and lesson header show "Best topic test 55%" (or "No topic test yet"), and the scene lesson shows "Test score 55%".
   - Steve's approach reason reads "Test score in X: 55%", and the video line reads "You scored 55% on your SQL test".
   - The quest reads "Score 80%+ in a topic test in 3 topics" (same metric: best topic test of 80% or more).
   - Knowledge thresholds and the approach selector are unchanged.
3. **Late submits.** Evaluation and topic tests accept a submit up to 2 minutes after the timer ends.
   - Later than that the attempt is still saved and graded, but marked `late`. The teacher's live card shows **Late**, and the event reads "Submitted late (5 min after the time ran out), score N%".
   - Auto-submit on return still works: an evaluation submitted 3 hours late is accepted and opens the gate.
   - A late test still counts toward mastery and XP like an on-time one. Tell me if late ones should count less.
   - Class tests are unchanged.
4. **Wording.**
   - The live tests KPI now reads "Joined (incl. finished in last 30 min)". I chose the label because counting live tests only would let "Submitted" exceed "Joined".
   - The empty Progress page says "You haven't started any topics yet."
5. **Deleting a student** also deletes its `kt_state_cache` and `device_lock_events` rows. This covers:
   - The admin delete, now one transaction.
   - The seed resets (`seed_demo_student`, `seed_simulated_students --reset`).
   - Every test script.
   - smoke_live's printed SQL.
   - After a full test run, no orphan rows remain.
6. **smoke_live.mjs.** None of its checked text changed. Only its fallback SQL gained the `kt_state_cache` line. Run against local: 21/21 PASS.

Checks for these, in gitignored drivers:
- d1_risk: 6/6
- d3_late: 5/5
- d5_delete: 4/4
- d_ui: 8/8 screen checks (admin list, overview, detail, live tests label, empty Progress, topic test result, topic badge, quest)

## Part A results

| Item | Result |
|---|---|
| A1 UCS ties | The UCS task now has one cheapest path, because B→C costs 2: S-A-C-G = 9, S-B-C-G = 10. Its key was recomputed by the solver. `verify_task_keys.mjs` now fails any task that has another correct answer the grader would refuse: another search convention, several optimal paths, a tied ORDER BY, or duplicate rows. It found one more tie, in the BFS evaluation graph, which was also fixed. Result: 20/20. |
| A2 Evaluation vs dashboard | A topic whose only evidence is the evaluation shows the evaluation's starting level everywhere: 100% → 80, 50% → 55, 0% → 30, and for a 1-item topic, right → 70 and wrong → 35. One rule serves Node (`evaluationStarts.js`) and the ML service (`kt/starts.py`). The result screen shows "2/2 correct" with the same level label as the dashboard, roadmap, lesson profile and admin pages. KT takes over once there are test answers. |
| A3 ML asleep | Knowledge shows the last saved state, from the new `kt_state_cache` table with the evaluation starts on top, marked "Updating...". "Not assessed" appears only when there is no evidence. Since B10 this also covers the teacher's Monitoring Students and Overview pages. |
| A4 Scripts | `test_class_tests.mjs` builds class tests from topics plus a task count and answers interactive tasks (22/22). `seed_demo_student` and `seed_personas` answer tasks from their keys and take topic tests only where one exists. |
| A5 Monitor wording | The live score reads "1.7% · 0 fully right, 1 partly right", in the live row and in the answered event. |

## Bug hunt (BUGS.md)

17 findings: **0 critical, 7 major, 10 minor**. 16 are fixed and committed: 14 in the bug hunt, plus #5 and #6 by your decisions. #7 is still open (see below).

| Severity | Fixed | Not fixed |
|---|---|---|
| Major (7) | #5 at-risk for new students (decision 1) · #2 dashboard listed only evaluated topics · #11 a SQL query could freeze the test page · #13 wrong-password message vanished · #14 password reset kept old sessions signed in · #15 first sign-in on a sleeping server failed · #16 teacher's list said "Not assessed" while ML slept | none |
| Minor (10) | #1 test_sessions vs device lock · #3 admin detail cached 1-5 min · #4 quest wording · #8 62.6 shown as 63 on the lesson page · #9 double-tap sent 3 submits · #10 "Time's up" notice · #12 server SQL built huge results in memory · #17 two GROUP BY queries not portable to TiDB · #6 two band systems (decision 2) | #7 lessons don't move knowledge |

The B items with no findings: B3 (access), B6 (live monitor and messages), B7 (device lock) and B12 (content).

## Test script results (final run, after the decisions)

| Script | Result |
|---|---|
| verify_task_keys.mjs | 20/20 tasks verified, 0 problems |
| test_logic_fixes.mjs | 41/41 |
| test_class_tests.mjs | 22/22 |
| test_live_tests.mjs | 22/22 |
| test_live_schedule.mjs | OK |
| test_grading.mjs | 15/15 |
| test_personalise.mjs | 17/17 |
| test_sessions.mjs | 10/10 |
| test_video_ranking.mjs | 17/17 |
| tidb_audit.mjs | 166 files (src, scripts, ml-service): 0 errors, 0 warnings |
| smoke_live.mjs (against local) | 21/21 PASS |

Every suite and every desktop page also ran clean under TiDB's SQL mode (ONLY_FULL_GROUP_BY, STRICT_TRANS_TABLES, ERROR_FOR_DIVISION_BY_ZERO) set on the local database.

The browser drivers live in `backend/node_modules/.cache/kt/fp/`, which is gitignored. Their checks:

| Driver | Checks |
|---|---|
| b2 (consistency) | 0 failures |
| b3 (access) | 63 admin routes 403, 101 routes 401 without a token, 28 gated routes, IDOR 404 |
| b4 (test edge cases) | All ok |
| b5 (layouts + SQL safety) | 60 layout checks across 4 task kinds × 5 viewports, plus the SQL safety checks |
| b6 (live) | 5 students at once, XSS, isolation |
| b7 (device lock) | All ok |
| b8 (auth) | All ok |
| b9 (pages) | 161 page checks |
| b10 (cold start) | ML down, API asleep, slow 3G |
| b12 (content) | 101 checks |

## Decisions still open (not changed)

Items 1, 2, 5 and 6 of the earlier list are applied (see "Decisions applied"). These remain:

1. **Lessons don't move knowledge (#7).** After a lesson the topic keeps the evaluation's starting level, because KT moves only on graded test answers. Should lesson checks count as evidence?
2. **Topics without topic tests.** Bayes and Transactions have no topic test (only the 4 task topics do), so the persona stories that mentioned them changed. Should they wait until after the demo?
3. **Late tests and rewards.** A late evaluation or topic test now counts like an on-time one. Say if it should earn less, or nothing.

## Deploy steps (updated)

1. **Back up TiDB.**
2. **Run `database/migrations/tidb_29_logic_fixes.sql` on TiDB.**
   - Skip lines 10 to 12, which are the `chk_aq_options_by_type` lines for the local database only.
   - **Line 23 is new** since the first report: `CREATE TABLE IF NOT EXISTS kt_state_cache ...`. It is safe to re-run the whole file, or run just line 1 (`USE`) and line 23 if you already ran the rest.
   - Nothing else changed in the schema. B10 reuses that table, with reserved ids 0 to -3 for the teacher's cohort.
3. **Load and verify the tasks** from `backend`, with the TiDB connection set in the same window (`DB_HOST`, `DB_PORT`, `DB_USER`, `DB_PASSWORD`, `DB_NAME`, `DB_SSL=true`):
   ```powershell
   node scripts/load_tasks.mjs
   ```
   ```powershell
   node scripts/verify_task_keys.mjs --mark
   ```
   The second command must end with `20/20 tasks verified (0 problems)`.
4. **Run the TiDB audit** (it should print 0 errors):
   ```powershell
   node scripts/tidb_audit.mjs
   ```
5. **Merge and deploy.** From the project folder, without checking out master:
   ```powershell
   git fetch . logic-fixes:master
   ```
   Then push master so Render deploys. Do steps 2 to 5 together.
6. **Smoke test the live API** (see SMOKE_TEST.md):
   ```powershell
   node scripts/smoke_live.mjs https://learnifyx-api.onrender.com
   ```
   Then do the 10-step phone and laptop checklist in SMOKE_TEST.md.
7. **On demo day:**
   - The device lock is ON: sign in on the device you will demo with, or turn it off in Admin → Profile or Students.
   - Open the site a few minutes early so both Render servers are awake. If ML is still asleep, pages now show the last saved values marked "Updating..." instead of "Not assessed".

## Not tested, and why

- **Render and TiDB themselves.** Everything ran locally: MariaDB with TiDB's SQL mode, a production Vite build, and simulated Render sleeps (503s and dropped connections). The live check is `smoke_live.mjs` plus SMOKE_TEST.md, which you run after deploying.
- **Real phones.** The phone checks used Chrome's phone emulation at 360, 390 and 768 px, landscape, touch, and a slow-3G profile. Real iOS Safari and Android Chrome, especially tab switching and the app switcher, are in the SMOKE_TEST.md checklist.
- **Late-submit enforcement** was read in the code, not run end to end (decision 5).
- **Admin-only pages for your own admin account.** I used a temporary admin made by registering and then a role update, and deleted it afterwards. Signing in as your real admin was not tried.
- **The at-risk model's quality.** Only how its output is shown was checked; the model was not retrained.

## Minor housekeeping notes

- Deleting a student now removes its `kt_state_cache` and `device_lock_events` rows too (decision 5). Today's earlier leftovers from test runs were removed by hand.
- I started the ML service log at `C:\Users\Shreyas\OneDrive\ml8000.log`. It is outside the repo and can be deleted.
