# Phase 1 corrections: report

22 December 2026. Branch `phase1-fair-start`. Follows `docs/PHASE1_CORRECTIONS_REVIEWED.md`.
Stopped here for independent review. Nothing was merged or deployed; `master`, the live site and TiDB were not touched; Phase 1C was not started.

## Result

| Part | Outcome |
|---|---|
| 1. SQL sources | Fixed. All 32 correct queries of Appendix A count and all 25 cases of Appendix B are refused, in both copies of the rule. |
| 2. Roadmap | Fixed. Only the student's current topics are recommended, with the ML service up or down. History is kept. |
| 3. Phone overlap | A test problem, not a layout problem. The tests are separated; a real notice covers nothing important. No layout change. |
| 4. Load test | No difference between the original and the corrected code. The 5 s limit is still missed now and then on this laptop, by both. No code change. |
| 4. Dashboard | Measured. If the ML service hangs, the lesson takes about 17 s to show. A fix is proposed, not built. |

## Revisions

| Commit | What | On GitHub |
|---|---|---|
| `4dd262d` | Starting point (same as `master`) | yes |
| `066e9f3`, `67355e8` | Phase 1A and 1B (reviewed) | yes |
| `d9786eb` | Push rule in `CLAUDE.md` | yes |
| `8c6732f` | Part 1, SQL | yes |
| `dd3438c` | Part 2, roadmap | yes, last commit confirmed on the remote |
| `5d2108d` | Review-files rule in `CLAUDE.md` | yes |
| `2cebf87` | The review files | yes |
| `d1eb159` | Part 3, test isolation and the notice test | yes |
| `16bea8f` | Unit test of part 2 no longer crashes Node on exit | yes |
| this file | In its own `docs:` commit | yes |

All of these commits reached GitHub on 22 December.

**GitHub Actions (TiDB, Node 24).** Every finished run of this branch up to run 13 was red. Run 13 (`d1eb159`) was read in full; its causes are below. Run 14 (`b3ad25e`) was cancelled. Run 15 (`07e2a7f`) was the first green one, but 22 older unit tests had not run in it; see "Tests that never ran". The result of the run after that fix is reported in the thread, because adding it here would need another push: run 16 (`dedf7d0`) was green, with 177 unit tests on GitHub and on the laptop.

## After GitHub run 13

| Failure | Cause | Fix |
|---|---|---|
| Live tests page showed "score undefined%" | A real bug: an evaluation that is not accepted has no score, and the page printed it anyway | `d8dc6ad`: "not accepted: too few questions attempted" for ended, submitted, time-up and auto-submitted events, saved ones included |
| `fair-start.test.mjs` | Parsed a JSON column that TiDB returns already parsed | `b8d80f9`: parsed only when it is text; the same in `monitor.test.mjs` |
| `evaluation-attempts.spec.mjs` | `INTERVAL (...) SECOND` is a syntax error on TiDB | `b8d80f9`: the time limit is read first and a start time is bound |
| Coverage gate | Only because the live tests page test had failed | none needed |

`tidb_audit.mjs` now flags every INTERVAL followed by a bracket and scans `tests/`. The unit suite runs it. Four spots in the tests break a rule on purpose and say so in a comment that names the rule; this works only under `tests/`.

Local results: unit 165/165, api 101/101, ml 25/25, e2e 117/117. Live-tests failed once, 9/22: the API stopped during the load test and every later test was refused a connection, as in the Node 25 crash below. Two repeats passed 22/22.

## Tests that never ran (`8cbffe1`)

Run 15 was green, but 22 unit tests that run on the laptop had not run on GitHub: 13 of `lessonWidgets/logic`, 5 of `coachLines` and 4 of `lessonFlow`. This is older than Phase 1 (since `c9b8f37`, 12 December).

