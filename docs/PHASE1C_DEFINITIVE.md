LEARNIFYX — PHASE 1C
DEFINITIVE ANSWER ORDERING AND RECOVERY CORRECTION

Repository: Shreyasrb655/Major-project
Branch: phase1c-beginner-access
Reviewed HEAD: 1a44468
Previous reviewed baseline: 970d982
Last application change: d91a1b8
GitHub Actions run 49: two successful rounds,
1,495 of 1,495 tests each.

============================================================
0. ASSIGNMENT
============================================================

Complete the correction of findings 1C-10, 1C-11 and 1C-12.

You have permission to spend the necessary tokens and time
to understand, reproduce, implement and verify these findings
properly.

Do not optimize for the smallest possible patch at the
expense of correctness.

This assignment requires a permanent, maintainable solution
to answer ordering, transaction failure and synchronization
within the existing one-active-page architecture.

Earlier corrections have substantially improved the system.
Preserve all working functionality.

Before implementing, understand why the current solution
passes the existing tests while still permitting the reported
execution sequences.

Do not blindly follow implementation suggestions if the
actual repository provides a better solution. The behavioral
requirements and acceptance criteria are mandatory.

Work continuously through:

1. Investigation
2. Independent reproduction
3. Architecture selection
4. Regression tests
5. Implementation
6. Migration verification
7. Integrated testing
8. Concurrency testing
9. Complete self-review
10. Final handoff

Do not stop after writing a plan.

Do not begin Phase 2 during this assignment.

Do not merge into master.
Do not deploy to production.
Do not modify production data.
Do not force push.
Do not discard unrelated local changes.

Use only isolated test databases for experiments.

============================================================
1. REQUIRED READING
============================================================

Read:

- CLAUDE.md
- docs/PHASE1C_ORDER.md
- docs/PHASE1C_HAND_IN.md
- docs/PHASE1C_ONE_PAGE.md
- docs/PHASE1C_REPORT.md, sections 16 through 19
- TESTING.md

Inspect these implementation files:

backend/src/services/liveTestService.js
backend/src/services/assessmentService.js
backend/src/services/beginnerAccess.js
backend/src/services/evaluationGate.js
backend/src/utils/transaction.js
backend/src/realtime/socket.js
backend/src/controllers/assessmentController.js
backend/src/validators/assessmentValidators.js
backend/src/tasks/logic/selfReport.js

frontend/src/components/live/useLiveTest.js
frontend/src/components/live/movedTest.js
frontend/src/components/assessment/AssessmentRunner.jsx
frontend/src/components/assessment/assessmentUtils.js
frontend/src/components/evaluation/EvaluationRunner.jsx
frontend/src/components/evaluation/attemptState.js
frontend/src/services/assessmentService.js

Inspect related migrations, assessment answer tables,
socket connections, SQL grading recovery, frontend draft
storage and deployment scripts.

Read existing tests:

tests/db/hand-in-order.test.mjs
tests/db/under-the-lock.test.mjs
tests/db/two-at-once.test.mjs
tests/db/one-page.test.mjs
tests/db/one-page-model.test.mjs
tests/e2e/hand-in-editing.spec.mjs
tests/e2e/stale-page.spec.mjs
tests/e2e/time-added.spec.mjs
tests/live/one-page.test.mjs
tests/unit/transaction.test.mjs

Identify all callers of:

- reportAnswer
- numbered
- numberedHandIn
- saveLive
- keepAnswers
- keepOn
- withSaved
- savedAnswers
- handIn
- submitAttempt
- submitExpired
- endTest
- handsIn
- resend
- sendAll
- takeOver

Check the actual HEAD before editing.

If HEAD has advanced beyond 1a44468, inspect the additional
commits and preserve existing corrections.

============================================================
2. EXISTING ARCHITECTURE TO PRESERVE
============================================================

The approved product behavior is:

A running monitored assessment is controlled by one active
page at a time.

The last legitimate page to open the attempt becomes active.

Opening or continuing on another page creates its own
page identity.

The previous page becomes paused.

A paused page cannot:

- Change live answers.
- Clear answers.
- Change uncertainty states.
- Replace active-page work.
- Add window-switch warnings.
- Submit the answers displayed on the paused page.
- Override the current page through reconnecting.

The existing saved-only expiry exception remains valid.

The server determines page ownership under the appropriate
attempt lock.

Maintain existing safeguards for:

- Offline drafts.
- Per-question page ownership.
- Student identity.
- Explicit cleared answers.
- Unfinished responses.
- Unsure responses.
- SQL recovery.
- Manual submission.
- Teacher submission.
- Automatic expiry.
- Warning-limit submission.
- Added time.
- Reset warnings.

Preserve current assessment scoring rules.

Preserve the approved 60% evaluation completion rule.

Preserve beginner-access rules.

Preserve existing SQL retry behavior.

Preserve existing personalization and recommendation logic.

Preserve all existing visual designs, animations, Steve
characters and lesson interactions.

============================================================
3. REVIEWER'S EVIDENCE AND REPRODUCTION STANDARD
============================================================

The reviewer used extracted functions from commit 1a44468,
controlled asynchronous scheduling, a SQLite test harness
and fresh Node processes.

The findings are sufficient to require investigation.

They must be independently verified using actual application
services, actual database transactions and production-like
browser behavior.

The reviewer reproduced 1C-10 and 1C-11 through controlled
service execution.

For 1C-12 the reviewer reproduced the missing outgoing
message using extracted frontend hook logic. The complete
browser-to-database sequence remains to be established.

For each finding:

A. Write a deterministic failing regression test.
B. Run it against the unmodified implementation.
C. Record the actual failure.
D. Determine the root cause.
E. Implement the correction.
F. Run the identical regression test.
G. Verify the persisted database result.
H. Verify the final handed-in answer and score.
I. Verify nearby execution sequences.

Do not claim an integrated reproduction if only a unit
simulation was performed.

If the exact reviewer sequence cannot occur through the real
application, demonstrate why using evidence and test the
closest valid execution sequence.

============================================================
4. FINDING 1C-10
SERVER RESTART LOSES ANSWER ORDERING
============================================================

Severity:
Potential loss of confirmed work and incorrect assessment
results.

Likelihood:
Very low, but the consequence is significant.

Relevant implementation:

backend/src/services/liveTestService.js

At 1a44468:

Lines 450–491:
- numbers
- countOf
- numbered
- numberedHandIn

Lines 519–550:
- saveLive

Lines 608–630:
- keepAnswers
- keepOn

Lines 665–688:
- handIn

Relevant frontend:

frontend/src/components/live/useLiveTest.js

Current design:

The attempt's active page and its answers persist in the
database.

The attempt's answer sequence information is stored in an
in-memory Map.

When the Node process restarts, that Map disappears.

The active-page identity and previously saved answers remain
in the database.

An older message that was still outside the restarted server
can subsequently be mistaken for a new answer.

A server restart removes requests executing inside the old
process. It does not necessarily remove requests buffered
or retried by the client or an upstream connection.

The implementation must distinguish these cases.

------------------------------------------------------------
4.1 EXACT REPRODUCTION A — DELAYED ANSWER
------------------------------------------------------------

1. Create a monitored test with:

   Attempt ID = an isolated valid attempt.
   Active page = page A.
   Question 7 = regular answer.
   Question 8 = SQL answer.

2. Prepare a live message:

   Page A
   Message number 3
   Question 7
   Response 1

3. Hold that message outside the backend process.

   For example, hold it in a controlled socket client,
   browser transport or test proxy.

4. Submit a newer hand-in:

   Page A
   Hand-in number 5
   Question 7 response 2
   Question 8 valid SQL response

5. Force the existing SQL grading unavailable path.

6. Verify that the server returns the expected 503 response.

7. Verify that response 2 is persisted in test_live_answers.

8. Verify that the application's response tells the student
   that the answers were saved.

9. Stop the backend process.

10. Start a fresh backend process using the same database.

11. Do not reseed the database.

12. Do not create another assessment attempt.

13. Preserve the same active page identity.

14. Deliver the delayed message number 3 containing
    response 1 before the normal reconnect resynchronization
    corrects it.

15. Inspect the database immediately.

16. End the test through the teacher.

Observed in reviewer harness:

Before restart:
Question 7 = 2

After restart and delayed message:
Question 7 = 1

Teacher submission reads:
Question 7 = 1

Expected:

Question 7 must remain 2.

The old message must be recognized as superseded.

The teacher submission must use response 2.

------------------------------------------------------------
4.2 EXACT REPRODUCTION B — DELAYED HAND-IN
------------------------------------------------------------

1. Create a hand-in numbered 4 containing an incorrect
   response for a regular question.

2. Hold it before it reaches the application service.

3. Submit a newer hand-in numbered 5 containing the correct
   response.

4. Force SQL grading unavailable.

5. Confirm the newer hand-in's answers were persisted.

6. Restart the backend with the same database.

7. Release hand-in number 4.

8. Allow SQL grading to succeed.

9. Inspect the final assessment_answers and score.

Expected:

The earlier hand-in cannot restore the incorrect response.

The latest valid recovered answers must remain authoritative
under the existing late-hand-in product rule.

Repeat with:

- The later answer cleared.
- The later answer marked unsure.
- The later answer containing an SQL modification.
- A later hand-in with multiple changed questions.
- A later hand-in that did not change a particular value.
- An answer that was changed and changed back.

------------------------------------------------------------
4.3 REQUIRED CORRECTION
------------------------------------------------------------

Answer ordering must survive server restarts.

Keep committed ordering information in durable storage.

A purely in-memory Map is insufficient as the sole source of
authority for successfully saved answer ordering.

A small additive database migration is authorized if needed.

Preferred design to evaluate:

On assessment_attempts:

- A persistent hand-in ordering boundary for the current
  active page.

On test_live_answers:

- A persistent last accepted answer revision.
- The page identity associated with that revision.

Reuse existing columns where their semantics are genuinely
compatible.

Alternatively, use one bounded per-attempt JSON ordering
record containing:

- Current page identity.
- Latest successfully retained hand-in number.
- Latest successfully accepted per-question revision.

When choosing the design, consider:

- Existing TiDB and MariaDB support.
- Row-lock behavior.
- Existing assessment_attempts and live-answer tables.
- Query count.
- Transaction duration.
- Existing answer page ownership.
- Existing draft reconciliation.
- Migration complexity.
- Cleanup.
- Resumption and page takeover.
- Simultaneous student traffic.

Document why the selected design is correct.

Do not repurpose test_live_answers.page in a way that
changes written_by or breaks stale-draft detection.

The page that last changed the answer may be different from
the page whose ordering metadata is being maintained.

Preserve both meanings correctly.

============================================================
5. FINDING 1C-11
FAILED NEWER MESSAGE SUPPRESSES A VALID EARLIER ANSWER
============================================================

Severity:
Potential saved-answer loss before automatic submission.

Relevant implementation:

backend/src/services/liveTestService.js

At 1a44468:

Lines 416–422
Lines 462–475
Lines 519–550

Relevant test file:

tests/db/hand-in-order.test.mjs

Existing queue helper around line 216.

