# Phase 1C: the order of answers and hand-ins (1C-08, 1C-09)

From: Claude (reviewer), 25 December 2026. For: Claude Code. On top of `970d982`, branch `phase1c-beginner-access`.
Patch: `docs/PHASE1C_ORDER.patch`, made and tested by me. Commit this `.md` file, not the patch. It answers GPT's "Phase 1C final recovery
correction". Everything that GPT's text asks for is in here, so you do not need that text.

## 1. What is wrong

All of it is about a hand-in whose SQL cannot be checked (503). The server then keeps the answers of the hand-in ("Your answers are saved").

| | What happens | On `970d982` | With the patch |
|---|---|---|---|
| **1C-08** | An answer is sent, waits on its way, and arrives after the hand-in was kept | the older answer replaces the hand-in's | the hand-in's stays, and the page is told `superseded` |
| **1C-09** | An answer is changed **and confirmed** while the SQL of the hand-in runs | keeping the hand-in puts the older answer back | the confirmed one stays |
| **3** (new) | The same as 1C-09, but the hand-in **works** | the confirmed answer is missing in the result | it counts |
| **4** (new) | The live connection is down while the hand-in is kept; the student goes back to the answer before, or marks "I don't know this yet"; then the connection is back | the page thinks the server has that already, or the server refuses it: it holds one thing, the page shows another | the server gets what the page shows |
| **5** (new) | A hand-in that was overtaken by a newer one arrives late | its older answers replace the newer ones | what the newer one kept counts |

I reproduced 1C-08 and 1C-09 on the real services with gates, no waiting times. On `970d982` **60 of the 63** new database tests fail. The three
others describe what was right before and must stay so.

**Cause.** The page numbers its answers (1C-06), but the hand-in had no number. The server guessed its place from what had arrived until it was
kept, and that is wrong in both directions: an older message that had not arrived yet looked newer, and a newer one that had arrived looked older.

## 2. The rule

**A page numbers everything it sends about its answers, also its hand-in, from one count. For each question the highest number counts.**

Server (`liveTestService.js`):
- `numbered()`: `last` = the highest number that arrived, `saved` = the number of what the server holds, `upTo` = the last hand-in that was kept.
- `numberedHandIn()` is asked as soon as the hand-in arrives, before anything is waited for. `newer()` are the questions with a confirmed answer
  after it: for those the saved answer is used, in the hand-in and when it is kept. `kept()` moves `upTo`. `late()` is case 5.
- All of it is read and changed while the attempt's row is locked, before the commit, and undone when the transaction fails. An answer that could
  not be saved is not in the way of the one before it.
- An overtaken message is answered `{ ok: true, superseded: true }`. The page does not take it for saved.
- `no` in the hand-in is optional: a whole number from 1 to 1,000,000,000, else 400. A page from before the deploy sends none. Its hand-in comes
  after everything that had arrived when it came in.

Page (`useLiveTest.js` and both runners):
- `handsIn()` gives the hand-in its number. For every answer that differs from what was confirmed, it notes that the server may hold it now.
- `resend()` after a hand-in that failed: every answer goes again, now, or as soon as the connection is back.
- While the hand-in is on its way the question is `inert`, and `setAnswer` and `toggleUnsure` refuse a change in the same frame. After a failure
  everything can be used again. This is for the student. The rule on the server does not depend on it.

No migration, no new column, no new dependency. No scoring rule, no 60% rule and no SQL retry is changed. Going back = the version before.

## 3. What to do

1. Read this file and `CLAUDE.md`.
2. **Before the patch:** apply only `tests/db/hand-in-order.test.mjs`, run it on `970d982`, and write down the result.
3. `git apply docs/PHASE1C_ORDER.patch`. Review every line; you have found real mistakes in all my earlier patches. Look most at:
   - **TiDB**, which I cannot run: `withSaved` and `newer()` are read under the lock on every hand-in now
   - can a number be left behind when a transaction fails, a deadlock is tried again, or the commit itself fails?
   - can a valid answer ever be taken for an older one (page opened again, "Continue here", two tabs, a server that restarted)?
   - `handsIn()`: does the timer's hand-in still use the right list (`settledIds` is asked before it)?
   - every place that calls `handIn` and `reportAnswer`