- **Cause.** `tests/unit/existing.test.mjs` loaded five files one after another with `await import`. The runner uses `--test-force-exit`, so Node could end the run before the later files had loaded. A file that never loads has no failures.
- **Fix.** Static imports, with `unit-env.mjs` first: Node loads all five before any test runs. `tests/content/lessons.test.mjs` had the same pattern with two scene files and has the same fix. The other test files only load the code under test this way, before their first test, which is safe.
- **Guard.** `tests/lib/expected-tests.mjs` holds the number of tests for each of the five files, and the lowest total for the unit (177) and content (539) suites. A full suite fails if one of the files ran no tests or too few, or if the total is too low. Skipped tests do not count. After adding tests, raise the numbers; when more run, nothing fails.
- **Second fault, found by the guard.** The runner's summary left out passing tests with `>` in their name. It showed 165 unit tests when 174 ran, and 538 content tests when 539 ran. All totals elsewhere in this report are from before that fix.
- **Proof.** With the old way of loading and a 1.5 s pause before the third file, the suite fails and names the three files that ran nothing. With one import removed it fails and names that file. Both were restored. Before the guard, the first case passed.
- **Results.** `test:unit` five times: 177/177 each time (174, plus 3 tests of the guard). `test:content`: 539/539. The other suites were not run again on the laptop; GitHub runs them all.

## Wrong answers with full marks (`38c5466`)

Follows `docs/PHASE1_GRADING_FIX.md`, Part A over Part B, with Shreyas's four additions.

**Rule.** A missing or wrong step: as before, right steps before the first mistake / expected steps (for ordering, items in place / items). All steps right plus extras: steps / (steps + extras). Exact: 1.

| Answer | Before | After |
|---|---|---|
| search-e1, one extra path node | 1 | 0.909 |
| search-e2, one extra path node | 1 | 0.9 |
| agent-e1, one extra action | 1 | 0.833 |
| ordering of 4 with 1 extra | 1 | 0.8 |
| Both search answers above, starting level | 80, Strong | 75.2, Developing |

**Random test** (`tests/unit/grading-random.test.mjs`, seed 20261222): 5,000 wrong answers for each of the 20 tasks and 6 question types, 130,000 in all, plus about 41,000 right ones. "Correct" is decided by a separate check. For SQL it changes the result tables, not the queries. On the old code 1,732 to 2,162 of each 5,000 wrong search, robot and ordering answers got full marks; the other 15 checks already passed. On the new code none do; the best score of a wrong answer is 0.933.

**Where scores are shown.** Marks were summed unrounded at the hand-in and rounded after a reload, so the two could differ by a few hundredths of a percent. They are now rounded to three decimals first, everywhere. `tests/api/grading-scores.test.mjs` compares the hand-in, reload, saved rows, mastery, starting level (student, teacher, lesson, Steve), live monitor, class test results and step view.

**Safety net.** `gradeAttempt` and `reportAnswer` log `[grading] full marks for an answer that is not correct` with ids only. No score changes and the hand-in goes through. The coverage gate fails if the API ever logs it.

**Old answers.** `backend/scripts/list_full_marks_wrong.mjs` lists them with attempt, topic and test kind. It was run only on the test database. No saved score was changed.

**Local tests.** unit 207/207, db 8/8, api 107/107, content 539/539, ml 25/25. live-tests: 21/22 in the full run (hand-in p95 5.7 s, limit 5 s), then 22/22 three times (1.6 to 2.1 s). e2e: 119/120; the teacher's student page got two 503 answers from the ML service, and passed when run again. The gates were not run on the laptop.

**Saved scores.** Shreyas ran the check on TiDB and it returned no rows, so nothing needs correcting. No saved score was changed.

## GitHub run 17 (`2703adc`, `112ca39`)

Run 17 (`cc0982c`) was red in two places. No scoring test failed.

**Lost test results (`2703adc`).** Six older unit tests did not report; the guard caught it. All five files were loaded, so the static imports were not the whole answer. On Linux a test process reports through a pipe that does not block, and `--test-force-exit` ends the process without waiting for it. `existing.test.mjs` sends twice as much as any other file, and what was missing was its end. `tests/lib/whole-output.mjs` makes that pipe block. This cannot be reproduced on Windows, where the pipe always blocks, so GitHub is the proof.

**Live monitor (`112ca39`).** The page gives the server 8 s to send its list. Run 17's screenshot shows 190 cards, and its API log has no error. A card is about five queries, one after another. With 4 ms added to every database answer, the time grew in step with the cards: 110 cards 3.0 s, 190 cards 5.1 s, on a laptop that is faster than GitHub's runner. Now at most 4 cards are built at a time and never more than half of `DB_CONNECTION_LIMIT` (2 on the live site, where it is 5), shared by all teachers. `tests/unit/live-list.test.mjs` tests the limit, the order and one failing card; without the limit it fails.