------------------------------------------------------------
5.1 EXACT REPRODUCTION
------------------------------------------------------------

1. Start an active monitored attempt.

2. Save question 7:

   Message number 1
   Response 1

3. The student changes the response to 2.

4. Send:

   Message number 2
   Response 2

5. Hold message 2 before its transaction obtains the
   database connection.

6. Simulate reconnecting the same active page.

7. Send:

   Message number 3
   Response 2

8. Hold message 3 before it begins its transaction.

9. At this moment the server knows that messages 2 and 3
   have arrived.

10. Release message 2 first.

11. Wait for message 2 to finish.

12. Permanently fail message 3 using a non-retryable
    database error or a transaction rollback.

13. Inspect test_live_answers.

14. Invoke teacher end-test or server expiry before another
    successful resynchronization.

Observed by reviewer:

Message 1 = saved response 1

Message 2 = superseded

Message 3 = failed

Persisted answer = 1

Expected:

Message 2 must be permitted to save response 2 when no
newer answer has successfully committed.

Message 3 failing must leave response 2 intact.

------------------------------------------------------------
5.2 WHY EXISTING TESTS MISS THIS
------------------------------------------------------------

The existing implementation remembers arrived message
numbers and uses their maximum when deciding whether a
message is obsolete.

The existing tests already check sequences where the newer
message fails before the earlier transaction proceeds.

Those tests are correct and must remain.

The missing sequence is:

1. Older valid attempt reaches its save decision.
2. Newer attempt is known but has not committed.
3. Older attempt is discarded.
4. Newer attempt subsequently fails.

Removing the failed number afterward cannot restore the
discarded valid write.

------------------------------------------------------------
5.3 REQUIRED CORRECTION
------------------------------------------------------------

Use successfully committed ordering information when
deciding whether an incoming answer is superseded.

A newer message that merely arrived is not sufficient
grounds to discard an otherwise valid older answer.

Preserve the following behavior:

Scenario A:

Message 1 committed.
Message 2 pending.
Message 3 pending.

Message 2 obtains the lock first.

Allow message 2 to commit.

If message 3 subsequently succeeds, it becomes authoritative.

If message 3 subsequently fails, message 2 remains.

Scenario B:

Message 3 commits before message 2.

Message 2 subsequently obtains the lock.

Reject message 2 as superseded.

Scenario C:

Message 3 is in a transaction that rolls back.

Message 2 subsequently obtains the lock.

Message 2 must compare against the most recent successfully
committed state.

Scenario D:

Message 3 encounters a deadlock.

Message 2 commits while message 3 is waiting to retry.

If message 3 succeeds on retry and is still valid, it wins.

If message 3 permanently fails, message 2 remains.

Scenario E:

Message 3 contains invalid data.

Message 3 must not reserve ordering authority or discard
another valid save.

Scenario F:

Message 3 belongs to a paused page.

Message 3 must not modify ordering state for the active page.

Do not solve this by waiting indefinitely for every newer
message to finish.

Do not introduce global serialization across students.

Do not introduce a global backend queue.

Use the existing per-attempt database locking wherever
appropriate.

============================================================
6. FINDING 1C-12
OFFLINE WITHDRAWAL OF UNSURE CAN BE LOST
============================================================

Severity:
Potential incorrect uncertainty count, incorrect provisional
eligibility and inconsistency between the page and server.

Relevant frontend:

frontend/src/components/live/useLiveTest.js

Lines 49–51
Lines 98–121
Lines 275–288

frontend/src/components/evaluation/EvaluationRunner.jsx

Lines 186–194
Lines 225–247

------------------------------------------------------------
6.1 EXACT REPRODUCTION
------------------------------------------------------------

Start with an evaluation containing a question that has
never had an answer or uncertainty state saved.

The server initially has no row for this question.

1. Answer enough other questions, including SQL, to exercise
   the hand-in and SQL recovery path.

2. Choose the previously untouched question.

3. Disconnect only the live socket connection.

4. Keep HTTP submission available.

5. Select "I don't know this yet".

6. Immediately submit before the 700 ms answer debounce
   sends the uncertainty through the socket.

7. Force the SQL recovery path to persist the hand-in.

8. Return the saved-answer 503 response quickly enough for
   the following action to occur before the pending debounce
   sends.

9. Withdraw "I don't know this yet" after the existing
   400 ms toggle protection has expired and before the
   700 ms answer debounce fires.

10. Restore the socket.

11. Wait for reconnect synchronization.

12. Inspect:

    - Displayed question state.
    - Sent answer messages.
    - saved.current.
    - sent.current.
    - Draft state.
    - test_live_answers.
    - self_report.
    - Teacher monitoring.

Observed in the isolated frontend logic:

No outgoing clear message is generated.

The original queued message is cancelled.

The reconnect synchronization believes the question was
never answered.

The server may retain "unsure" while the student sees a
blank question.

Expected:

An explicit clear must reach the server.

The server must no longer report the question as unsure.

A subsequent teacher hand-in or automatic submission must
use the cleared state.

------------------------------------------------------------
6.2 ROOT CAUSE TO INVESTIGATE
------------------------------------------------------------

The sendAll() logic skips an empty question when its
question ID is absent from sent.current.

The normal debounce logic also considers an absent sent
value equivalent to 'null'.

handsIn() records that a hand-in may have changed a question,
but sent.current may still have no entry for that question.

Consequently:

- Initial state = absent.
- Submitted state = unsure.
- Current state = explicitly cleared.

The frontend can incorrectly treat the current state as
never touched.

A student's deliberate clear is different from a question
that has never been interacted with.

------------------------------------------------------------
6.3 REQUIRED CORRECTION
------------------------------------------------------------

