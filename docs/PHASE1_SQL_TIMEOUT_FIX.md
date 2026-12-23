# Phase 1: a slow server must never mark a correct SQL answer wrong

Approved scope, 23 Dec 2026. Release-blocking. Part A holds additions from checking the reviewer's brief
against the code at `da116ce`. Part B is the reviewer's brief, unchanged. Where they differ, follow Part A.

## Part A: additions

1. **Reproduced.** With 2100 ms added before the worker starts, all 5 SQL tasks in the bank give
   `is_correct = false`, `partial_score = 0`, "The query took too long." for their own reference answer. The delay
   can be injected with `node --require` and a file that sleeps when `isMainThread` is false, so no test control
   is needed in the app.

2. **Why it matters on the live site.** One SQL check costs about 80 ms of processor time here. Render's free
   plan gives 0.1 CPU, so about 0.8 s alone and, with `SQL_WORKERS = 4` sharing it, about 3 s. That is an estimate, not a
   measurement on Render. `sqlRunner.js` is the same at `4dd262d`, so the live site has this now.

3. **Run SQL before the transaction, not inside it.** `submitAttempt()` grades while it holds the attempt's row lock and a
   database connection, and retries the whole thing on a deadlock. A 10 s start limit inside that would hold both for
   much longer. So:
   - run the submitted SQL answers first, outside `withTransaction`, and pass the results in;
   - inside the transaction keep today's checks, lock order and grading, and use a result only if it belongs to the
     same served question and the same SQL text;
   - reuse the results on a deadlock retry;
   - read ownership and status first, so a finished or foreign attempt never starts a worker.
   If SQL cannot be checked, the transaction never begins, so there is nothing to roll back.

4. **Total time.** `frontend/src/services/api.js` gives up after 25 s. Queueing, starting and running every SQL answer of one
   hand-in must finish or return the 503 within 20 s. State the worst case.

5. **An unclear timeout of the student's query.** Do not guess from the clock. Run the task's own reference query under the same
   limit. If that also times out, the server is slow: infrastructure error. If it finishes, the student's
   query is too expensive and today's rule applies. One control run at most.

6. **Live answers.** On an infrastructure error in `reportAnswer()`, save the response, and do not show it as wrong on the
   teacher's page or count it in running right, partly or points. Show it as answered and not checked yet. Grade it
   again on the next update or at the hand-in. Use the existing columns if they can carry this; if not, stop and explain
   before adding a migration.

7. **Automatic hand-ins.** For class tests, `submitExpired()` throws, the attempt stays `in_progress`, and the 10 s tick tries
   again, so it already recovers. Prove it with a test. Check two cases that do not have this:
   - `reportAway()` after the last chance: the attempt must still be handed in by the server, and the student must not
     be able to change answers meanwhile.
   - `endTest()`: the teacher sees that checking has not finished, and pressing again is safe.

8. **`approach_choices`.** GitHub run 23 is already diagnosed in `docs/PHASE1_GITHUB_DATABASE_ERROR.md`: a fault in the
   storage of GitHub's test TiDB. Do not add a retry, which section 9 of Part B suggests. Instead, in a separate
   commit, change all three newest-first reads of that table (`learnerFor()` in `videoService.js`; `lastChoice()` and
   `currentApproach()` in `personaliseService.js`) to read oldest first and use the last row. Each must return the same row
   as before, including for equal times and no rows. If this is already done, keep it.

9. **Read-only check for past answers.** Write a script that lists saved SQL answers whose `rubric` holds "The query took too long." or
   "The query could not be run.". Test it on the disposable database only. Change no saved score.

10. **Stop and ask** if this needs a migration, a change to the level rules, or a rewrite of `submitAttempt()` beyond point 3.

## Part B: the reviewer's brief

LEARNIFYX — FINAL PHASE 1 CORRECTION BEFORE 1C

Repository: Shreyasrb655/Major-project
Branch: phase1-polish
Reviewed commit: da116ce

OBJECTIVE

Resolve the confirmed SQL grading defect, verify the
correction and prepare Phase 1 for final approval.

Work autonomously. Implement and test the correction.
Do not stop after providing an implementation plan.

Read docs/PHASE1_POLISH_REPORT.md first.

Avoid unrelated refactoring, UI redesigns, dependency
upgrades and changes to teaching algorithms.

==================================================
1. CONFIRMED DEFECT — INCORRECT SQL GRADING
==================================================

The SQL worker timeout includes initialization,
WebAssembly setup, database creation and schema loading.

A correct answer can receive zero marks because the
server takes too long to initialize the SQL worker.

Independently reproduced using evaluation item sql-e1.

Input:

SELECT usn, name FROM (students) WHERE cgpa >= 8.0

Expected:
is_correct = true
partial_score = 1

Observed under delayed worker startup of 2100 ms:
is_correct = false
partial_score = 0
error = "The query took too long."

Five valid SQL answers also failed during an ordinary
parallel local test run without injected delays.