| 4 ms delay | Before | After |
|---|---|---|
| List, 30 cards, 10 connections | 0.83 s | 0.24 s |
| List, 30 cards, 5 connections | 0.84 s | 0.43 s |
| List, 190 to 200 cards, 10 connections | 5.1 s | 1.4 s |
| 30 hand-ins, teacher reloading, 10 connections (p95, two rounds) | 1.37 and 1.58 s | 1.58 and 1.55 s |
| The same, 5 connections (p95) | 2.11 and 1.91 s | 1.94 and 1.89 s |

Later rounds with 5 connections were two to three times slower for both versions, also without a teacher, because another program was using the processor.

**Local tests.** unit 212/212, api 107/107, e2e 120/120 (without coverage; the first try ended when Node 25 crashed). live-tests 21/22 twice: the hand-in p95 was 5.7 to 5.8 s, limit 5 s. In the same conditions the old code took 6.1 s and the new code 5.4 s.

## Percentages lost 0.01 (`6c22a5a`)

`percentOf()` divided before it rounded, so some halves were rounded down. It now works in whole thousandths.

| Marks | Before | After |
|---|---|---|
| 1, 0.143, 1, 1 | 78.57 | 78.58 |
| 0, 0.571, 0, 0 | 14.27 | 14.28 |

Over 1 to 60 questions, 8,505 of the 1,830,060 possible totals were 0.01 off; now none is. The hand-in, the saved percentage, the reload and the live monitor (during and after the test) already used this one function, so they change together; both cases are tested end to end with real answers. Percentages already saved were not changed, so an old attempt can still show the old value on a boundary.

**100%.** No answer that is not fully correct can show 100% for a whole test: the best one the graders can give scores 0.933 (14 of 15 steps). This was already true before the fix, so that test did not fail first. The formula itself does round up to 100 if a wrong answer ever scores 0.999 in a test of 20 questions or more (0.997 at 60). That would need a task of several hundred steps; the longest has 14. The test checks every task and question, so it fails if one is added.

**Not changed.** The class average on the teacher's results page (`classTestResults` in `classTestService.js`) is a separate calculation with the same kind of fault: 0 and 2.53 average to 1.26 instead of 1.27. It is no student's score.

**Local tests.** unit 218/218, api 108/108, live-tests 22/22.

## GitHub run 18 (`41ef365`, `d8b5760`)

Both faults of run 17 were gone. The first try passed every test, but the 25-minute limit stopped it at the last step, the gates. The second try, on the same commit (`463c456`), failed one api test: the roadmap was empty just after a hand-in.

**Answer times (`41ef365`).** `gradeAttempt` stored `answered_at` with its fraction. A DATETIME column on TiDB rounds it, so 18:29:59.900 became 18:30:00, and until then the ML service saw answers in the future and had no profile. The time is now rounded down to whole seconds. `tests/unit/answer-time.test.mjs` uses fixed times and failed on the old code. `tests/db` stores a .900 time in the real column and also prints what the database does with the raw value. No score, saved row or ML code changed.

**Other times written from JavaScript.** None can cause a wrong result, so none was changed:

| Column | Written in | If rounded up |
|---|---|---|
| `class_tests.starts_at` | `classTestService` | Already rounded down |
| `password_resets.expires_at` | `authService` | The link lives up to 0.5 s longer than 30 minutes |
| `users.device_registered_at` | `deviceLockService` | Only shown to the teacher |
| `test_message_receipts.delivered_at`, `seen_at` | `testMessageService` | Only "Delivered" or "Seen" is shown |
| `class_tests.start_notified_at`, `results_notified_at` | `classTestService` | Only checked for being set |

The demo data scripts write past times. Everything else uses `NOW()`, which has no fraction.

**Audit.** `tidb_audit.mjs` now fails when the app binds a value to a `*_at` column that is not on its list of checked columns. It gives no false alarm in the project. It does not see whether a listed column is still rounded; the tests above do that for `answered_at`.

**Workflow (`d8b5760`).** The browsers are cached (key: OS and Playwright version) and the job limit is 40 minutes. The log shows that about 15 of the 16 minutes went on Ubuntu's system packages from a slow mirror, not on the browsers. The cache does not cover those, so a slow mirror can still delay a run; the new limit leaves room for it.

**Local tests.** unit 215/215, db 9/9, api 107/107.

## 1. SQL sources (`8c6732f`)

**Cause.** The rule looked for a table name directly after FROM or JOIN. It missed names in brackets, in single quotes and in a nested WITH, and it ignored the schema in front of a name, so `other.students` counted.