Represent the following states accurately:

1. Never touched.
2. Changed locally and pending synchronization.
3. Sent through the socket.
4. Included in an HTTP hand-in.
5. Possibly persisted during recovery.
6. Successfully confirmed.
7. Explicitly cleared.
8. Superseded.
9. Pending after an interrupted request.

When preparing a hand-in:

- Capture the actual logical state included in the
  submission.
- Remember which questions could have been modified on
  the server.
- Preserve submitted uncertainty states.
- Preserve submitted ordinary answers.
- Preserve questions whose previous values were cleared.
- Preserve the existing replacement-mark safeguards.

When an HTTP request returns:

A. Successful hand-in:
   Complete the attempt exactly once.

B. SQL unavailable and recovery succeeded:
   Treat the retained hand-in as potentially authoritative.
   Reconcile the current page against it.

C. Connection lost before receiving the HTTP response:
   Assume the request may have reached the server.
   Reconcile safely.

D. Recovery failed:
   Do not claim that answers were saved.
   Keep local edits available.

E. TEST_MOVED:
   Stop submitting answers from this page.

When the socket reconnects:

- Send every genuinely changed question.
- Send explicit clears when the server might hold a value.
- Send the withdrawal of an unsure response.
- Retain replay protection.
- Do not convert untouched questions into fabricated answers.
- Do not mark every question as modified.
- Do not erase newer work saved on another page.

Do not fix this by sending empty answers indiscriminately
for the entire assessment.

That can reintroduce previous stale-page problems.

Consider a dedicated set of questions that may have been
written by a hand-in, or an equivalent robust representation.

A question with no previous socket submission may still
have been saved through HTTP.

The reconnect logic must account for that.

------------------------------------------------------------
6.4 ADDITIONAL VARIANTS
------------------------------------------------------------

Test the same sequence with:

- An ordinary answer changed back to blank.
- Unsure changed back to blank.
- Unsure changed to a real answer.
- A real answer changed to unsure.
- A submitted interactive answer reset to its initial state.
- A submitted SQL query cleared.
- A changed answer returned to its earlier value.
- Repeated SQL recovery failures.
- A lost HTTP acknowledgement.
- Reconnection before the debounce expires.
- Reconnection after the debounce expires.
- Navigating to the next question before debounce.
- Closing and reopening the evaluation.
- Another device taking ownership during recovery.

Use controlled browser clocks, request gates and actual
socket interception.

Do not rely on fragile fixed-time sleeps.

============================================================
7. SHARED ARCHITECTURE REQUIREMENTS
============================================================

The central invariant is:

For each question in an attempt, the latest valid,
successfully committed state within the active page's
ordering history must be authoritative.

A valid newer hand-in establishes a durable recovery
boundary for its submitted state.

A real answer committed after that hand-in was initiated
must be preserved when required by the existing Phase 1C
ordering rules.

The following ordering design is recommended.

------------------------------------------------------------
7.1 DURABLE ORDERING MODEL
------------------------------------------------------------

Use conceptual state similar to:

Attempt ordering state:

- attempt_id
- active_page
- committed_hand_in_revision
- per-question committed revisions

Each question needs enough information to distinguish:

- A committed ordinary answer.
- A committed unsure response.
- A committed explicit clear.
- An untouched question.
- An identical answer accepted at a newer revision.

Organize storage according to the existing schema.

An explicit clear must preserve enough ordering metadata
to prevent a delayed answer from resurrecting it.

Do not delete ordering information simply because an
answer becomes null.

The following are distinct:

- A question has no answer.
- A question was explicitly cleared at revision 12.

A delayed answer numbered 11 cannot replace the second case.

------------------------------------------------------------
7.2 LIVE ANSWER ALGORITHM
------------------------------------------------------------

Conceptual pseudocode:

begin transaction

lock attempt row

verify owner
verify in-progress status
verify active page
verify served question
verify allowed operation

load committed ordering metadata

if incoming revision is older than or equal to an
applicable committed boundary:
    return appropriate duplicate or superseded result

validate replacement rules

if this is a confirmed replay that conflicts with newer
stored work:
    preserve newer work

if this is an explicit edit:
    save normalized answer or explicit clear

if identical content was intentionally accepted at a
newer revision:
    advance the committed revision even though the
    answer content is unchanged

update durable ordering metadata

commit transaction

only afterward return a successful acknowledgement

Do not allow an uncommitted transaction to establish an
ordering boundary visible as a successful save.

Preserve the correct handling of "replay: true".

A replay of confirmed unchanged content is different from
a student's deliberate new edit.

------------------------------------------------------------
7.3 HAND-IN ALGORITHM
------------------------------------------------------------

A hand-in uses the same sequence as the page's answers.

Capture:

- Attempt ID.
- Active page identity.
- Hand-in sequence number.
- Submission snapshot.
- Timer or manual submission context.
- Settled question IDs where applicable.

When SQL checking occurs before the transaction, accept
that saved answers can change while it runs.

Under the attempt row lock:

1. Confirm the attempt is still running.
2. Confirm ownership or the approved saved-only exception.
3. Read committed ordering state.
4. Re-evaluate the effective hand-in answers.
5. Preserve confirmed answers newer than the submission.
6. Apply existing explicit-clear and uncertainty semantics.
7. Recheck changed SQL responses using existing safeguards.
8. Prevent duplicate final grading.
9. Apply existing evaluation rules.
10. Commit once.

For a delayed older hand-in:

- Never restore obsolete answers.
- Respect the approved late-hand-in semantics.
- Use current authoritative saved answers where required.

For an SQL grading failure:

