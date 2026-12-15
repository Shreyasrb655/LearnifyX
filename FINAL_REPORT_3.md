# Final report 3: the automated test suite

Branch `test-suite` (from master). Nothing is pushed. A backup of the local database was taken first:
`C:\Users\Shreyas\learnifyx_db_backup_20261212_070648.sql` (+ `.sha256`).

How to run everything is in `TESTING.md`. In short: `npm run test:all`.

## Coverage

| What (from TEST_PLAN.md) | Count | Covered by a test |
|---|---|---|
| API routes (generated from the routers) | 139 | 139: each got a 2xx from a test, plus 401/403/404/400 checks (gate) |
| Socket.IO events | 9 in, 4+ out | all, in tests/live |
| Frontend pages (public, student, teacher) | 35 | 35, each at 360/390/768/1366 px (gate) |
| ML endpoints | 13 | 13 (pytest) + the Node proxy |
| Migrations | all | from empty twice, re-run, tidb_audit (tests/db) |
| Topics with scene lessons x approaches | 11 x 5 = 55 | 55, plus every misconception mini-lesson (gate) |
| Tasks | 20 | 20 key tests (gate) |
| Evaluation items, prompts, videos | all | tests/content |
| Backend line coverage | | services 96.8%, all backend 95.5% (target 70%) |
| SQL statements in backend/src | all but 8 lines | every other `.query`/`.execute` line ran (gate); the 8 are below |

## Suite results (local, MariaDB with the TiDB sql_mode)

Latest: two full runs in a row on **Node 24.24.0** (the version Render runs), after the follow-ups of
15 Dec. Both passed everything, with no server crash. Times 726 s and 578 s.

| Suite | Passed / total (both runs) |
|---|---|
| unit | 95 / 95 |
| db | 8 / 8 |
| api | 89 / 89 |
| live | 20 / 20 |
| content | 490 / 490 |
| ml | 22 / 22 |
| e2e (Chromium + iPhone WebKit) | 82 / 82 |
| gates | 7 / 7 |
| network (optional, real YouTube) | 1 / 1 (137 of 137 curated videos still online) |

Backend line coverage: services 97.2%, all 95.8%.

Earlier, on Node 25.6.1: of the three runs on 15 Dec, run 1 had the test API crash (0xC0000005) and runs
2 and 3 each had two tests fail under load (api 87/88, e2e 80/81). The e2e one was the monitor race fixed
below; the api one (30 sign-ups at once, 30 s timeout) has not failed on Node 24.

**TiDB:** not run here, because Docker is not installed on this PC. The GitHub Actions workflow runs
the whole suite on TiDB `v8.5.3` (what TiDB Cloud Starter reports) on every push. It has not run yet
because nothing is pushed.

## Follow-ups of 15 Dec (your decisions, applied)

| Item | Commit | What changed |
|---|---|---|
| 1.1 No level word on a test score | ef5dcc1 | Quiz result tag 60-79% "Strong" -> "Good"; quiz label 75-89% -> "Very good"; badges "Reach Strong mastery" -> "Score 80% or more on a topic test". Thresholds unchanged. |
| 1.2 No pool, no gate | 8820dfd | The gate already let them through; the notice now starts "Your evaluation is coming soon." New API test. |
| 1.3 Blank tasks | f30cba5 | Topic and class tests store a blank task with 0 marks and is_correct NULL, as the evaluation does. |
| 1.4 Dead code | a537a51 | quizService.getByIdFull, videoService.adminSetApproved (both sides), frontend quizService.js, resourceService.getByTopic. |
| 2 Monitor "1 of 2" | be7f789 | A real race: a slow snapshot (REST list or join ack) replaced every card, wiping students who joined meanwhile. Snapshots now keep newer live cards. The new e2e test holds the first list until two students join: 0 of 2 cards before the fix, 2 of 2 after. |
| 3 Node | 56a6143 | render.yaml sets NODE_VERSION=24 (Render takes the newest 24.x). engines "24.x" in package.json and backend/package.json. No crash in two full runs on 24.24.0. |

