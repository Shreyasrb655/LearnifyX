# Phase 1: final report

23 December 2026 (IST). Branch `phase1-polish`, on top of `da116ce`. Nothing was deployed or merged. `master`, TiDB, the live site
and Phase 1C were not touched. No migration, no new dependency, no change to scoring rules, level limits, models, saved scores or
the page design. No test was loosened or skipped, and none retries by itself. One suite was run
again by hand after a crash of Node; see "Open" and "Tests".

| # | What | Commit | Before | After |
|---|---|---|---|---|
| 1 | SQL marking | `784dd36` | right answer, engine 2.1 s late: 0 marks, all 5 SQL tasks | full marks, all 5 |
| 2 | Fake Normalization answers | `0c1a6b3` | 19 made-up columns froze the server 3.4 s | a few milliseconds, still 0 marks |
| 3 | Changing device mid-test | `9188c2f` | 7 saved evaluation answers: "not accepted" | all 7 count |
| 4 | Live answers | `fd8303e` | checked first, saved after; lost after a reconnect | saved first, sent again after a reconnect |
| 5 | `approach_choices` | `d3360e8` | three newest-first reads (GitHub error 8133) | oldest first, last row; same result |
| 6 | Audit: one student stopping the server | `ba4cc9b` | one request: over 5 minutes for everybody | refused at once |
| 7 | Audit: a test that cannot be handed in | `e0b29c5` | every hand-in refused, for good | the test ends normally |

Every fix has its own tests, and they failed on the old code first. The exceptions are named where they apply.

## 1. SQL marking

*Corrected on 24 December 2026: this section now describes marking after `b72ff99` (`PHASE1_SQL_RETRY_FIX.md`). The first
version of this report was written before that commit.*

**Cause.** One 2-second clock covered starting the worker, loading the engine, building the sample tables and running the query. On a
busy server the start alone used it up, and the answer was stored as wrong.

**Change.**
- The engine has 10 seconds to start. The student's 2 seconds begin when it is ready.
- When a student's query runs out of time or its worker crashes, the task's own reference query is run, with half the time (1 second).
  If that fails too, the server is to blame and the answer counts as not checked. If it finishes, the student's query gets **one second
  try**, and that try is what is marked. It gets 0 only when it fails twice in the same way; one timeout and one crash is "not checked".
  Until `b72ff99` a timeout was held against the student as soon as the reference query had finished, so one slow moment could give a right
  answer 0.
- The SQL answers of one hand-in are checked together, not one after another, with one check for each question and one shared deadline.
  At most four queries run at once for the whole server (`SQL_WORKERS`). The reply waits until every check has ended.
- SQL runs before the transaction, so no row or connection is held. Inside it, a result is used only for the same question and
  the same query. A retry after a deadlock uses the results again.
- If an answer cannot be checked: status 503, code `SQL_GRADING_UNAVAILABLE`, no score, no mastery, no points, the evaluation gate stays as
  it was. The answers are kept on the server and on the page, and the same button works again.
- The teacher sees "not checked yet" for such an answer, not "wrong".
- Automatic hand-ins (time up, last chance to leave the window) stay open and are tried again by the server every 10 seconds. "End test" tells the
  teacher that nothing is lost and can be pressed again.

**Worst case for one hand-in.** All its SQL together, waiting, starting, running, the reference query and the second try included, ends within 20 seconds
with a result or the 503. Three answers that are too expensive, on an engine that starts 1.5 seconds late, take about 9 seconds. The page gives up at 25. If the same hand-in is sent twice, the second one waits for the first and then has its own 20 seconds.

**Old scores.** `backend/scripts/list_sql_timeouts.mjs` lists saved answers that may have been hit by this. It only reads, and it was run only
on the test database. Whether real students are on such a list is not known.

## 2. Fake Normalization answers

**Cause.** The grader looked at every subset of the columns before it checked that the columns exist. Each extra column doubled the work.

**Change.** A table with a column that is not in the question gets 0 before any subset is built. One answer may hold 100,000 characters, checked at the
hand-in and for live answers. The largest honest answer is far below that. An answer already in the database cannot stop a hand-in.