1. Begin the existing recovery transaction.
2. Revalidate active page and attempt.
3. Re-read the committed ordering state under the lock.
4. Merge the hand-in snapshot with newer confirmed work.
5. Save only legitimate recovery values.
6. Persist the committed recovery boundary atomically.
7. Commit.
8. Only then tell the student that the answers were saved.

Do not allow a failed or rolled-back recovery to invalidate
subsequent valid live saves.

------------------------------------------------------------
7.4 ORDERING EXAMPLES
------------------------------------------------------------

All of these cases must pass.

Example 1:

Answer 1 = A
Answer 2 = B
Answer 3 = C

Arrival order:
3, 1, 2

Expected final value:
C

Example 2:

Answer 1 = A, committed
Answer 2 = B, pending
Answer 3 = C, pending

2 commits.
3 fails permanently.

Expected final value:
B

Example 3:

Answer 1 = A
Answer 2 = B
Answer 3 = A

3 commits before 2.

Expected final value:
A

The equality of answer 1 and answer 3 must not permit the
delayed revision 2 to overwrite revision 3.

Example 4:

Answer 7 = B, delayed
Hand-in 8 = C, SQL recovery committed

Server restarts.
Answer 7 arrives.

Expected final value:
C

Example 5:

Hand-in 10 = A, SQL grading pending
Answer 11 = B, successfully committed
Hand-in 10 reaches SQL recovery

Expected final value:
B

Example 6:

Hand-in 10 = A, SQL grading pending
Answer 11 = B, rolled back
Hand-in 10 reaches SQL recovery

Expected final value:
A

Example 7:

Hand-in 10 = A
Hand-in 12 = C, recovery committed
Hand-in 10 arrives late

Expected final value:
C

Example 8:

Question 7 was explicitly cleared at revision 20.

Delayed answer 19 arrives after restart.

Expected final state:
Explicitly cleared.

Example 9:

Page A had revision 500.
Page B legitimately takes over.
Page B sends its first valid answer numbered 1.

Expected:

Page B can save normally.

Page A cannot overwrite it, even with revision 501.

Example 10:

An answer is delivered twice with the same revision and
the same normalized content.

Expected:

One effective save, no duplicate consequences.

Example 11:

The same revision is delivered with conflicting content.

Expected:

The original committed content remains authoritative.
Do not return a misleading successful confirmation for
the conflicting value.

Example 12:

A question was initially empty.
It was included as unsure in a recovered hand-in.
The student withdraws unsure while disconnected.

Expected:

An explicit clear is synchronized when the connection
returns, and the uncertainty count decreases correctly.

============================================================
8. DATABASE AND MIGRATION RULES
============================================================

An additive migration is permitted when justified.

Inspect the latest migration sequence.

Choose the next unused migration identifier.

Never modify an already deployed migration.

Requirements:

- Compatible with TiDB.
- Compatible with MariaDB.
- Compatible with the project's supported MySQL behavior.
- Existing attempts remain readable.
- Existing live answers remain readable.
- Existing completed assessments remain unchanged.
- Existing learners retain progress.
- Existing rewards and knowledge records remain unchanged.
- Existing NULL values have an explicit interpretation.
- New installations work.
- Upgrades from the live baseline work.
- Migration reruns follow the repository convention.
- Migration execution order is documented.
- Update deployment scripts where needed.
- Preserve the existing tidb_30 deployment step.

Do not fabricate ordering history for historical answers
when the actual revision is unknown.

Document how attempts active during migration are handled.

Consider a backward-compatible deployment sequence:

1. Apply additive schema migration.
2. Deploy compatible backend changes.
3. Deploy frontend changes.
4. Verify existing attempts.
5. Verify newly opened attempts.

Provide rollback instructions.

If rolling back old application code would lose ordering
guarantees for running attempts, explain this explicitly.

Do not attempt destructive rollback in production.

============================================================
9. TRANSACTION AND RETRY CORRECTNESS
============================================================

Review backend/src/utils/transaction.js carefully.

Preserve READ COMMITTED as the final configuration statement
immediately before the transaction starts.

Preserve foreign key restoration.

Preserve existing deadlock handling.

Preserve the existing retry limits.

Preserve the 1C transaction corrections from previous runs.

Verify behavior for:

- MySQL deadlock 1213.
- TiDB write conflicts.
- Retryable schema changes.
- Lock retry limits.
- Failed connection acquisition.
- Lost database connection.
- Explicit rollback.
- Unexpected service exceptions.
- Failure during recovery.
- Failure during final commit.
- Retry after failed acknowledgement.

If committed ordering metadata is now transactional in the
database, avoid duplicating authority in memory.

Remove or simplify obsolete in-memory state only after
proving that its responsibilities are fully replaced.

If any in-memory ordering state remains:

- Treat it as an optimization or temporary coordination.
- Never trust it over committed database state.
- Clear it when the attempt ends.
- Ensure rollback cannot leave incorrect state.
- Bound its memory consumption.

Avoid holding database locks during expensive SQL grading
unless required by the previously approved final fallback.

Never hold locks during external AI calls or notifications.

Avoid acquiring a separate database connection while
already holding the relevant transaction lock.

============================================================
10. PAGE REOPENING AND DRAFT RECOVERY
============================================================

Inspect takeOver() and resumedPayload().

A new legitimate opening creates a fresh ordering scope.

When Page B takes ownership:

- Preserve committed answers from Page A.
- Preserve existing written_by information.
- Preserve draft reconciliation information.
- Initialize the correct ordering scope for Page B.
- Reject delayed saves and hand-ins from Page A.
- Ensure Page B's first revision can save normally.

A reconnect of the same page is different from opening
a new page.

Reconnecting Page A must preserve Page A's committed
ordering state.

