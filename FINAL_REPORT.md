# Logic fixes: final report (11 Dec 2026)

Branch `logic-fixes`, all committed, **nothing pushed**, master untouched. Everything you listed is built and checked locally.

## Before Saturday

1. **Back up TiDB.**
2. **Run `database/migrations/tidb_29_logic_fixes.sql` on TiDB.** Skip the two lines that mention `chk_aq_options_by_type` (they are for the local database only).
3. **Load the new tasks into TiDB** from the `backend` folder, with the TiDB connection set in the same PowerShell window (`DB_HOST`, `DB_PORT`, `DB_USER`, `DB_PASSWORD`, `DB_NAME`, and `DB_SSL=true`):

   ```powershell
   node scripts/load_tasks.mjs
   ```
   ```powershell
   node scripts/verify_task_keys.mjs --mark
   ```
   The second one must end with `20/20 tasks verified`. Without it no task is served.
4. **Deploy the code** (merge to master and push). Do steps 2 to 4 together, because the old code does not understand the new questions.
5. **Device lock is ON.** Each student account, including the demo ones, locks to the first device that signs in. Sign in on the device you will demo with, or turn the lock off in Admin → Profile.
6. **Open the site a few minutes early** so both Render servers are awake. While the ML service is asleep, topics read "Not assessed".

## Tasks built (20)

| Topic | Class and topic tests | Evaluation |
|---|---|---|
| Intelligent Agents | robot corridor; 3×2 room; robot with memory and a wall | 4-square corridor; 2×2 room |
| Problem Solving and Search | BFS tree; DFS tree; uniform-cost graph | BFS graph; DFS tree |
| SQL | filter and sort; join; group with HAVING | filter; join with total |
| Normalization | to 2NF; to 3NF; to BCNF | to 2NF; to 3NF |

Class tests and topic tests use only these. All answer keys are computed by a solver.

## Topics hidden until after the demo

- No class tests and no topic test: every other topic, in every branch.
- Evaluation (ISE semester 4): 11 items, which are the 8 new tasks plus the old interactive question for **Intro to DBMS, Informed Search and Machine Learning**. **ER Modelling, Transactions, Logic and Uncertainty** show "Not assessed".
- Other branches have no evaluation, so their students are not gated.

## Test results

| Check | Result |
|---|---|
| Frontend build, backend start | pass |
| `verify_task_keys.mjs` | 20/20 |
| `test_logic_fixes.mjs` (tests, evidence rules, device lock) | 38/38 |
| `test_live_tests.mjs` | 21/21 |
| `test_live_schedule.mjs` (database in UTC and in IST) | pass |
| Sessions (lock off), personalise, video ranking, grading, Steve lines | 10, 17, 17, 15, 5, all pass |
| `tidb_audit.mjs` | 0 errors, 0 warnings |

In a browser, at 360px (phone) and desktop:

- Class test: every task kind solved by tapping gives 100%. No sideways scroll and no task button under 44px. An empty test reads "Not attempted · 0/6".
- Evaluation: 0 and 6 of 11 answered are rejected and stay locked; 7 of 11 is accepted. Skipped topics read "Not assessed".
- Monitor: two students with device, task number and answered count. Closing a page shows "Disconnected"; reopening shows "Online".
- Messages: to one and to all, shown as "Seen", no warning counted.
- Tab switching: two warnings, then auto-submit. A desktop window blur counts too.
- Device lock: second browser refused; teacher reset moves the lock; lock off allows both; teacher never locked.
- A test scheduled 2 minutes ahead opened on time. Pages recovered after the server was stopped, including for 55 seconds.
- All 15 admin pages, the student pages, subject tabs, announcements and bell, videos, personalise and Ask Steve work.

Not covered: a real phone (phone checks used an emulated 360px screen), TiDB itself, and Render.

## Why live tests sometimes failed to open

1. A time query that TiDB rejects (already fixed in master; the audit confirms it is still gone).
2. Start and end times were compared using the database's own clock and time zone. Now compared in UTC and shown in IST.
3. A sleeping Render server made the page give up. It now says "Waking the server..." and retries.
4. The test timer followed the phone's clock. It now follows the server's.

I did not reproduce the failure on your live site; these come from the code and local tests.

## Bugs found in final testing, now fixed

- With only the ML service down, pages stalled for 40 seconds on "Waking the server".
- A sleeping server showed a blank spinner and then signed the student out.
- The evaluation's answer review showed `[object Object]` for the new tasks.

## Students whose accepted evaluation had under 60% answered

Local database: **none** (of 176). For TiDB, run `backend/scripts/list_low_answer_evaluations.sql` (read only). Nobody was re-gated.

## Worth knowing

- The evaluation result can say "SQL 100%, Strong" while the dashboard says "Knowledge 49 · Weak". Knowledge is a cautious estimate from only two answers. This is how it worked before.
- `test_class_tests.mjs` and the two seed scripts were written for the old question types and were not updated.
- Screenshots: `C:\Users\Shreyas\learnifyx_logicfix_shots`.
- Local backup from before this work: `C:\Users\Shreyas\learnifyx_db_backup_20261211_084625.sql`.

## Database changes

All in `database/migrations/tidb_29_logic_fixes.sql`: question type `task` and two columns on questions, `rubric` on answers, `task_count` on class tests, three device columns on users, and new tables `test_messages`, `test_message_receipts`, `device_lock_events`, `app_settings`.

## Files changed

About 115 files; `git diff --stat master..logic-fixes` lists them.

- Task engine: `backend/src/tasks/`, `frontend/src/components/tasks/`
- Evidence rules: `assessmentService.js`, `evaluationGate.js`, dashboard and knowledge components
- Monitor and messages: `liveTestService.js`, `testMessageService.js`, `socket.js`, `LiveTestsPage.jsx`, `useLiveTest.js`, `TestMessages.jsx`
- Device lock: `deviceLockService.js`, `authController.js`, `AdminStudentsPage.jsx`, `DeviceLockCard.jsx`
- Loading bug: `classTestService.js`, `api.js`, `AuthContext.jsx`, `WakingBanner.jsx`, `useElapsedTimer.js`
- Scripts: `load_tasks.mjs`, `verify_task_keys.mjs`, `test_logic_fixes.mjs`, `test_live_schedule.mjs`