**The limit is not the 20,000 you suggested.** An older test hands in an answer with 20,000 made-up steps (80,000 characters) and expects marks near 0,
not a refusal. I raised the limit (`417f1c2`) and left that test alone. At 100,000 characters the worst answer takes about 9 ms to mark.

**Marks.** 100,000 random answers with real columns: no mark and no step text changed.

## 3. Changing device mid-test

**Cause.** The server held the answers but did not send them when a test was opened again.

**Change.** A test that is opened again brings the student's own saved answers, never whether they are right. They are in place before the timer can hand in.
The draft on the device wins where it has an answer, and a cleared answer stays cleared. This holds for the evaluation, topic tests and class
tests.

**Before and after.** Time already up on the second device: 2 of 3 right gave 0 with nothing answered; now 66.67 with 2 answered.

## 4. Live answers

**Cause.** An answer was graded first and saved after, and the answers of one page waited in line behind it.

**Change.** The answer is saved, then checked. Marks are stored only if that answer is still the saved one. After a reconnect the page
sends its current answers again, also the cleared ones. Answers that are saved already change nothing.

## 5. `approach_choices`

**Cause.** Not our code: the storage of GitHub's test database can return an index entry without its row when it reads newest first
(`PHASE1_GITHUB_DATABASE_ERROR.md`).

**Change.** `learnerFor()`, `lastChoice()` and `currentApproach()` read oldest first and use the last row. The result is the same, also for equal times and no rows.

The database error itself cannot be produced on this computer. Only the GitHub runs can show that it is gone.

## The audit

### Found and fixed

| Check | Fault | Result now |
|---|---|---|
| 3 | A request with 2 million empty list entries held the server for more than 5 minutes (stopped by the test) | 400 or 413 at once. A request may be 1 MB (was 10), 100,000 values and 40 levels |
| 3 | A row of 19,900 semicolons as an SQL answer took 1.5 s of everybody's time, each time | under 60 ms |
| 3 | One SQL query that sorts, or returns very long texts, took 345 to 775 MB. The hosted server has 512 | under 60 MB, ends with an error, still 0 marks |
| 3 | Fix 1 made this possible: the same hand-in sent many times at once ran its SQL again for each copy, in the four places the class shares | once; the others find the test finished |
| 2 | A topic deleted during a test: the student, the teacher and the timer could never hand it in | it ends with the questions that are left |
| 1 | An unreadable answer saved by an older version stopped "End test" | it counts as no answer |

### Checked, no fault found

- **Two things at once:** hand-in with "End test", with time running out, with the last chance used, twice at once, three starts at once, an answer
  arriving during "End test". Six rounds each, for every kind of test it can happen to: one attempt, one score, points paid once.
- **A lost reply:** the page says to try again, and pressing again shows the saved result.
- **Time up without a connection:** the answers stay and the button hands them in.
- **Two numbers for one fact:** one student with an evaluation, two topic tests and a class test. Hand-in, reload, history, lesson page, teacher's
  live row, class results, CSV, step view, own result, Progress, teacher's pages and Steve agree.
- **Graders:** 60,000 random answers of any shape: always 0 to 1, never an error.

The checks are in the suite: `tests/api/oversized`, `tests/api/one-fact`, `tests/db/two-at-once`, `tests/db/answers-kept`, `tests/db/sql-hand-in`,
`tests/e2e/lost-reply`, `tests/e2e/second-device`, `tests/e2e/reconnect`, `tests/e2e/sql-unavailable`, and three unit files.

One existing test was made stricter: "it opens by itself at its time" had failed once, most likely because it accepted the notice of another class
test. It now waits for its own.

### Listed, not changed

1. An evaluation or topic test that cannot be handed in when its time is up (503, no connection) waits for the student to press the button.
   Only class tests are handed in by the server.