Test:

1. Browser refresh.
2. New browser tab.
3. Continue here.
4. A second device.
5. Reconnect of the same page.
6. Server restart with the same page.
7. Repeated page takeovers.
8. Simultaneous opening of two pages.
9. A database rollback during takeover.
10. A recovery transaction racing with takeover.

Never allow page ownership changes to invalidate a
student's correctly saved answer merely because its
original page is no longer active.

============================================================
11. ACKNOWLEDGEMENT AND CLIENT STATE
============================================================

Review the contract between:

- reportAnswer
- socket handler
- useLiveTest
- saved.current
- sent.current
- latest.current
- marks.current
- local draft persistence

Every acknowledgement must have an unambiguous meaning.

Distinguish where required:

- Accepted and committed.
- Already committed with identical content.
- Superseded by a newer revision.
- Rejected due to page takeover.
- Attempt already submitted.
- Temporary failure.
- Invalid response.

An ignored message must not falsely establish that the
displayed answer has been saved.

An older acknowledgement must not overwrite the current
knowledge of a newer answer.

A delayed SQL grading completion must not mark an obsolete
answer as the current one.

Do not lose pending changes when switching questions.

Do not lose a pending debounce when handing in immediately.

Preserve the frontend editing lock while a submission is
pending.

After an unsuccessful submission:

- Restore editing.
- Preserve local answers.
- Preserve uncertainty states.
- Preserve legitimate draft information.
- Resume appropriate live synchronization.
- Avoid duplicate HTTP submissions.
- Avoid an infinite spinner.
- Avoid reconnect loops.
- Stop synchronization if the page was moved.

============================================================
12. INPUT VALIDATION AND COMPATIBILITY
============================================================

Ensure sequence values are validated consistently in both
HTTP and socket paths.

Inspect the current HTTP validator range.

Reject unsupported:

- Negative numbers.
- Zero where prohibited.
- Fractions.
- Non-finite values.
- Unsafe integers.
- Values outside the supported range.
- Unexpected objects or arrays.

An invalid message must never change committed ordering.

Use the authenticated attempt and page identity.

Do not allow an answer to affect another student's attempt.

Do not allow a paused page to gain authority through a
higher sequence number.

Maintain the approved compatibility behavior for clients
that were open before the deployment.

Explicitly test:

- Fully unnumbered legacy clients.
- Existing pages that number answers but not hand-ins.
- Current clients that number both.
- New clients after the migration.
- Legacy drafts without ordering metadata.
- Legacy answers without a saved revision.

An omitted sequence must not silently bypass protections
for an established numbered stream.

Where full ordering guarantees are technically impossible
for an old client, define a safe, documented compatibility
policy that avoids silently destroying newer work.

============================================================
13. PHASE 1C COMPLETE REGRESSION MATRIX
============================================================

Add focused deterministic tests.

Parameterize where possible.

Avoid creating hundreds of nearly identical tests that
do not add behavioral coverage.

GROUP A — RESTART DURABILITY

A01 Restart after live-answer commit.
A02 Restart after SQL recovery commit.
A03 Older answer arrives after restart.
A04 Older hand-in arrives after restart.
A05 Newer answer arrives after restart.
A06 Explicit clear survives restart.
A07 Unsure survives restart.
A08 Complete answer followed by restart and delayed clear.
A09 Same page reconnects after restart.
A10 New page takes over after restart.
A11 Restart before recovery commit.
A12 Restart immediately after recovery commit but before
    the HTTP response reaches the client.
A13 Restart after identical-value newer revision.
A14 Restart with several active student attempts.

Use an actual fresh backend process for the primary restart
tests.

Do not simulate all restart tests solely by clearing a Map.

GROUP B — FAILED AND PENDING TRANSACTIONS

B01 Older save commits before newer failure.
B02 Newer save commits before older save.
B03 Newer save permanently fails first.
B04 Newer save permanently fails last.
B05 Older save succeeds while newer save retries.
B06 Both transactions initially encounter deadlocks.
B07 Database connection acquisition failure.
B08 Commit failure.
B09 Explicit rollback.
B10 Three messages arrive in reverse order.
B11 Three messages with the middle one failing.
B12 Several pending changes to the same question.
B13 Independent simultaneous changes to different questions.
B14 Identical response sent on two socket connections.
B15 Invalid newer input cannot suppress valid older input.

GROUP C — HAND-IN RECOVERY

C01 1C-08 delayed message before initial database lookup.
C02 Delayed message before database connection acquisition.
C03 Delayed message outside the server.
C04 1C-09 newer confirmed answer during SQL grading.
C05 Newer answer during successful SQL grading.
C06 SQL unavailable and successful recovery.
C07 SQL unavailable and failed recovery.
C08 Two consecutive recoveries.
C09 Three consecutive recoveries with different answers.
C10 Lost recovery response.
C11 Duplicate hand-in.
C12 Older hand-in arriving after a newer one.
C13 Recovery after a newer explicit clear.
C14 Teacher ends the test during recovery.
C15 Page takeover during recovery.

GROUP D — UNSURE AND OFFLINE RECOVERY

D01 Untouched to unsure to cleared.
D02 Untouched to answered to cleared.
D03 Answered to unsure to answered.
D04 Unsure to real answer to unsure.
D05 Recovered unsure withdrawn before debounce.
D06 Recovered unsure withdrawn after debounce.
D07 Recovered answer changed while the socket is offline.
D08 Reconnect with a missing sent.current entry.
D09 Reconnect with a missing original server row.
D10 Reconnect after a lost HTTP response.
D11 Draft restoration after refresh.
D12 Teacher hand-in after a withdrawn unsure.
D13 Timer hand-in after a withdrawn unsure.
D14 Previously cleared question stays cleared.
D15 Completely untouched questions remain untouched.

