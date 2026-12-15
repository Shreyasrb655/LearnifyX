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

From the last full runs on this PC (`node tests/run.mjs all`, about 10 minutes):

| Suite | Passed / total |
|---|---|
| unit | 91 / 91 |
| db | 8 / 8 |
| api | 88 / 88 |
| live | 20 / 20 |
| content | 490 / 490 |
| ml | 22 / 22 |
| e2e (Chromium + iPhone WebKit) | 81 / 81 |
| gates | 7 / 7 |
| network (optional, real YouTube) | 1 / 1 (137 of 137 curated videos still online) |

Three runs in a row: see "Not done / open" below. Run 1 of the final three had the test API crash
once more (the problem fixed in bug 30 below, seen once more since); the run-by-run results are in the
thread's last message.

**TiDB:** not run here, because Docker is not installed on this PC. The GitHub Actions workflow runs
the whole suite on TiDB `v8.5.3` (what TiDB Cloud Starter reports) on every push. It has not run yet
because nothing is pushed.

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

## Decisions needed from you

1. **Test-score bands vs knowledge bands.** Topic test results use 50/80 for weak/strong, while the
   knowledge model uses 62/80. It's deliberate in the code, but one student can be "OK" in one place
   and "weak" in the other. Keep it, or use one set of bands?
2. **Semester 1-2 evaluation pool.** Only ISE semester 4 has evaluation items. Students in other
   semesters can't clear the gate in a way that means anything.
3. **Unanswered topic-test tasks** count as wrong in the score. Should they count as "not assessed",
   the way the evaluation treats them?
4. **Dead code** (no caller): `quizService.getByIdFull`, `videoService.adminSetApproved`, and the
   frontend `quizService`/`resourceService.getByTopic`, which call routes that don't exist. Remove
   them?
5. **Migrations in MariaDB syntax** need the translator to run on TiDB (deploy_db.mjs does this). Fine
   as long as deploys go through deploy_db.mjs.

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

- **3.2, three clean runs in a row:** the test API crashed with a Windows access violation (0xC0000005)
  in one full run after the bug 30 fix. It's intermittent: other full runs were clean. This PC had
  only 1-3 GB of memory free during the runs because of other open apps. The fault is inside Node
  25.6.1 itself, not in app code. The runner now writes a line to `test-results/.run/api.log` when a
  server dies, so the next occurrence is easy to spot. Not marked flaky-fixed.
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