**Schema changes since master (item 4):** one file, `database/migrations/02_baseline_onboarding.sql`:
6 `ALTER TABLE users ADD COLUMN IF NOT EXISTS` (first_name, last_name, branch, semester, cycle,
onboarding_completed), 5 on subjects (branch, semester, cycle, is_elective, needs_review),
`CREATE UNIQUE INDEX IF NOT EXISTS uk_subjects_branch_sem_cycle_name`, `DROP INDEX IF EXISTS uk_subjects_name`,
and `CREATE TABLE IF NOT EXISTS` question_bank, question_bank_options, user_subject_focus. It rebuilds
what the never-committed migrations 02/03 made, so a new database can be built from scratch.
deploy.ps1 does **not** run it (it runs only tidb_29_logic_fixes.sql), and doesn't need to: the live
database already has all of it, so every statement would do nothing. Checked on the local copy (all 11
columns, 3 tables and the index present, old index gone); TiDB itself not checked from here. Decision 1.3
needed no schema change: assessment_answers.is_correct is already nullable (migration 08).

## Bugs found and fixed

30 bugs, all fixed, each with a test that reproduces it. Details are in `BUGS_2.md`.

| Severity | Count | Examples |
|---|---|---|
| High | 8 | SQL injection through field names in admin updates; `DELETE /subjects/1abc` deleted subject 1; a teacher demoted still acted as a teacher; deadlocks when a class joins at once; a single SQL-task answer could use 1 GB; a class handing in SQL answers at once took ~1 GB and crashed the server |
| Medium | 12 | tap targets under 44 px on phones; unlabeled form fields and unnamed dialogs/buttons for screen readers; double-counted old quiz submits; duplicate recommendations; migrations could not build an empty database |
| Low | 10 | rounding mismatch between ML and app; paging with negative numbers; error pages for malformed input |

The biggest one found today is bug 30. Every SQL answer started its own copy of the SQL engine, so
90 answers at once took about 1 GB. Now one engine is shared and four queries run at a time. Memory
for 90 answers went from 978 MB to 119 MB, and the slowest hand-ins in the 30-student test went from
7.8 s to 1.9 s. On Render's 512 MB server the old code would have been killed mid-class.

## Decisions

All five decided on 15 Dec: see "Follow-ups of 15 Dec" above. Decision 5 (migrations through deploy_db.mjs) is unchanged.

## Not covered, and why

- **TiDB target locally:** no Docker on this PC. It runs only in CI.
- **8 SQL lines no test runs** (listed in `tests/gates/allow.json`, each with its reason):
  - class tests saved before the task bank (none can be created now)
  - the clean-up when the mail server refuses a reset mail
  - the 7-day streak quest badge
  - two functions with no caller
  - the live YouTube Data API path (needs a key)
  - the manual `setupDb.js` script
- **A socket that stays open after its session is revoked** wasn't verified.
- **The `.env` check covers the Vite preview server only.** Render's static host was not tested,
  since that needs the live site. `npm run test:live` covers the live site.
- **Accessibility fixes covered serious and critical findings only**, on the main student pages (the
  current axe result is 0 findings at any level on those 12 pages). Teacher pages were not
  axe-checked.

## Not done / open

- **3.2, clean runs in a row:** two in a row on Node 24.24.0, none on Node 25.6.1 (one API crash, a memory fault inside Node 25, and the monitor race since fixed). A third Node 24 run was not done.
- **3.3:** `npm run test:live -- <API URL> <web URL>` is ready, but I didn't run it against the live
  site: that's yours to run.

## CI

`.github/workflows/tests.yml` runs on every push and PR: TiDB service container, install, `node
tests/run.mjs all --db=tidb`, uploads `test-results/` (14 days). It needs no secrets and has a
25-minute limit. It hasn't run yet (nothing is pushed).

## Files added

- `tests/`: `run.mjs` (runner), `one.mjs` (one file against `serve`), `inventory.mjs`, `live-site.mjs`
- `tests/lib/`: client, users, db, env, services, smtp, live, mock-external, prompts, unit-env
- `tests/fixtures/`: seed, build, evaluation-starts.json
- the suites: `tests/unit`, `db`, `api`, `live`, `content`, `ml`, `e2e`, `network`
- `tests/gates/` (gates + allow.json)
- `.github/workflows/tests.yml`
- `TEST_PLAN.md`, `TESTING.md`, `BUGS_2.md`, `FINAL_REPORT_3.md`
- root `package.json` (test scripts)