GROUP E — PAGE OWNERSHIP

E01 Page A to Page B.
E02 Page A to Page B to Page A reopened.
E03 Same page reconnect.
E04 Paused page delayed answer.
E05 Paused page delayed hand-in.
E06 Active page with a lower initial revision.
E07 Old page with a much higher revision.
E08 Simultaneous legitimate takeovers.
E09 Recovery overlapping takeover.
E10 Restart overlapping takeover.

GROUP F — FINAL ASSESSMENT RESULTS

For representative scenarios above verify:

F01 Student manual submission.
F02 Student retry after unavailable SQL.
F03 Active-page timer.
F04 Paused-page saved-only expiry.
F05 Server automatic expiry.
F06 Teacher end-test.
F07 Last-warning automatic submission.
F08 Historical results after logout and login.

Assert actual:

- Persisted live answer.
- Persisted final submitted response.
- Correct count.
- Incorrect count where applicable.
- Score percentage.
- Uncertainty count.
- Addressed count.
- Evaluation acceptance.
- Beginner eligibility.
- Attempt status.
- Ending reason.
- Rewards.
- Knowledge evidence.
- Absence of duplicate rows.

Do not treat an HTTP 200 response as proof of correctness.

============================================================
14. EXISTING FINDINGS THAT MUST REMAIN CLOSED
============================================================

1C-01 and 1C-02:
Stale-page, draft and earlier evaluation corrections.

1C-03 through 1C-05:
Preserve the exact established regression cases, including
timer, clearing and offline answer ownership.

1C-06:
An older socket request cannot replace a newer confirmed
answer after reconnecting.

1C-07:
An obsolete page cannot increment warnings or automatically
submit after another page takes ownership.

1C-08:
An earlier answer cannot overwrite the newer hand-in
retained during SQL recovery.

1C-09:
Recovery cannot overwrite newer confirmed student work.

Additional section 19 corrections:

- Successful hand-in includes newer confirmed work.
- Returning to a previous value after recovery is synchronized.
- Older hand-ins cannot replace newer retained work.
- Deadlock retry cannot create a false saved-answer state.

Preserve all existing regression tests for these cases.

============================================================
15. BEGINNER ACCESS AND EVALUATION VERIFICATION
============================================================

Ensure the ordering correction cannot accidentally change
evaluation eligibility.

Verify the following independently:

1. 11 questions, 7 genuine answers:

   Evaluation accepted.

2. 11 questions, 6 genuine answers, no unsure:

   Evaluation not accepted.
   Does not qualify through the unsure route.

3. 11 questions, 6 genuine answers, 1 unsure:

   Evaluation not accepted.
   Qualifies toward beginner access when all existing
   eligibility conditions are satisfied.

4. Same as above, but the unsure response is withdrawn and
   successfully cleared before submission:

   Evaluation not accepted.
   Does not qualify through that withdrawn response.

5. Two legitimate qualifying abandoned evaluations:

   Beginner access opens provisionally.

6. Only one qualifying evaluation:

   Beginner access remains pending.

7. Historical NULL addressed_count:

   Does not qualify.

8. Teacher-ended insufficient evaluation:

   Does not qualify.

9. Evaluation with zero remaining questions:

   Cannot be accepted.

10. Later deletion of a topic:

    Does not invalidate the original saved addressed_count
    of an earlier qualifying attempt.

11. Subsequently accepted evaluation:

    Accepted evaluation takes precedence.

12. Fully guided beginner route:

    worked_example without guided variant.

13. Explicit uncertainty:

    No fabricated correct answers.
    No fabricated mastery.
    No unintended knowledge evidence or rewards.

============================================================
16. RANDOMIZED MODEL AND CONCURRENCY VERIFICATION
============================================================

Extend the existing one-page model or add a focused
companion model.

The model must represent:

- Three different browser pages.
- At least two socket connections for one page.
- Two different devices.
- Active and paused pages.
- Answer edits.
- Clears.
- Unsure toggles.
- Failed submissions.
- Successful submissions.
- Delayed messages.
- Pending transactions.
- Permanent transaction failures.
- Retryable transaction failures.
- SQL recovery.
- Server restart with persistent database state.
- Missing acknowledgements.
- Page takeover.
- Teacher hand-in.
- Timer expiry.

Define the expected state independently of the production
implementation.

Do not simply call the production ordering function to
generate the expected result.

The reference model should remember accepted committed
operations and the approved active-page rules.

Compare the actual database and model after meaningful
operations.

Include deterministic seeds in failure output.

Every failure must report:

- Seed.
- Sequence of operations.
- Page identity.
- Question identity.
- Revision numbers.
- Expected state.
- Actual state.

Run multiple independent seeds and a reasonable extended
stress run within the available environment.

A high number of random sequences is useful only if
the assertions are meaningful.

Keep the most important exact execution sequences as
deterministic regression tests.

============================================================
17. PERFORMANCE AND RELIABILITY
============================================================

The fix must not make ordinary student interactions
unnecessarily slow.

Verify:

- Multiple students answering independently.
- Repeated saves on one question.
- Several questions changing quickly.
- Class submission occurring simultaneously.
- Existing database connection limits.
- Existing SQL grading deadlines.
- Existing teacher monitoring responsiveness.
- No unbounded per-attempt collections.
- No indefinite waits.
- No holding attempt locks while waiting for another
  student or external service.
- No accidental full-table scans introduced by ordering.

Use the existing concurrency test infrastructure.

Measure meaningful before-and-after behavior.