The 90-concurrent-query test timed out twice locally.

This defect predates the polish changes but remains
a deployment blocker because it can affect scores
and personalized learning placement.

==================================================
2. INSPECT THESE FILES
==================================================

backend/src/tasks/sqlRunner.js
backend/src/tasks/sqlWorker.js
backend/src/tasks/logic/sqlTask.js
backend/src/tasks/index.js
backend/src/services/assessmentService.js
backend/src/services/liveTestService.js
backend/src/services/classTestService.js
backend/src/utils/transaction.js

Inspect related submission controllers, frontend
submission handlers and existing draft recovery
only where necessary.

Relevant tests:

tests/unit/sql-runner.test.mjs
tests/unit/sql-attempts.test.mjs
tests/unit/grading.test.mjs
tests/unit/grading-random.test.mjs
tests/unit/percent.test.mjs

==================================================
3. CORRECT THE SQL WORKER LIFECYCLE
==================================================

Implement separate initialization and execution phases.

Recommended protocol:

A. Parent creates the worker.
B. Start a bounded initialization timer.
C. Worker initializes sql.js and WebAssembly.
D. Create database, load trusted schema and apply
   existing memory restrictions.
E. Worker sends a READY message.
F. Parent clears initialization timer.
G. Parent starts the existing execution timer and
   sends an EXECUTE message.
H. Worker prepares and executes the student query.
I. Worker returns the result or classified error.
J. Parent terminates worker and releases its slot.

Requirements:

- Preserve SQL_TIMEOUT_MS = 2000 for query execution.
- Use a separate bounded initialization timeout,
  initially 10000 ms if compatible with existing
  request and transaction deadlines.
- Include SQL preparation in execution timing.
- Never execute student SQL before EXECUTE.
- Preserve the existing timeoutMs override for tests.
- Replace worker.once('message') where necessary
  because READY and RESULT are separate messages.
- Handle unexpected message order safely.
- Guarantee settlement exactly once.
- Clear all timers on every completion path.
- Release concurrency slots after termination.
- Handle worker exceptions, startup failures,
  premature exits and initialization timeouts.
- Avoid unhandled promise rejections.
- Ensure failed shared engine initialization does
  not permanently poison subsequent requests.

Preserve:

- Existing SQL_WORKERS concurrency limit.
- Shared WebAssembly compilation.
- 32 MB SQLite heap restriction.
- Maximum result rows.
- Read-only query validation.
- Single-statement restriction.
- Existing prohibited SQL checks.
- Existing result comparison semantics.
- Fresh isolated database per query.
- Existing correct partial-credit behaviour.

Do not simply increase the execution timeout.

==================================================
4. DISTINGUISH STUDENT AND INFRASTRUCTURE ERRORS
==================================================

Introduce a small explicit internal error classification.

Student errors:
- Invalid SQL syntax.
- Incorrect rows or columns.
- Prohibited statements.
- Exceeding permitted result size.
- Genuine query resource-limit violations.

Keep existing grading rules for these cases.

Infrastructure errors:
- Worker initialization timeout.
- Worker creation failure.
- WebAssembly initialization failure.
- Trusted schema initialization failure.
- Unexpected worker crash or exit.
- Internal communication failure.

Infrastructure errors must NEVER be converted into
is_correct=false and partial_score=0.

Use structured error codes or a typed error.
Do not classify errors by fragile message matching.

Preserve compatibility with existing runQuery callers.

For ambiguous execution timeouts, ensure ordinary
correct queries are protected against infrastructure
delays without allowing unbounded expensive queries.
Document and test the chosen bounded behaviour.

Do not expose internal stack traces or database
details to students.

==================================================
5. PROTECT SUBMISSION AND SCORING
==================================================

Trace the full path:

gradeSql
→ gradeTask
→ gradeAttempt
→ submitAttempt
→ transaction commit

Ensure infrastructure failures propagate safely.

If grading cannot complete:

- Do not finalize an incorrect score.
- Do not mark an attempt abandoned.
- Do not record incorrect assessment answers.
- Do not update mastery, XP, rewards or knowledge.
- Do not consume an evaluation opportunity.
- Preserve submitted answers and existing drafts.
- Roll back partial grading writes.
- Allow the same attempt to be retried safely.

Use the existing transaction and idempotency
mechanisms wherever possible.

Return a recoverable HTTP 503 with a stable error
code, for example SQL_GRADING_UNAVAILABLE.

Suggested student message:

"We couldn't finish checking your answer. Your
answers are saved. Please try again."

Only claim answers are saved if persistence has
actually been verified.

Check API timeout and transaction limits.

Avoid long retry loops inside locked transactions.

==================================================
6. LIVE TESTS AND AUTOMATIC SUBMISSIONS
==================================================

IMPORTANT: liveTestService.js currently contains
a grading catch block that treats ungradable answers
as wrong.

Correct this specifically for infrastructure errors.

Preserve the student's actual response even when
live grading is unavailable.

