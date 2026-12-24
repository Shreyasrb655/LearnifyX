# Phase 1C: one page at a time (1C-03, 1C-04, 1C-05)

From: Claude (reviewer), 24 December 2026. For: Claude Code. On top of `a0adedb`, branch `phase1c-beginner-access`.
Patch: `docs/PHASE1C_ONE_PAGE.patch`, and the reproduction of the faults: `docs/PHASE1C_ONE_PAGE_BEFORE.spec.mjs`. I made and tested
both. Commit this `.md` file, not those two.

## 1. What this is about

GPT reviewed `a0adedb` and found three faults. I reproduced all of them in two real browsers with GPT's numbers:

| | What the student did | Should be | `a0adedb` gives |
|---|---|---|---|
| 1C-03 A | Took back the 7th answer on B; the timer of the old page A handed in | 6 of 11, 54.55%, rejected | 7 of 11, 63.64%, accepted |
| 1C-03 B | The same with "I don't know this yet" | 6 real, 0 unsure, does not count for beginner access | 6 real, 1 unsure, counts |
| 1C-04 | Emptied an answer on A without a connection, closed it, answered on B, opened A again | 7 of 11, 63.64% | 6 of 11, 54.55% |
| 1C-05 | The same in a class test, A only got its connection back | 3 of 3, 100% | 2 of 3, 66.67% |

This is the third round of the same kind of fault. Each round repaired one way in which two pages that are open together
can disagree. As long as two pages may write to one test, there is always another way. So this round changes the rule
instead of adding a fourth repair:

**A running test is used on one page at a time: the page that opened it last.**

- The other page pauses at once and shows "This test is open somewhere else", the time left and a button **Continue here**.
  Pressing it moves the test back, and then the other page pauses.
- The server refuses everything a paused page sends: answers, position, focus, idle, leaving the window, hand-in
  (`409 TEST_MOVED`). This is decided in the database, under a lock on the attempt's row, not in the browser.
- When the time is up on a paused page, it waits 20 seconds and then asks the server to hand in **what is saved**. It sends no
  answers of its own. The device that is in use may be switched off by then.
- Signing in on several devices works as before. Only a running test is on one page.

Shreyas has been told about this change of behaviour. It replaces GPT's section 2 (keeping a history for each question) and
most of section 3. GPT's findings, its 16 invariants and its test matrix still have to hold: section 5 shows where each is met.

## 2. How a page knows whether its own draft is the newest work

A page that is opened again finds a draft on its device. Is it newer than what the server holds (work done without a
connection), or older (the student went on elsewhere)? The page cannot know that. The server can.

- Each opening gets its own random name (`page`), and the draft carries the name of the page that wrote it.
- `assessment_attempts.active_page`: the page in use.
- `assessment_attempts.current_pages`: the page that saved something last, and every opening since. Whatever they show is not
  out of date. When a page saves something new, the list becomes only that page.
- When a test is opened, the page sends the names on the drafts this browser keeps. If one is in the list, nobody else saved
  anything since: `draft_page`, and **all of the draft counts**, also emptied answers. If none is: `overtaken`, and
  **what the server holds counts**, with one exception: a question that was changed here without a connection, and that nobody
  touched on the server since, keeps the change (`draftStillCounts`).
- If the reply to "Start" is lost, the next opening gets the same answer, because the list only grows until somebody saves.