Avoid introducing arbitrary hard elapsed-time assertions
into CI.

============================================================
18. FULL VERIFICATION REQUIREMENTS
============================================================

Run the actual repository commands.

At minimum:

1. New deterministic regression tests.
2. Existing hand-in-order tests.
3. Under-the-lock tests.
4. Two-at-once tests.
5. One-page tests.
6. Randomized one-page model.
7. Evaluation eligibility tests.
8. Self-report tests.
9. Attempt-state tests.
10. Transaction tests.
11. Database integration tests.
12. API tests.
13. Live socket tests.
14. Content tests.
15. ML tests.
16. Browser tests.
17. Chromium desktop.
18. Mobile browser or supported WebKit configuration.
19. Frontend production build.
20. Existing repository quality gates.
21. Migration checks.
22. git diff --check.
23. Full TiDB GitHub Actions workflow when authorized.

Previous successful baseline:

Unit: 289
Database: 213
API: 129
Live: 27
Content: 539
ML: 28
Browser: 263
Gates: 7

Total: 1,495

Do not delete existing meaningful tests.

Do not loosen assertions merely to obtain green CI.

Do not exclude a genuine failure from the final results.

Do not increase timeouts without establishing the cause.

If a test requires updating because the old test explicitly
asserts incorrect behavior, explain the exact difference
and replace it with stronger behavioral coverage.

Run two successful GitHub CI rounds against the same final
application commit when authorized.

Record results honestly:

- Passed.
- Failed.
- Not run.
- Environment blocked.

A passing local harness is not equivalent to passing TiDB.

A successful GitHub workflow is not equivalent to proving
every possible execution schedule.

Do not claim complete absence of bugs.

============================================================
19. INDEPENDENT SELF-REVIEW
============================================================

After completing implementation, review your complete diff
against 1a44468.

Do a second review from the perspective of a student trying
to complete an assessment under unreliable connectivity.

Ask:

1. Can a previously confirmed answer ever be replaced by
   an earlier one?

2. Can a failed operation prevent another legitimate
   operation from committing?

3. Can restarting the server change which answer wins?

4. Can a teacher end-test read an outdated answer that the
   student was told had been replaced?

5. Can an earlier hand-in remove an explicitly cleared
   answer or restore an old answer?

6. Can an unsure withdrawal disappear?

7. Can a fresh page inherit an ordering restriction from
   an old page?

8. Can a paused page change anything affecting grades,
   warnings or time?

9. Can a duplicate or delayed request produce duplicate
   rewards or knowledge evidence?

10. Can a broken retry leave a student permanently unable
    to submit?

11. Can a failed recovery report that answers were saved
    when the transaction did not commit?

12. Can an existing client or historical attempt be
    locked out by the migration?

13. Does the actual frontend generate the ordering data
    assumed by the backend?

14. Does a normal fresh student still complete registration,
    evaluation, beginner access and the first lesson?

For every answer that is uncertain, inspect the code and
write a focused test where practical.

Resolve newly introduced reproducible release blockers
before returning.

Do not expand into speculative architecture changes or
unrelated redesigns.

============================================================
20. DOCUMENTATION
============================================================

Add section 20 to docs/PHASE1C_REPORT.md.

Document:

- The three reviewer findings.
- Whether each independently reproduced on 1a44468.
- Exact failing steps and results.
- Root cause.
- Selected ordering architecture.
- Database migration details.
- Why failed transactions cannot suppress valid writes.
- Why restart cannot restore obsolete work.
- How offline uncertainty withdrawal is synchronized.
- How existing legacy clients are handled.
- How page takeover resets ordering safely.
- How previously committed answers are preserved.
- Changed files.
- New tests.
- Existing regression results.
- CI run numbers and commit hashes.
- Performance observations.
- Remaining known limitations.
- Deployment sequence.
- Rollback procedure.

If a separate architecture document is useful, create:

docs/PHASE1C_FINAL_RECOVERY.md

Keep the report factual.

Do not include secrets, credentials, database URLs,
production student records or personal data.

============================================================
21. FINAL HANDOFF
============================================================

Commit changes in logically separated units when useful:

Commit 1:
Reproduction and regression tests.

Commit 2:
Durable ordering and transactional backend correction.

Commit 3:
Frontend synchronization and uncertainty correction.

Commit 4:
Integration tests, migration verification and report.

You may combine commits if that produces a clearer,
fully testable history.

Keep all work on phase1c-beginner-access.

Push only if already authorized.

Do not force push.
Do not merge.
Do not deploy.

Return a concise final summary containing:

1. Final application commit.
2. Final documentation commit if different.
3. 1C-10 reproduction result and correction.
4. 1C-11 reproduction result and correction.
5. 1C-12 reproduction result and correction.
6. Database migration requirements.
7. New test count.
8. Total test results by suite.
9. GitHub Actions run numbers.
10. Remaining genuine release blockers.
11. Accepted limitations.
12. Deployment and rollback instructions.
13. Review prompt for GPT.

============================================================
22. FINAL SCOPE AND COMPLETION RULE
============================================================

This is the final planned stabilization work for Phase 1C.

The goal is reliable student assessment completion.

Avoid additional features or unrelated architecture work.

Do not introduce:

- New personalization formulas.
- New recommendation algorithms.
- New teaching approaches.
- New dashboard designs.
- New Rive animations.
- New gamification features.
- Unrelated authentication changes.
- Broad dependency upgrades.

Do not conceal identified defects to obtain approval.

Do not keep expanding the scope in pursuit of theoretical
perfection.

Fix the three requested findings, verify all existing
requirements, resolve any genuine regressions introduced
by this work and return the branch for final release review.

Proceed now.