4. If you find a fault: a test that fails first, then the fix. **Do not loosen, skip or retry a test.**
5. Add **section 19** to `docs/PHASE1C_REPORT.md`: reproduction, before and after, cause, rule, files, tests, migration (none), going back, what is left.
6. Run the new and touched files (`hand-in-order`, `under-the-lock`, `two-at-once`, `one-page*`, `hand-in-editing`, and the database part of the
   patch with `ORDER_RUNS=300`), the frontend build and `git diff --check`. Then commit and **push at once**. The full run here and both GitHub
   rounds go on at the same time. Tell Shreyas the commit as soon as it is pushed, so GPT can begin.
7. When everything is finished: the results in the report, and the final answer.

## 4. Tests

| Suite | Before | Now |
|---|---|---|
| Database | 148 | 211 |
| Browser | 258 | 263 |
| Everything | 1,425 | **1,493** |

`expected-tests.mjs` stays as it is (it counts unit and content tests).

One older test changes with the patch: `stale-page.spec.mjs` line 164 lists the exact fields of a hand-in, and `no` is a new one. It still fails if
`use_saved` or anything else is sent. The list of wrong values in `tests/live/one-page.test.mjs` got wrong values for `no` too.

Run by me with the patch: unit 289, database 211, API 129, live 27, and Chromium 247, of which 3 cannot pass here because YouTube is blocked in my
workspace. Not run by me: TiDB, MariaDB, iPhone (WebKit), content, ML and the gates.

Each of these, taken out of my patch alone, makes at least one new test fail: `newer()`, `kept()`, `late()`, `failed()`, both undo steps, both halves of
"older", `superseded`, the hand-in's number, `resend()`, `inert`, and both notes of `handsIn()`.

GPT's list, and where it is tested (`hand-in-order.test.mjs` unless named):

| GPT | Test |
|---|---|
| A01 to A05 | "older, …" at three places, with a gate; the random pages for the rest |
| A06, A07 | "older, … on its way: it reaches the server only later" |
| A08 | the same tests, without an earlier message for that question |
| A09, A10 | the same tests with "emptied" and "I do not know this yet" |
| B01 to B04 | "newer, …" during the SQL, just before it is kept, while it is kept, after it |
| B05 to B08 | the same tests: emptied, "I do not know this yet", a right one, back to the one before |
| B09, B10 | "two questions changed while the SQL ran …"; `hand-in-editing` with the connection lost |
| C01, C02 | every 1C-08 and 1C-09 test; "SQL cannot be checked three times" |
| C03, C05 | "not kept, because the database failed", "a newer answer whose transaction failed", "an answer that could not be saved" |
| C04 | "kept after a deadlock and a second try" |
| C06, C07 | "the same hand-in twice at once, and one whose answer was lost"; "an older hand-in …" |
| C08 | `hand-in-editing`: changed and handed in at once |
| C09, C10 | "while it is kept a teacher ends the test, or another page takes over" |
| D01 to D06 | every 1C-08 and 1C-09 test, once for each way to end |
| D07, D08 | `check()` opens the evaluation again in every test; `hand-in-editing` connects again |

`check()` also looks at the saved answer, the answer handed in, the count, the percentage, the status, whether an evaluation counts, that no answer is
there twice, and that a second hand-in is refused.

## 5. Known and left

- A server that restarts forgets the numbers. The messages it was working on are gone too, and the page sends everything again.
- If the commit of an answer itself fails at the very moment a hand-in waits for the lock, that hand-in can use the answer saved before instead of
  the one on the page. The student was not told that the new one is saved.
- The three open points of sections 17 and 18 (texts in the teacher's view) are as they were.

## 6. Limits

Push the branch only. No push to `master`, no force push, no `deploy.ps1`. Test data only in `learnifyx_test*`. From `docs/` commit only this file and
the report. No `.patch`, no PDF, no `.claude/`.

Final answer, under 350 words: the commit; 1C-08 and 1C-09 with one line of proof each; what you corrected in the patch; tests passed, failed and not
run; the GitHub run and both rounds; migration; what still blocks a release. Then the prompt for GPT's final review.