**Change.** `backend/src/tasks/logic/sqlTask.js` and its frontend copy. The rule now reads each FROM/JOIN source with its brackets, commas and joins. A WITH name hides a table only inside its own statement. Only no schema or `main` is a real table. It never looks at whether the answer is right.

| Corpus (`tests/fixtures/sql-attempts.json`) | Before | After |
|---|---|---|
| Correct queries: 38 for sql-e1, 26 for sql-e2 (contains all 32 of Appendix A) | 22 missed (18 and 4) | all 64 count, and the real grader marks them correct |
| Wrong but serious, 11 (contains `FROM (students s), (marks m)`, which SQLite rejects) | some missed | all count; the failed grade is kept |
| Not attempts, 51 | false positives, for example `other.students` | all refused |
| Appendix B, 25 payloads | `other.students` counted | all refused |

**Failing first:** the two SQL unit files gave 10 passed and 10 failed; the API refused a valid seventh answer; the teacher's live row showed 6 instead of 7; the browser counter stayed on "in progress". **After:** 21/21 in those files, and the API, live monitor and browser checks pass.

Behaviour to know about:
- A query with a comment can count as an attempt, but the runner refuses comments, so it is marked wrong.
- An unclosed bracket after a real table counts, like any other syntax error.
- An answer typed as fixed VALUES with no real table does not count.
- WITH RECURSIVE is still refused.

## 2. Roadmap (`dd3438c`)

**Cause.** Old topics came back in two ways: through the model's list, which includes every topic the student ever answered, and through the mastery list that the dashboard adds itself when the model is down.

**Change.**
- `roadmapService.js` builds the rows from the student's current topics and only attaches the model's rank and reason. Names come from the catalogue.
- `/assessments/mastery` also returns `current_topic_ids`. The history in it is unchanged.
- The dashboard uses that list for today's lesson, Up next, the subject tabs and "all strong". If the list is missing it shows an error with "Try again"; if it is empty, "No lessons for your semester yet".
- If the current topics cannot be read, both recommendation endpoints answer 503, never an empty list.
- The teacher's page tells unavailable, no current topics, too little evidence and all strong apart.

**Semester change, on a real KNN profile** (made in the test database, since students cannot edit their semester; ISE 4 to CV 3):

| Layer | Topics |
|---|---|
| Model's raw list | 50, 42, 46, 47, 43, 40, 45 (all old) |
| Current topics | 51 to 60 |
| API at limit 1, before the fix | 42 |
| API and dashboard, after | only 51 to 60 |

The changed student keeps their knowledge history and trajectory, can open the old lesson by its link, and can take a class test of the new class. The student with no profile and the empty catalogue were tested separately.

**Failing first:** 6 of 24 ranking tests ([99] in place of [42] in each layer) and 4 of 6 browser tests. **After:** all pass. The reviewed orders [13,15,12,11] online and [15,13,12,11] offline are unchanged.

## 3. Phone overlap (`d1eb159`)

**Cause.** `pages.spec.mjs` and `teacher.spec.mjs` schedule class tests for ISE semester 4. The student in `overlap.spec.mjs` was in that class, so the notice could appear during the measurement.

| Run | Result |
|---|---|
| `overlap.spec` alone | 14/14 |
| `pages.spec` alone | 36/36 |
| Both at once, before | failed on `/progress` at 360 px: the notice covered the heading "Recent tests" and the text "No tests yet." |
| Overlap, pages, teacher and notice at once, after | 65/65, 65/65, 65/65 |

**Change, tests only.** The overlap student is now in CV semester 3, a seeded class with its own lessons. `/topics/51` was added to its pages and none was removed. The browser announcement goes to ISE 4 instead of everyone; the API suite now checks "everyone". The overlap check itself is unchanged.

**On purpose: `notice.spec.mjs`.** A student gets a real class-test notice on the dashboard, a lesson, progress and profile, at 360 and 390 px (8/8). With the notice visible, at the end of the page:
- it does not cover Steve's bar, his speech or the last control;
- its close button, Steve's buttons and the last control can be tapped;
- the same holds when the window is made shorter;
- the close button works from the keyboard, and the last control can take focus afterwards;
- the page keeps no extra space once the notice is gone.

On a page that ends in text, the last control is scrolled to the middle and checked there. While it is visible, the notice can cover background content at the top of the screen, which the brief allows. Screenshots with and without the notice were sent in the thread.