`withSaved()` now also knows the difference between "emptied" and "never saved" (GPT's 1C-03), for clients that send no name.

## 3. The migration

`30_beginner_access.sql` and `tidb_30_beginner_access.sql` are not on TiDB yet, so the two columns go into them: now **five**
nullable columns instead of three. `deploy.ps1` step 3b expects 5. No backfill, no second migration, and the old code runs with these
columns present. **Check first that nobody ran migration 30 on TiDB** (the deploy of 24 December was `1f87f0d`, without it).
Your local database may already have the first three: running the file again adds the other two.

## 4. What to do

1. Read `CLAUDE.md`, this file, GPT's brief if Shreyas pastes it, and section 16 of `PHASE1C_REPORT.md`.
2. **Before the patch:** reproduce the four cases of section 1 on `a0adedb` with `PHASE1C_ONE_PAGE_BEFORE.spec.mjs` (its first lines
   say how). All four must fail with the numbers of section 1. With the patch all four must pass. Then delete the copy.
3. `git apply docs/PHASE1C_ONE_PAGE.patch`. Read every line as if a stranger wrote it. Last time you found two real mistakes in my
   patch; look for them again. Start with these:
   - `takeOver` and `fromActivePage`: can an answer of a paused page arrive after the other page has read the saved answers?
   - `isOvertaken`, `draftStillCounts`, `startingState`, `startingAnswers`: can the student's newest work lose anywhere?
   - `stop()` in `useLiveTest`: does anything still go out, or into the draft, after it?
   - `useMovedHandIn`: can it hand in too early, twice, or for ever? A teacher adding time is the case to look at.
   - Every caller of `startEvaluation`, `startTopicTest` and `joinClassTest`, also scripts.
   - Memory and listeners: the `storage` listener, the timers, the second Socket.IO room.
4. Fix what you find, each with a test that failed before.
5. Run everything (`node tests/run.mjs all`), the model test with two other seeds (`MODEL_SEED=1`, `MODEL_SEED=500000`), and the new
   and the stale-page tests three times in a row without changing the code. WebKit too: I could not run it here.
6. Do the end-of-run check of Part A (A10): look at the whole diff against `a0adedb` for anything that could still go wrong.
7. Add section 17 to `docs/PHASE1C_REPORT.md` (the list is in section 8 below), and correct sections 12 and 16 where they name
   limits that are gone. Update `TESTING.md` if it describes the suites.
8. Commit in small steps, push the branch, and get **two green GitHub runs on the same commit**. The last run took 37 of its 40 minutes. I
   tagged only two new tests for WebKit, and the model test takes about 40 seconds here. If a run gets close to 40 minutes, raise
   `timeout-minutes` in the workflow. Do not skip, shorten or retry a test for it.

## 5. GPT's requirements and where they are met

| GPT | Here |
|---|---|
| 1C-03 emptied is not "no row" | `withSaved`; `tests/db/one-page.test.mjs`, first two tests |
| 1C-04 a fetched answer is no permission for an old draft | `overtaken`: the server's answer counts. Unit, model and browser tests |
| 1C-05 all kinds of tests, enforced on the server | `isActive` for evaluation, topic and class tests alike; no "I don't know" outside the evaluation |
| I01, I03, I04, I15 | An older page cannot write at all |
| I02 | `emptied` in `withSaved`; a page that is overtaken shows it empty (B08) |
| I05, I07 | Unchanged rules of `PHASE1C_STALE_PAGE_FIX.md`; the model test loses confirmations at random |
| I06 | Only the page in use gets a confirmation, and it knows all that is held, so nothing it sends is ignored |
| I08 to I10, I14 | Not touched: the hand-in transaction, ownership, one row for each question |
| I11 the student's own hand-in | What the page in use shows counts. A paused page has no hand-in button, and one that does not know yet gets 409 and pauses |
| I12, I13, I16 | The timer, a paused page, "End test" and a retry after 503 read the same saved answers |
| Two pages at the same moment | Row lock for each save, no loops; `opened somewhere else while an answer is being saved`, 40 rounds |
| Section 8, model with 1,000 sequences | `tests/db/one-page-model.test.mjs`: two tabs and a second device, lost confirmations, lost replies to "Start", no connection, reload, timer, paused timer, "End test". Seed 20261224 |
| Section 9 | One transaction for each saved answer, no lock while SQL runs, at most 12 names in the list, 30 students on two devices each |

GPT's F case (both devices have changes the server never got): the page in use counts. The other one keeps what it answered where
nobody else answered. Nothing is merged silently, because the student has to press "Continue here" and sees the result.

## 6. Tests that had to change, and why

- `stale-page.spec.mjs`, the timer of the old page: a paused page is only allowed to hand in when the time is up **for the server**, so
  the test moves the server's start time too, not only the clock of the browser.
- The same file, the student's own hand-in: its request now also carries `page`.
- The same file, "a confirmation that arrives late": it waits until the page has joined before it holds confirmations back. It sometimes
  held back the one of joining, and then failed. The check itself is the same.
- `migrations.test.mjs`: five columns. `expected-tests.mjs`: 286 unit tests.

No other expectation was changed, and none was loosened.

## 7. What I ran, on a copy of `a0adedb` with this patch

| | Result |
|---|---|
| Unit, database, API, live | 286, 112, 129 and 27, all pass |
| Browser, all 235 of that moment | 231 pass. 3 fail only because YouTube pictures are blocked in my environment, 1 was the unsteady test of section 6 |
| New, stale-page and second-device browser tests, twice, final code | 76 of 76 |
| Model test | 1,200 sequences pass. With one rule broken on purpose it fails (6 different ways) |
| 18 random sessions in real browsers: two tabs and a second device, 26 steps each, lost connections | after every step what is saved is what the page in use shows; a paused page never changed anything |
| Saving one answer, 30 students at once | median 61 to 65 ms with the patch, 59 to 75 ms before: no difference |

The model test already found one fault in my own first version (a lost confirmation, and then another device that only looked), so
it is worth keeping. I could **not** run: MariaDB, TiDB (I use MySQL 9.7), WebKit, Windows, Node 25, and the YouTube tests. In all there should now be
1,379 tests: 41 more (4 unit, 16 database, 5 live, 16 browser of which 2 in WebKit).

## 8. Rules, and the report

Not to change: scoring, the 60% rule, SQL grading and its retry, mastery, points, badges, knowledge tracing, the roadmap, beginner access. No new
dependency. No deploy, no `master`, no force push, no real student account, no seed script on TiDB. From `docs/` commit only the
`.md` files that `CLAUDE.md` allows.

Section 17 of the report: the cause of each finding, why the earlier tests missed it, the new rule, emptied against never saved, before and after
with numbers, files, what you corrected in my patch, test results, the model test, speed before and after (one saved
answer; 30 students), old drafts and old pages, what is left, and what you could not check.

Known and accepted, please list them:

- Work done without a connection on a question that somebody else changed since is replaced by the newer one. The student sees that at once.
- The page in use has no connection when the time runs out, and another page is open: what was saved until then is handed in.
- A page that was open during the deploy itself sends no name. For it the old rules hold until it is loaded again.

**Final answer to Shreyas, under 300 words, in plain language:** the commit, the four cases before and after, what you corrected in the patch, test
totals, the two GitHub runs, anything still open, anything he has to decide.
