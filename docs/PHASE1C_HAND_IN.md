# Phase 1C: two things at the same moment

From: Claude (reviewer), 25 December 2026. For: Claude Code. On top of `31be399`, branch `phase1c-beginner-access`.
Patch: `docs/PHASE1C_HAND_IN.patch`, made and tested by me. Commit this `.md` file, not the patch. It contains the fixes for GPT's **1C-06** and
**1C-07** (page 2 of the PDF `LearnifyX_Claude_Phases_2-7`), and seven more faults of the same kind.

## 1. The cause

The one page rule holds. What was left is on the server, and it is one mistake in several places: **something is read first, the
attempt is locked later, and in between it may have changed.** The time in between is not short: SQL answers are checked there, up to 20 seconds.

Reproduced on `886a080` with the second action placed exactly in between (`31be399` has the same server code):

| | What happens at the same moment | Before | Now |
|---|---|---|---|
| A | A teacher presses "End test"; the student's 7th right answer is saved **and confirmed** | 6 of 11, 54.55%, not accepted | 7 of 11, 63.64%, accepted |
| B | The same when the server's clock, a paused page, the last warning, or the page's own timer ends the test | the confirmed answer is missing | it counts |
| C | An answer arrives just after the hand-in | confirmed, but not counted | refused |
| D | A teacher adds time while a test whose time ran out is handed in | "added", but the test is over | the test goes on |
| E | A teacher adds time, or sets the warnings back, just after the hand-in | "done", though it did nothing | 409 "This test has already finished" |
| F | A teacher sets the warnings back while the test is handed in for them | "done", but the test is over | the test goes on |
| G | The student's timer runs out as a teacher adds time, and the page has not heard of it | the test ends | the page gets the new time and goes on |
| H, **1C-07** | 2 of 2 warnings; page A reports 5 s away, page B takes over first | the third warning counts, and the test is handed in | `TEST_MOVED`, still 2, nobody is told, the test goes on |
| I, **1C-06** | A page loses its connection while an answer is being saved, connects again and saves a newer one; then the older one reaches the database | the older answer replaces the newer one, in storage and in the hand-in | the newer one stays |

Why no test saw it: `two-at-once.test.mjs` allowed an answer to be "counted or ignored" while the test was ended, without looking whether it
had been confirmed. The other tests did one thing after the other.

## 2. The rule

**Whatever ends or extends a running test decides from what is true while the attempt's row is locked.**

- `submitAttempt` takes a list, or a function that reads what is saved. The function is used again under the lock. Every answer is saved
  under the same lock (`fromActivePage`), so a confirmed answer is always in the hand-in.
- An SQL answer that is new under the lock has to be run first: once more outside the lock, and if the student goes on changing it, the last
  time inside the lock. That holds only this student's row, for at most the 20 seconds an SQL check may take. The same query is not run twice.
- `mayHandIn(attempt)` is asked under the lock for every way a test can end: the page in use, the time, the warnings.
- `addTime` and `resetWarnings` change only a running test, and say so when it was over. `reportAway` counts only for the page in use.
- **1C-06:** a page numbers its messages (`no`; it counted them already). `numbered()` keeps the highest number that arrived for each page and
  question, and `saveLive` asks under the lock whether a newer one has arrived. So answer, emptied, "I don't know" and A to B to A are all
  covered, also when the newer message changes nothing in the database. It is kept in memory like presence: a message that waits does not
  outlive the process, and Render runs one. A hand-in that was kept after a 503 is newer than everything that arrived before it.
- **1C-07:** the page in use and the increment are one `UPDATE`, so nothing can come between them. The hand-in after it stays outside.
- The page's timer sends the time limit it knows (`time_limit`). If a teacher added time since: `409 TEST_RUNNING` with the new
  `time_limit_seconds`. The page takes it over and goes on. `useElapsedTimer` can now run out a second time.

No migration, no new column, no new dependency. A client that sends no `time_limit` works as before.

Also in the patch: the close button of pop-up notifications is 44 px instead of 40.

## 3. What to do

1. Read this file and `CLAUDE.md`.
2. **Before the patch:** apply only `tests/db/under-the-lock.test.mjs` and run it on `31be399`. Write down which tests fail.
3. `git apply docs/PHASE1C_HAND_IN.patch`. Review every line. You have found real mistakes in both of my earlier patches. Look at:
   - `handInNow` and `handInLocked`: can it loop, hand in twice, or hold the lock while it waits for another connection?
   - `numbered`: the page counts for the whole tab (`messageNo`), so the number never starts again under a name the server
     knows. Can a valid answer ever be taken for an older one?
   - every caller of `submitAttempt`, also scripts and seeds
   - `mayHandIn` for each way to end: can a test that should end stay open for ever?
   - the two runners after `TEST_RUNNING`: timer, error text, the hand-in button, a second expiry
   - the page after an answer that is now refused because the test was handed in
4. Then look for **any other pair** of actions on a running test that reads before it locks, and list the pairs you checked in the report. Do not
   change class test planning (cancel, edit, delete); that is not part of Phase 1C.
5. Run everything, and the new tests three times in a row. Two of them use random timing on purpose, so run them also with the computer under load.
6. Add section 18 to `docs/PHASE1C_REPORT.md`: the cause, why the tests missed it, before and after, the pairs you checked, what you corrected,
   what is left. Raise the numbers in `tests/lib/expected-tests.mjs` if a suite needs it.
7. Commit in small steps, push the branch, and get **two green GitHub runs on the same commit** (the app's logic changed). If a run is red because
   of a test, find out why before you start another round.

## 4. Tests that changed

- `two-at-once.test.mjs`: "counted or ignored" is now "counted when it was confirmed, else refused". Stricter.
- `one-page.test.mjs`: one test looks at the list that is handed in; it is a function now. The same check.
- `one-page-model.test.mjs`: its pages send the number too. The same checks.
- `tests/live/one-page.test.mjs`: also `time_limit` with wrong values, and the new time in the answer.
- `stale-page.spec.mjs`: one line waits until the row is saved instead of a fixed time. The same check.
- New: `tests/db/under-the-lock.test.mjs` (29) and `tests/e2e/time-added.spec.mjs` (5).

## 5. What I ran on a copy

| | Result |
|---|---|
| `under-the-lock.test.mjs` on `31be399` | all 29 fail, each on its assertion, also the random one, where nothing is placed by hand |
| The same with the patch | 29 of 29 |
| Unit, database, API, live | 287, 143, 129 and 27, all pass |
| Browser | 238 of 241 before 1C-06 was added; the other 3 need YouTube, which is blocked here. With it, the six files about test pages again: 48 of 49. The one failure was a fixed wait that was too short while other tests ran beside it (12 of 12 alone); it now waits for the row |
| Each new rule broken on purpose (10 ways) | a test fails every time |

I could **not** run: TiDB, MariaDB (I use MySQL 9.7), WebKit, Windows, the YouTube tests.

## 6. Rules

Not to change: scoring, the 60% rule, SQL grading and its retry, mastery, points, knowledge tracing, the one page rule. No deploy, no `master`, no
force push, no real student account. No test loosened, skipped or retried.

**Final answer to Shreyas, under 250 words, in plain language:** the commit, the run links, before and after, what you corrected, the pairs you
checked, anything still open.