Avoid displaying an infrastructure failure as an
incorrect live answer.

Verify all submission paths:

- Initial onboarding evaluation.
- Normal topic assessment.
- Visual assessment where applicable.
- Class assessment.
- Teacher-ended assessment.
- Timer-based automatic submission.
- Server-side expired-attempt submission.
- Lost connection and reconnect.
- Duplicate submission after response loss.

For automatic submissions, a student may no longer
have access to a retry button.

Ensure the original answers remain recoverable and
eligible for safe regrading after the deadline.

Do not allow students to modify answers after a
legitimate deadline.

Ensure retries cannot duplicate:

- Assessment completion.
- Stored answers.
- XP.
- Rewards.
- Mastery changes.
- Knowledge events.
- Completion notifications.

Avoid introducing a new database migration unless
existing persistence cannot support safe recovery.

==================================================
7. FRONTEND RECOVERY
==================================================

Inspect existing submission error handlers.

When a recoverable grading error occurs:

- Preserve entered answers and local drafts.
- Reset submitting/loading state.
- Display a clear recoverable message.
- Allow safe retry where appropriate.
- Do not redirect to a false result.
- Do not trigger a new assessment.
- Do not incorrectly lock the student out.
- Preserve existing 409 handling for completed tests.

Keep frontend changes minimal.

==================================================
8. MANDATORY REGRESSION TESTS
==================================================

Add deterministic tests covering:

T01 Normal correct SQL receives full marks.

T02 Correct sql-e1 answer with simulated 2100 ms
    worker initialization receives full marks.

T03 Initialization exceeding its own timeout
    produces an infrastructure failure.

T04 Worker crash during initialization does not
    award zero marks.

T05 Unexpected worker exit is recoverable.

T06 Deliberately expensive SQL still respects the
    execution timeout.

T07 Invalid SQL retains existing grading behaviour.

T08 Valid but incorrect SQL retains existing
    partial-credit behaviour.

T09 All existing valid SQL corpus queries pass.

T10 Existing 90-concurrent-query test passes
    without weakening memory or correctness checks.

T11 Worker capacity recovers after failures.
    No permanently occupied slots or leaked timers.

T12 Infrastructure failure during evaluation
    produces no incorrect persisted score.

T13 Retrying the same evaluation completes once.

T14 Infrastructure failure during a topic test
    does not corrupt mastery or XP.

T15 Live grading failure preserves the response
    without falsely marking it wrong.

T16 Automatic class-test submission remains
    recoverable after infrastructure failure.

T17 Mixed assessments containing ordinary and SQL
    questions do not partially commit on failure.

T18 A duplicate retry cannot issue duplicate rewards.

Use controlled test doubles, worker fixtures or
test-only injection for startup failures.

Do not expose test delay controls through production
API inputs.

Do not delete, skip or weaken existing tests.

==================================================
9. INVESTIGATE GITHUB RUN #23
==================================================

Run ID: 51330078577
Commit: da116ce

The latest status is failure.

Inspect the latest attempt's logs and distinguish
the actual failure from previous attempts.

The earlier reported issue involved a TiDB internal
error during a read-only learnerFor query in
videoService.js.

Do not assume the same cause without checking logs.

If a transient database failure is confirmed:

- Follow existing repository retry conventions.
- Restrict any retry to genuinely transient,
  idempotent operations.
- Preserve the original error if retries fail.
- Never suppress errors to make CI green.
- Keep unrelated corrections in a separate commit.

==================================================
10. VALIDATION AND COMPLETION
==================================================

Run targeted tests first:

node --test tests/unit/sql-runner.test.mjs
node --test tests/unit/sql-attempts.test.mjs
node --test tests/unit/grading.test.mjs
node --test tests/unit/grading-random.test.mjs
node --test tests/unit/percent.test.mjs

Then run new regression tests.

Run the normal repository test workflow, including
database, API, ML, content, live and browser coverage
where configured.

Update expected test counts only for genuine new
tests, following repository conventions.

Check git diff for unrelated changes.

Commit the correction separately with a clear
message. Push to phase1-polish using the existing
authorized GitHub workflow.

Do not merge or deploy.

==================================================
11. SCOPE CONTROL AND TOKEN SAVING
==================================================

Do not work on:
- Phase 1C implementation.
- Rive animations.
- UI redesign.
- Dashboard cache improvements.
- New personalization algorithms.
- General code cleanup.
- Unrelated performance optimization.

Read only relevant files and dependencies.

Do not repeatedly print source files or full logs.
Summarize successful test groups.
Show detailed output only for failures.

Continue independently until the correction and
available verification are complete.

FINAL RESPONSE FORMAT:

1. Root cause.
2. Files changed and purpose.
3. How incorrect scores are prevented.
4. How automatic submissions recover.
5. Regression test results.
6. Full CI result and run number.
7. Any remaining reproducible blockers.
8. Final commit SHA.

Keep the final response under 400 words.
Do not claim unexecuted tests passed.