## 4a. Load test: 30 students and a teacher

Copies of `4dd262d` and `d1eb159` outside OneDrive, same laptop, Node 25.6.1, same local MariaDB and seed, one run at a time. Node 24 is not installed here. p95 in ms, limit 5,000:

| Run | Original: join / answer / submit | Corrected: join / answer / submit |
|---|---|---|
| warm-up | 324 / 1666 / 2021 | 447 / 1803 / 2215 |
| 1 | 345 / 1638 / 1926 | 286 / 1707 / 2032 |
| 2 | 354 / 1666 / 2346 | 400 / 1691 / 2140 (a) |
| 3 | 398 / 1687 / 2063 | 348 / 1803 / 2096 |
| 4 | 352 / 1760 / 2005 | 414 / 1967 / 2359 |
| 5 | 575 / 4399 / **5047** | 798 / **5853** / **6177** |
| 6 | 545 / 3375 / 4646 | 578 / 3772 / 4692 |
| 7 | 577 / 4072 / **5150** | 276 / 1362 / 1937 |
| 8 | 446 / 1877 / 2252 | 580 / 3617 / 4567 |
| 9 | 552 / 3457 / 4402 | 346 / 1709 / 2236 |
| 10 | 408 / 1737 / 2082 | 373 / 1760 / 2222 |
| 11 | 374 / 1734 / 2175 | 412 / 1800 / 2258 |
| Over the limit | 2 of 11 | 1 of 11 |

(a) The load test passed, but the second test in the file, "first day", lost its connection to the API.

Three runs from the OneDrive folder gave submit 2045 and 1854 ms; the third crashed (below). So OneDrive is not the cause of the earlier 5.4 to 7.5 s. The laptop itself switches between a fast state (about 2 s) and a slow one (4.4 to 6.2 s), with either version. I did not find out why.

**The slow step is the queue for SQL grading.** Timers in a temporary copy, two complete runs:

| Step | Median | p95 |
|---|---|---|
| Waiting for one of the 4 SQL workers | 327 and 421 ms | 884 and 1161 ms |
| Running one query in its worker | 135 and 172 ms | 158 and 195 ms |
| Grading a whole hand-in | 676 and 804 ms | 1323 and 1728 ms |
| Waiting for a database connection | 11 and 16 ms | 53 and 85 ms |
| Commit | 4 and 7 ms | 10 and 12 ms |

No transaction was retried. Every query starts a new worker, and a hand-in keeps its database connection while it waits for one. Reusing workers would help, but that changes how student queries are isolated and is not a small correction, so I left it. `submitAttempt` and its locking are unchanged.

**A crash that is not from this branch.** The API process sometimes dies inside Node during these runs: exit code 3221226356 (heap corruption) in OneDrive run 3. One instrumented run and (a) also lost the API partway, probably for the same reason, but their logs were overwritten. I ran only the SQL runner, 400 queries at a time, ten times each:

| | Coverage recording off | Coverage recording on |
|---|---|---|
| Original code | 0 of 10 crashed | **2 of 10 crashed** |
| Corrected code | 0 of 10 | 0 of 10 |

The original code crashes too, and only with coverage recording, which the test runner turns on and production does not. I could not check Node 24, which production and GitHub use.

## 4b. Dashboard timing

Production build in Chromium, 1366 px, with a counting proxy between the API and the ML service. Three visits each, a new evaluated student every time. Seconds until today's lesson is visible:

| ML service | Visits | What the student sees |
|---|---|---|
| Just restarted | 2.5 / 2.0 / 1.9 | the lesson |
| Warm | 2.0 / 2.4 / 2.4 | the lesson |
| 3 s slower | 8.0 / 8.1 / 8.1 | page heading at about 4 s, then the lesson |
| Hanging | 16.8 / 16.7 / 17.2 | saved knowledge and "Updating" at about 9 s, then the lesson |
| Answers after 20 s (one visit) | 16.7 | the same |
| Unavailable | 0.9 / 1.4 / 0.9 | the lesson from saved knowledge, "Updating" |
| Unavailable, nothing saved | 1.0 / 1.4 / 0.9 | the lesson from the evaluation, "Updating" |

"Just restarted" is a fresh local ML process. It is not a sleeping Render server, which is closer to the "Hanging" and "20 s" rows. Today's lesson was the same weak SQL topic in every case.

