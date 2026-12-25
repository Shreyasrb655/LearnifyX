# Phase 1C: how to start with GPT's definitive correction (1C-10, 1C-11, 1C-12)

From: Claude (reviewer), 25 December 2026. For: Claude Code. On top of `1a44468`, branch `phase1c-beginner-access`.

**The assignment is GPT's text, `docs/PHASE1C_DEFINITIVE.md`.** Shreyas decided on 25 December to do it in full, with the order of the answers kept
in the database. This file only saves you time: a tested first step, a design to check, and what I know of the code. Where the two differ, GPT's
text counts, and the real code counts more than both.

## 1. First step: `docs/PHASE1C_LAST.patch`

Three small fixes on `1a44468` with three tests. Each test fails on `1a44468` and passes with the patch.

| | What I saw on `1a44468` | In the patch |
|---|---|---|
| **1C-11** | reproduced on the real service and database: the answer stays the old one | `older()` compares with what is saved, not with what arrived |
| **1C-12** | reproduced in Chromium with the real server: it keeps "unsure" | `handsIn()` notes in `sent` that the hand-in had this question |
| **1C-10** | seen in Chromium: an answer typed without a connection waits in the socket's buffer and is sent before `test:join` when it is back. **Not** done with a restarted server | `send()` gives nothing to a socket that is not connected; `join()` sends what the page shows |

For 1C-12: with something marked unsure the page asks "Submit anyway" first, so by hand the 0.7 seconds are hardly possible. The hand-in's answer was
written by the test, as in the older tests of that file.

Review it, apply it, run `hand-in-order` and `hand-in-editing`, commit and **push**. This commit is the version we can always go back to.

## 2. A design to check for the numbers in the database

Migration `tidb_31` and `31`, only nullable columns, safe to run again:
- `test_live_answers.answer_no` (BIGINT NULL): the number of the message that this row holds
- `assessment_attempts.hand_in_no` (BIGINT NULL): the last hand-in that was kept, of the page in use

How it could work:
- An answer: under the attempt's lock, it is older when `no < answer_no` or `no <= hand_in_no`. The same number again: the same content is a repeat,
  other content is superseded. The same content with a higher number still moves `answer_no`.
- An emptied answer has a row already (`response` JSON null), so its number stays. Check this also for a question that had no row.
- A hand-in: `newer()` = rows with `answer_no > no`. Keeping it sets `hand_in_no` in the same transaction.
- `takeOver()`: in the statement's transaction that changes `active_page`, set `hand_in_no` and all `answer_no` of the attempt to NULL. The new page
  begins from nothing, and `page` (who wrote it) keeps its meaning. Opening again with the same page name must not reset them.
- NULL means: not known, so nothing is refused because of it. Never fill it in for old rows.
- When a transaction fails the database takes the numbers back by itself. So the `numbers` map can go, and `undone` in `transaction.js` with it, if
  nothing else needs them. Keep the tests that came with them.
- A hand-in without a number (a page from before the deploy) comes after everything that was saved when it arrived.

Look out for: TiDB reads under the lock (run 46), one more write for each hand-in when a class hands in together, `numbers` cleared at the end of an
attempt, and numbers up to 1,000,000,000 on both ways in (socket and HTTP).

## 3. Deploy script

`deploy.ps1` has step 3b for `tidb_30` and stops when it is not exactly 6 columns. `tidb_31` needs a step of its own with its own count, before the
push, and `tests/db/migrations.test.mjs` needs it too. Neither 30 nor 31 is on the live database yet. Try the script with its dry run. The version that
is live now (`1f87f0d`) must run on the changed database.

## 4. So that it does not take longer than it must

- Order: the patch and push; migration, server and deploy script; restart tests with a really restarted API process; GPT's groups A to F (use the
  tests that exist, and write in the report which test covers which line); the model with restarts; the report.
- Push after each finished step. The full run here and GitHub go on while you work on the next step. Both GitHub rounds must be green on the last
  commit that changes the app.
- After each step tell Shreyas in one or two lines what is done and what is next.
- A fault you find in something that is not part of this: write it down, do not build it.

You may push the branch `phase1c-beginner-access`. No push to `master`, no force push, no `deploy.ps1` except its dry run. Test data only in
`learnifyx_test*`. From `docs/` commit only `PHASE*.md`. No `.patch`, PDF or `.claude/`. No test loosened, skipped or retried.