2. Back on the first device, its draft wins over newer answers given on the second one. This is the rule you gave ("the local draft wins").
3. A live answer whose saving fails with a database error is sent again only at the next change, reconnect or hand-in.
4. Some malformed requests that no page sends get a 500 instead of a 400. Nothing is saved and the server goes on.
5. Changing the approach, asking for missions and similar requests have no limit per student. Each adds a row.
6. The old quiz page says "Error submitting quiz" when the reply was lost, although the score is saved.
7. Results show whole or one-decimal percentages to students and two decimals to teachers (67% and 66.67%). The saved number is the same.
8. About 30 other queries read newest first. None has failed, but GitHub's test database could hit the same error on them.
9. The teacher's list can be up to 5 minutes behind.
10. After a change of semester, Steve's overall figure covers the current topics only.

## Tests

| Suite | At `da116ce` | Now | Result on this computer |
|---|---|---|---|
| unit | 235 | 258 | green (see below) |
| db | 9 | 49 | green |
| api | 112 | 116 | green |
| content | 539 | 539 | green |
| ml | 28 | 28 | green |
| live-tests | 22 | 22 | green; slowest 5% with 30 students: join 0.2 s, answer 0.7 s, hand-in 1.3 s |
| e2e | 137 | 149 | green |

The suites ran in two rounds, and three were red once:

- **api, round 1:** my new size limit refused an answer that an older test expects to be marked. The limit was wrong, not the test. Fixed in `417f1c2`.
- **db, round 1, and unit, round 2:** the Node crash above ended a setup script and a test file. The code was not changed for it. db was
  green in round 2, and unit was green when I ran it again. That is a repeat, not a fix.

## GitHub runs

The two runs of the pushed commit can only be known after the push, so their numbers and results are in the final message, not here.

Run 24 on `8603a94`, the first push of this work, was red: 2 of 49 db tests failed, every other suite passed. Both were faults of my new tests,
not of the app. TiDB returns JSON columns in another form than the database here: as objects, and with the keys in its own order. One
test could not put a question back, the other took the right saved answer for a different one. With data in TiDB's form, both tests fail before
`0818011` and pass after it. They check the same things as before. Error 8133 did not appear in that run.

The last run before this work was run 23 on `da116ce`: red twice on database error 8133, with all 1,082 tests passed both times.

## Open: a rare crash of Node that I could not explain

On this computer a Node process died four times with a memory fault inside Node itself, without a message from our code. Each time it was a
process that runs SQL tasks in worker threads, and the last time it was during ordinary SQL marking. **The server marks SQL the same
way, so I cannot rule it out for the live site.** There it would stop the server for everybody until Render starts it again.

| What ran (Node 25.6.1, this computer) | Processes | Crashes |
|---|---|---|
| The test suites: a setup script (3 database tests failed with it) and `tests/unit/sql-attempts` | two rounds | 2 |
| Answer keys of all tasks, SQL included, new code | about 1,050 | 2 |
| The same with the code of `da116ce` | 700 | 0 |
| SQL runs only, new code | about 1,480 | 0 |
| SQL runs only, code of `da116ce` | 1,320 | 0 |
| `tests/unit/sql-attempts` again, alone and 8 at a time | 267 | 0 |

- **Cause: not found.** Ending 18,000 workers in three different ways, and making Node optimise the engine far more often, did not bring it back.
- **Old or new: not known.** It was only seen with the new code, but two in a thousand is too rare for these numbers to decide it.
- **Node 24: never seen there.** GitHub and the live site use Node 24. The logs of 14 earlier GitHub runs have no such crash. I
  could not try Node 24 here, because it is not installed.
- **If it happens in a test:** answers of a class test are saved on the server as they are given, and the draft of the other tests is in the browser.

A next step would be the same loops on Node 24. If it shows up there, running SQL in a separate process would keep the server alive.

## Could not be tested

- **Render's real speed.** The slow engine is simulated with delays. The live server was not touched.
- **TiDB on this computer.** The new SQL ran on MariaDB here. TiDB runs it only on GitHub.
- **Error 8133.** See fix 5.
- **A real class on real phones.** Second devices and lost connections were tested with browsers on one computer.
- **More than one server.** The rules "one check at a time" and "one hand-in at a time" live in one process, as the live site has today. With several,
  the database lock still allows only one result; only some SQL would run twice.