| Requests per visit | Browser to API | API to ML service |
|---|---|---|
| Knowledge state | 1 | 3 |
| Recommendations | 1 | 2 (1 while hanging) |
| `/assessments/mastery` | 2 | 0 |

**Why 17 s.** The page asks for knowledge and waits up to 8 s. Only then does it mount the part that asks for recommendations, which waits up to 8 s again. Inside that second request the API asks for the same knowledge state a second time. A third knowledge request and a second recommendation request follow after the lesson is on screen; they do not delay it. The likely source is the personalisation and video lookups, which call the same ML endpoints.

**Proposal, not built:**
1. Ask for recommendations at the same time as knowledge. The worst case falls to about 8 s.
2. When knowledge comes back as "Updating", show the page's own ranking at once and add the model's reasons later.
3. Share one knowledge request per student between calls that overlap in the API.
4. Load `/assessments/mastery` once per page.

## Reported, not changed

- **All 10 civil engineering lessons (topics 51 to 60) are too wide for a phone.** At 360 and 390 px the text is cut off on the right and the Send button of the "Ask about this topic" box is off the screen: its right edge is at 404 to 580 px, depending on the lesson. The 11 ISE lessons fit. This branch changes no lesson page or layout file, so the problem is older. The existing checks miss it, including the new notice test, because the page itself does not grow; a container inside it does. It needs its own fix and a test that looks inside that container.
- **Steve can name an old topic.** `SteveProvider.jsx` uses mastery only to tell whether a student is new, so it cannot suggest one. The server side can: for a student moved from ISE 4 to CV 3, `/steve/brief` for topic 51 returned "SQL and Relational Algebra" and "Normalization" as weak topics. `steveService.js` gives the same list to Steve's chat.
- The ML service returns at most 11 topics and old ones can use those places. Current topics it leaves out are still shown, ranked by level but without a reason from the model.
- `videoService.js` reads the model's list directly, but only for the ids of similar students.

## Tests before run 13 was read

Local, Windows, Node 25.6.1, MariaDB. Database `learnifyx_test`, rebuilt for each run.

| Suite | Passed | Failed | Skipped |
|---|---|---|---|
| unit | 160/160 (b) | 0 | 0 |
| db | 8/8 | 0 | 0 |
| api | 101/101 | 0 | 0 |
| content | 538/538 | 0 | 0 |
| ml | 25/25 | 0 | 0 |
| live-tests | 22/22 (load p95: 244 / 1394 / 1861 ms) | 0 | 0 |
| e2e | 116/116 | 0 | 0 |

(b) The first run failed. Every assertion passed, but one new file from part 2, `roadmap-catalogue.test.mjs`, crashed Node on exit while it closed its network sockets. Run on its own it failed 15 of 15 times. Commit `16bea8f` gives it the model's answer without a socket: 0 of 15 failed, and the full suite then passed. It still fails when the old bug is put back. The other six suites ran before this commit, which changes only that one file.

Not run: anything on TiDB (no Docker here), `test:network`, `test:live` and `smoke_live.mjs` (forbidden).

## Commands

```
npm run test:unit | test:db | test:api | test:content | test:ml | test:live-tests | test:e2e
node tests/run.mjs e2e "--only=(overlap|pages|teacher|notice)"
node tests/run.mjs live --only=load
```

Set `E2E_SHOTS` to a folder to keep the notice screenshots.

## Risks

- The load test can still fail on this laptop, for reasons that were there before Phase 1.
- Test runs on Node 25 can crash while coverage is recorded.
- The branch needs a green GitHub Actions run on Node 24 and TiDB before it is merged.
- The dashboard is slow while the ML service wakes up, until the proposal above is built.

## Rollback

No database change. Revert in this order: `6c22a5a`, `d8b5760`, `41ef365`, `112ca39`, `2703adc`, `38c5466`, `8cbffe1`, `b8d80f9`, `d8dc6ad`, `16bea8f`, `d1eb159`, `dd3438c`, `8c6732f`, and for all of Phase 1 then `67355e8`, `066e9f3`. `8cbffe1`, `b8d80f9`, `16bea8f` and `d1eb159` change only tests and the audit script.

## Left on the laptop

Git no longer lists the two temporary copies, but Windows refused to delete their folders: `C:\dev\learnifyx-baseline` and `C:\dev\learnifyx-corrected`, 777 MB together. Two leftover entries with the same names are in `.git\worktrees`. The copies had no uncommitted changes and can be deleted.
