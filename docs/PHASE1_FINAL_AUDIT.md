# Phase 1 final audit: fix in this run

23 Dec 2026, code read at `da116ce`. This adds to `docs/PHASE1_SQL_TIMEOUT_FIX.md`. Do both in the same run.
Shreyas wants this to be the last fix round before the deploy, so also do the end-of-run check at the bottom.

## Must fix

### 1. One made-up Normalization answer can freeze or crash the server

`grade()` in `backend/src/tasks/logic/normalise.js` calls `normalFormOf()` on every submitted table before it uses the check for
made-up columns. `subsets()` builds every subset, so the work doubles with each extra column. Measured on one answer:

| Columns sent | Time |
|---|---|
| 14 | 0.07 s |
| 18 | 0.8 s |
| 20 | 3.5 s |

By that growth, 24 columns take about a minute and 30 run out of memory. It runs on the main thread, so every student waits.
The page cannot send this, but any signed-in student can with a direct request or socket message, in a topic or class test.

- If a table holds a column that is not in `spec.attrs`, stop before any subset work. The mark is already 0 in that case, so no
  score changes. Remove duplicate columns first. Keep the rubric readable.
- Limit the size of one response (suggestion: 20,000 characters as JSON) at the submit validator and in `reportAnswer()`, with
  a clear 400. Check that the largest honest answer of every task and question type is far below it.
- Do the same check in the frontend copy through the sync script.
- **An answer already saved must not break the server again** when a teacher ends the test or the expiry tick hands it in.

### 2. Answers are lost when a student changes device during a test

The server holds every answer in `test_live_answers`, but `attemptPayload()` does not send them back on resume, and both runners start only from
the browser's own draft (`readDraft`). On another device, in a private window or after site data is cleared, the test opens empty. If the
time is already up, it hands in at once with no answers: a class test gets 0 and an evaluation is rejected, while the server has the work.

- When an attempt is resumed, send the student's own saved answers (question id and response only, never right or wrong).
- In `EvaluationRunner.jsx` and `AssessmentRunner.jsx`: the local draft wins for a question it holds; a question missing from it is
  filled from the server. An answer the student cleared must stay cleared.
- Do this before the timer can hand in. Class tests, evaluations and topic tests all need it.
- Test: answer 7, open the same attempt in a second browser context with empty storage, and hand in. All 7 count. Repeat with the time
  already up.

### 3. A slow grade can delay or lose the newest live answer

`reportAnswer()` grades first and saves after, and answers from one socket wait in line (`inOrder`). One slow SQL check holds up every later
answer. If the teacher ends the test then, the newest answers are not in it. After a reconnect, the old socket's slow grade can also save an
older answer over a newer one.

- Save the response first, then grade, and store the marks only if the saved response is still the one graded.
- On reconnect, the page sends its current answers again: one sent just before the connection dropped is otherwise lost.

## Checked, no fault found

- Every search task solved again with a second, separate solver: all 5 keys agree.
- Robot keys read against their written rules, wrong SQL queries tried against the evaluation data (they fail, as they should).
- 1.5 million possible percentage totals and 500,000 random answers (earlier today).
- Broken and empty values sent to every grader: no exception and nothing accepted.
- Sign-in, password reset, admin code, quiz answers not sent to students, roles on admin routes, the ML service token.

## End-of-run check, before you report

Look for the same kinds of fault in the whole submit path, not only the lines you changed:

1. **Server trouble turned into a student's mistake:** every `catch`, timeout and default value between an answer and a saved score.
2. **Work lost:** every way a test can start, resume, reconnect, expire, be ended or be handed in twice, with a second device.
3. **One student hurting all:** every loop, regex or list whose size comes from a request, in tests, class tests, Steve, videos and
   personalise routes. Send oversized and malformed input to each.
4. **Two numbers for one fact:** result page, reload, teacher's page, class results, dashboard, Progress and Steve for one student.
5. **Two things at once:** hand-in with teacher end, expiry with hand-in, double start, retry after a lost reply.

Turn each check into a test that stays in the suite. Fix what causes a wrong score, a lockout, a crash, lost work or a security
risk. List anything else without changing it. Say plainly what you could not test.
