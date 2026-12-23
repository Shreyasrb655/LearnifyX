# Phase 1C: "I don't know this yet" and beginner access

For Claude Code. 24 Dec 2026. Phase 1 is live: `master` and all three Render services run `1f87f0d`.

- **Part A** is what Claude found when it checked Part B against the code at `1f87f0d`. It also holds two display faults and the deploy script.
- **Part B** is GPT's brief with its test matrix. Only its headings were reformatted.
- `docs/PHASE1C_PROPOSAL.md` is background. Where they differ: A first, then B, then the proposal.

Both agree on Shreyas's five rules: "I don't know" on everything counts, time running out below the threshold does not, two attempts, beginners may join class tests, teachers see a label.

---

# Part A: read before writing any code

## A1. Where "I don't know" would be lost today

Each of these drops it without an error. Write the failing test first.

| Place | Why it is lost |
|---|---|
| `useLiveTest.js`, `sent` and `held` | The key is `JSON.stringify(value)`. An unsure question with no answer has the key `'null'`, the same as untouched, so it is never sent. `sendAll` also skips it. |
| `reportAnswer()` | `again` compares only `response`. After a cleared answer the row already holds `null`, so the unsure is treated as saved already. |
| `savedAnswers()` | Keeps only `isAnswered(response)`. "End test" would hand in none of them. |
| `keepAnswers()` (after a 503) | The same filter. It also has to clear an old unsure when the student has gone back to an answer or to an unfinished one. |
| `resumedPayload()` and `startingAnswers()` | Only real answers come back on another device. |
| `EvaluationRunner` `submit()` | Sends only `counted` questions. |
| `gradeAttempt()` | Has to store it although `response` is null. |
| `getAttemptResult()` | Used after a lost reply and after "End test". It must return the same rejection details as the first reply. |
| `evaluationReview()` and `EvaluationReview.jsx` | `Boolean(null)` is false, so it can look like a wrong answer. Show "You said you didn't know this yet" in a neutral colour. |

- B4's finalized shape is for `assessment_answers`. In `test_live_answers`, `is_correct` is `NOT NULL`: store `0`, `partial_score` 0 and `response` JSON `null`. `partial_score` must not be `-1`, or the checker
  picks it up. Every reader of that table has to look at `self_report` first.
- Pages and drafts from before the deploy know nothing of `self_report`. They must still resume and hand in.
- Shared rules go in `tasks/logic/`, copied with `sync_task_logic.mjs`.

## A2. Old and new selections

Order on one page is already safe (`inOrder`). Two cases need care:

1. Answered, connection lost, "I don't know" pressed, connected again, teacher ends the test: it counts as **unsure**.
2. Device A shows "I don't know", device B then answers it for real, A connects again and sends everything: **B's answer stays**.

So an unsure must say which answer it replaces, and it may replace a real answer only if the server still holds that one. If a rare order cannot be decided, the real
answer wins. When the page is handed in, what that page shows counts, as today.

## A3. Count once, at the hand-in

B6 counts the answer rows each time. `fk_ans_topic` is `ON DELETE CASCADE`, so removing a topic can later remove rows of a finished attempt while its `total_questions`
stays the same. A beginner could then be locked out again. This is read from the schema, not run, so test it on both databases.

- Add a third nullable column in the same migration: `assessment_attempts.addressed_count SMALLINT NULL`.
- Write it in the hand-in's transaction, only for a rejected evaluation with at least one unsure: real attempts plus unsure.
- An attempt qualifies when B6's conditions hold and `addressed_count >= neededAnswers(total_questions)`. Compare in JS with the shared function; do not write 60% in SQL.
- Old attempts have `NULL`, so they never qualify. That covers A16.
- The gate then reads one table: at most **one** more query for each request of a beginner, and none for a student who is through.
- This is a fact about one attempt, not a flag on the user.

## A4. An evaluation with no questions left

If every topic of a running evaluation is removed, `total` is 0 and `0 < 0` is false, so today it would be **accepted** with 50 XP. Treat `total = 0` as not accepted and not qualifying. A branch
without questions still gets in through `no_content`.

## A5. Which teaching approach

"Fully guided" in B11 means `worked_example` with **no** variant: the full demonstration. The variant called `guided` is for students at 45 to 61 and is not this one.

- Add rule `beginner` to `ruleFor()`, right after the `weak` rule: only when the gate reason is `beginner` and the topic's band is unknown. Exam-revision mode and the student's own choice still win.
- Where a topic has no worked example, the existing fallback applies.
- Other students with an unassessed topic keep `discovery`, as today.
- `d.evalDone` decides what is shown in `PathDashboard.jsx` (3 places) and `TodayDashboard.jsx` (2 places). Go through each for `canLearn`.

## A6. The rejection page

- `handleComplete()` already calls `refreshGate()` after a rejection. Show "Start learning" only when that fresh status says `beginner`. If the refresh fails, offer to check again; do not show the
  student as still locked.
- A test the teacher ended: say that it does not count, and do not say "one more to go".
- The button is at least 44 px high at 360 and 390 px.
- The teacher's label is B13's: "Beginner access · Evaluation pending".

## A7. The deploy script

B does not mention it, and without this the next deploy stops halfway.

- `deploy.ps1` step 3 is written for `tidb_29_logic_fixes.sql` and stops if anything changes. Run the new TiDB file as its own step after it: "added" the first time, "already applied" later. The
  backup still comes first, and the step finishes before master moves.
- Update `-DryRun` and `-CheckOnly`. Test them, a first run and a second run on the local database.
- Migration names must match `migrationFiles()` in `tests/lib/db.mjs`: `NN_name.sql` and `tidb_NN_name.sql`.
- The old code must run on the new schema, so a rollback needs no database change.
- Add the beginner journey to `smoke_live.mjs` with its throwaway student: two evaluations of "I don't know", lessons open, not shown as evaluated, account deleted.

## A8. Two display faults, fixed first

Found in the live screenshots after the Phase 1 deploy. They are the one exception to B's "do not modify unrelated features". One commit each, before commit 1.

1. **Text nobody can see.** In light mode the class test results show "Answered", "Focus lost" (when it is 0) and "Submitted / ended" in near-white on white:
   `deploy_logs/ui_20261224_022746/15_teacher_results.png`. `body` uses `text-text-main` (`#F5F7FF`) and `AdminLayout.jsx` sets no text colour. Set it once on the content area
   (`text-slate-900 dark:text-slate-100`). Check dialogs drawn outside the layout, and the text outside the navy cards in `AdminVideosPage.jsx`.
2. **The moon button does almost nothing.** `ThemeContext.jsx` sets `.dark` on `<html>`, but there is no `@custom-variant dark`, so `dark:` follows the computer. Make `dark:` and the three
   `prefers-color-scheme` blocks in `gameTheme.css` follow the class. With no choice made, start from the computer's setting, before the first paint. The saved `theme = 'light'` was written for
   everybody without asking, so use a new key and save only when the button is pressed. Student pages must look as they do today under both settings.

Test: every admin page in light and dark at 390 and 1366 px. Fix text under 3:1 contrast; list 3:1 to 4.5:1. Add a contrast check of the results table to `smoke_live_ui.mjs`.

## A9. More tests, besides B14

| | |
|---|---|
| G01 | Unsure on an untouched question reaches the server, and again after clearing an answer |
| G02 | Both cases of A2 |
| G03 | A 503 with unsure on other questions: all kept, and the retry gives one result |
| G04 | "End test" with unsure answers: all stored, does not qualify |
| G05 | `addressed_count` equals a recount, and access survives a topic being removed |
| G06 | An evaluation with no questions left: not accepted, not qualifying, no XP |
| G07 | A page and a draft from before the deploy still work |
| G08 | An accepted evaluation with unsure answers: those topics stay "Not assessed", the review is neutral |
| G09 | Only a beginner's unassessed topic gets the full worked example |
| G10 | Queries for each request, before and after: beginner, normal student, teacher's live page |
| G11 | The whole journey in the browser at 390 and 1366 px, also with the ML service off |

## A10. End-of-run check

Do the five checks at the end of `docs/PHASE1_FINAL_AUDIT.md` on everything touched, and on the whole path from an answer to a saved score. Then ask:

1. Can anyone get in without two honest attempts? Can an honest beginner still be stuck?
2. Can "I don't know" be read as wrong, or as right, anywhere?
3. Can beginner access look like a passed evaluation, or take a real pass away?

Fix what causes a wrong score, a lockout, a crash, lost work or a security risk. List the rest. Also correct section 1 of `docs/PHASE1_FINAL_REPORT.md`: it describes marking before `b72ff99`.

---

# Part B: GPT's brief

LEARNIFYX — PHASE 1C
HONEST BEGINNER ACCESS AND "I DON'T KNOW"

Repository: Shreyasrb655/Major-project
Approved baseline: 1f87f0d
Source branch: phase1-polish
New working branch: phase1c-beginner-access

## B0. CRITICAL ENGINEERING INSTRUCTIONS

Phase 1A and 1B have completed independent review.

Previous implementation cycles required repeated fixes
for scoring errors, SQL worker timeouts, lost answers,
inconsistent knowledge values, database compatibility,
concurrent submissions and evaluation lockouts.

Do not repeat these mistakes.

Implement Phase 1C carefully, independently test it,
review your own implementation and correct defects
before handing it back.

Passing existing tests alone is insufficient.

Read first:

1. CLAUDE.md
2. docs/PHASE1C_PROPOSAL.md
3. docs/PHASE1_FINAL_REPORT.md
4. docs/PHASE1_SQL_RETRY_FIX.md

Read relevant sections of other Phase 1 documents
only when necessary.

Verify the baseline and create the new branch from
1f87f0d without discarding existing work.

Do not merge, deploy or modify master.
Do not touch production data or real student accounts.
Use disposable test databases and synthetic accounts.

Do not begin Phase 2 or redesign unrelated pages.

## B1. PRODUCT OBJECTIVE

LearnifyX must support students who genuinely lack
the knowledge required to complete the evaluation.

A beginner must never be forced to guess answers
simply to access learning.

Introduce an honest "I don't know this yet" option
and a provisional beginner learning path.

Preserve Phase 1A evaluation integrity and Phase 1B
personalized topic ranking.

Beginner access must not create false evidence about
a student's ability.

## B2. APPROVED BUSINESS RULES

Keep the existing 60% real-attempt requirement.

Use the existing neededAnswers(totalQuestions)
function everywhere.

Never hardcode 7 or 11 in application logic.

For an 11-question evaluation:

- 7 real attempts = accepted evaluation.
- 6 real attempts = insufficient.
- 6 real attempts + 1 unsure = qualifying rejection.
- 3 real attempts + 4 unsure = qualifying rejection.
- 0 real attempts + 7 unsure = qualifying rejection.
- 0 real attempts + 11 unsure = qualifying rejection.
- 0 real attempts + 6 unsure = nonqualifying rejection.
- Blank submission = nonqualifying rejection.
- Fragments alone = nonqualifying rejection.

Two DISTINCT qualifying rejected evaluations unlock
provisional beginner access.

They do not need to be consecutive.

A student selecting unsure on every question twice
is permitted to access beginner lessons.

Timer expiry qualifies only when enough questions
were addressed.

Teacher-ended rejected evaluations never qualify.

An interrupted or resumed attempt counts at most once,
after its submission.

Historical rejected evaluations from before Phase 1C
must not unexpectedly unlock accounts.

A valid accepted evaluation always takes precedence
over beginner access.

## B3. QUESTION INTERACTION

Add an evaluation-only button:

"I don't know this yet"

Support every existing evaluation question format:

- SQL
- Intelligent agents
- Search order
- Normalization
- Tap rows
- Sliders
- Other supported evaluation formats

Maintain four distinct question states:

1. Untouched
2. In progress
3. Attempted
4. Unsure

Requirements:

- Selecting unsure changes the question state.
- Selecting it again restores the previous draft.
- Entering or editing an answer clears the active
  unsure state.
- Preserve partially completed work locally.
- Never submit a preserved local draft as an active
  answer while unsure is selected.
- Prevent accidental double toggles.
- Keep existing keyboard and mobile accessibility.
- Make the four states distinguishable without
  depending entirely on color.

Use supportive language.

Example:

"That's okay. This won't be marked as a wrong
answer. You can learn it step by step."

Display separate counts for real attempts and unsure.

Example:

"4 attempted · 3 unsure · 4 remaining"

Explain that unsure does not count toward completing
the normal evaluation but can help unlock beginner
learning.

Do not reveal correct answers or hints during the
evaluation.

Do not add celebratory rewards for rejected attempts.

## B4. DATABASE AND MIGRATION

Follow the repository's existing migration system.

Add a nullable self_report column to:

- assessment_answers
- test_live_answers

Recommended definition:

self_report VARCHAR(20) NULL

Supported values:

NULL
'unsure'

Use migration syntax compatible with the project's
actual MySQL/MariaDB and TiDB environments.

Requirements:

- Additive migration.
- No destructive operations.
- No historical score changes.
- No unnecessary backfill.
- Existing rows remain NULL.
- Existing users retain their current access.
- Verify migration on clean and existing databases.
- Verify safe migration reruns through the migration
  runner.
- Document deployment order and rollback.

Do not store an unsure marker inside response,
is_correct, rubric or a fabricated score.

For a finalized unsure answer store:

response      = NULL
is_correct    = NULL
partial_score = 0
rubric        = NULL
time_taken    = NULL
answered_at   = NULL
self_report   = 'unsure'

For ordinary answers:

self_report = NULL

Treat unsure like an unanswered item for the existing
overall percentage denominator and grading rules.

Exclude unsure from answered-only topic evidence.

Never invent a new scoring denominator.

## B5. SERVER-SIDE VALIDATION

The server is authoritative.

Inspect and update relevant files, including:

backend/src/services/assessmentService.js
backend/src/services/liveTestService.js
backend/src/services/evaluationGate.js
backend/src/controllers/assessmentController.js
backend/src/validators/assessmentValidators.js
backend/src/tasks/logic/meaningful.js
backend/src/realtime/socket.js

Accept a validated per-question self-report field.

Verify:

- The attempt belongs to the authenticated student.
- The attempt is still eligible for submission.
- The question belongs to the served attempt.
- self_report contains only supported values.
- Each question is counted at most once.
- Duplicate question IDs cannot inflate counts.
- Unknown question IDs cannot contribute.
- Topic and class tests cannot use unsure to
  manipulate grading.
- Client-provided counts, access reasons and
  qualification flags are never trusted.

If the same submitted item contains a meaningful
real answer and unsure, the real answer wins.

If an incomplete fragment and unsure arrive together,
unsure wins and the fragment supplies no evidence.

Use one consistent normalization and classification
rule across manual, timed, live and teacher-ended
submissions.

Prevent contradictory stored states.

## B6. BEGINNER QUALIFICATION

Create a small, centralized, testable qualification
function.

Derive eligibility from committed database records.

A qualifying attempt requires:

kind = 'evaluation'
status = 'abandoned'
ended_reason = 'not_accepted'
ended_by IS NULL
total_questions > 0
completed_at IS NOT NULL

And:

distinct real answers + distinct unsure answers
>= neededAnswers(total_questions)

Count each served question at most once.

Require explicit unsure evidence for a qualifying
rejection, preventing legacy rejected attempts from
being interpreted as beginner evidence.

Use the actual finalized question count, including
the existing handling of deleted questions.

Two distinct qualifying attempt IDs are required.

Do not use:

- Client counters.
- Local storage as the source of eligibility.
- test_live_answers as permanent evidence.
- Number of times Submit was clicked.
- Number of page refreshes.
- Raw count of all abandoned attempts.

Do not add a permanent beginner flag to users unless
a genuine technical necessity is demonstrated.

## B7. EVALUATION GATE

Extend evaluationGateStatus() with:

{
  required: false,
  reason: 'beginner',
  provisional: true,
  since: <second qualifying completion time>
}

Preserve the current precedence and behavior of:

- admin
- done
- exempt
- profile_incomplete
- no_content
- required

Check beginner eligibility immediately before the
ordinary required outcome.

CRITICAL:

Beginner access must never:

- Set evaluation_cleared_at.
- Set evaluation_cleared_by.
- Enter the permanent cleared Set.
- Create an accepted evaluation.
- Create fictional knowledge evidence.
- Grant evaluation XP.
- Award First Steps.
- Advance a streak merely for unlocking access.

Use no new eligibility cache initially.

Refresh eligibility immediately after a committed
hand-in, including a rejected hand-in.

Do not allow stale frontend gate state to redirect
an eligible beginner back to the evaluation.

Access must survive:

- Refresh.
- Logout and login.
- Browser restart.
- Device change.
- Server restart.
- Starting a voluntary evaluation retake.
- An unsuccessful voluntary retake.

A beginner may access normal learning routes and
authorized class tests.

Preserve all existing authentication, role,
ownership and enrollment checks.

## B8. TRANSACTIONS AND CONCURRENCY

Address the existing endTest() timing issue.

Currently teacher attribution can be written after
the submission transaction.

Pass trusted teacher-ending information into the
submission service and persist ended_by atomically
with the finalized attempt.

Never trust teacher identity from a student payload.

Ensure a teacher-ended rejection cannot temporarily
unlock beginner access.

Preserve the existing submission architecture:

- Per-attempt inTurn serialization.
- duringHandIn invalidation.
- SQL grading outside the transaction.
- Existing database row locks.
- Existing transaction retry behavior.
- Existing duplicate-submit handling.

Do not remove the SQL retry fix from 1f87f0d.

Do not increase SQL execution limits.

A failed grading transaction must not:

- Create a qualifying rejection.
- Unlock beginner access.
- Remove saved answers.
- Award rewards.
- Corrupt the evaluation status.

Test simultaneous:

- Two browser tabs submitting.
- Student and teacher submitting.
- Student submission and timer expiry.
- Live answer and teacher ending.
- Duplicate network requests.
- Lost response followed by a retry.

Exactly one finalized attempt may result.

All user-visible eligibility changes must reflect
committed database state.

## B9. DRAFTS, SOCKETS AND RECOVERY

Inspect:

frontend/src/components/evaluation/EvaluationRunner.jsx
frontend/src/components/evaluation/attemptState.js
frontend/src/components/assessment/assessmentUtils.js
frontend/src/components/live/useLiveTest.js
frontend/src/pages/student/AssessmentPage.jsx

The current EvaluationRunner submission filter sends
only counted answers.

Extend it to transmit active unsure selections too.

Preserve the distinction between:

- A locally retained draft.
- A submitted meaningful answer.
- An active unsure selection.
- A question explicitly cleared.

Persist unsure state in live answers.

Verify recovery after:

- Page refresh.
- Browser close and reopen.
- Network loss.
- Socket reconnect.
- Switching devices.
- Timer expiry.
- Teacher ending the test.

A stale answer must never override a newer unsure
selection due to delayed asynchronous grading.

A stale unsure event must never erase a newer answer.

Ensure the teacher's live monitor distinguishes
real attempts from unsure selections.

An unsure selection must not appear as an incorrect
answer or increase the real-attempt count.

Do not delete live evidence until its final state is
safely persisted.

A 503 or lost reply must preserve recoverable work.

## B10. STUDENT EXPERIENCE AFTER REJECTION

First qualifying rejection:

Explain that the student has not completed the normal
evaluation and can try again.

Make the beginner route understandable.

Suggested copy:

"You're still getting familiar with these topics.
Try once more and use 'I don't know this yet'
wherever you need to."

Second qualifying rejection:

"Let's start from the basics. You can begin learning
now and take the evaluation again whenever you're
ready."

Primary button:
"Start learning"

Secondary button:
"Try the evaluation again"

Nonqualifying rejection:

Explain how many questions were attempted, how many
were marked unsure and what is still needed.

Do not claim access has been granted before the
server confirms it.

Do not silently discard an attempt.

Avoid labels such as failed, weak student, poor
performer or low intelligence.

## B11. PERSONALIZED BEGINNER LEARNING

Beginner access must provide a genuine learning path.

Inspect:

frontend/src/components/dashboard/useDashboardData.js
frontend/src/components/dashboard/PathDashboard.jsx
frontend/src/components/dashboard/TodayDashboard.jsx
backend/src/services/personalise/personaliseService.js
backend/src/services/personalise/profileRules.js
backend/src/services/roadmapService.js

Maintain separate meanings:

evalDone = existing evaluation completion logic

canLearn = evalDone OR beginner access

Use canLearn wherever the learning path, lesson
access and recommendations depend on permission.

Keep evalDone false for provisional beginners.

For beginner topics without evidence:

- Use the existing fully guided teaching approach.
- Start with a simple explanation.
- Provide a worked example.
- Use existing hints and guided interactions.
- Introduce practice gradually.
- Explain why extra support is being offered.
- Keep the topic knowledge as Not assessed.

Do not assign artificial 0%, 30%, 50% or any other
fabricated knowledge value.

Do not classify every beginner as Weak.

Teaching support and measured knowledge must remain
separate concepts.

Once a topic receives genuine evidence, let the
existing personalization rules use it.

Preserve explicit student teaching preferences and
existing accessibility controls.

Do not introduce new ML algorithms, fabricated
training data or a separate ranking system.

Preserve Phase 1B:

- Weak topics first.
- Developing topics second.
- Unassessed topics third.
- Strong topics excluded from remedial ranking.
- Current curriculum only.
- Existing KNN ordering inside each group.
- Existing offline fallback.
- Existing stable displayed lesson behavior.

A beginner with no assessed topics must still see
a usable first lesson where curriculum exists.

Display an optional evaluation retake on the
dashboard without blocking learning.

## B12. LATER SUCCESSFUL EVALUATION

A beginner must always be allowed to complete a
normal evaluation later.

When a valid evaluation is accepted:

- Apply the existing normal scoring rules.
- Record evaluation_cleared_at correctly.
- Replace beginner gate status with done.
- Award the existing 50 XP once.
- Award First Steps once.
- Refresh dashboard and recommendations.
- Remove provisional beginner messaging.
- Preserve previously earned topic-test mastery.
- Preserve lesson completion and saved progress.
- Preserve class-test results and history.

Existing genuine evaluation answers may enter
knowledge tracing according to current rules.

Never overwrite existing topic-test mastery with
a weaker evaluation starting estimate.

Repeated evaluations must not duplicate rewards.

## B13. DATA AND MACHINE LEARNING INTEGRITY

Audit all relevant readers of:

- assessment_answers
- assessment_attempts
- test_live_answers
- topic_mastery
- response IS NOT NULL
- is_correct IS NOT NULL
- time_taken
- answered_at
- evaluation_cleared_at

Check:

- Evaluation results and reload.
- Personalization.
- Evaluation starting levels.
- Knowledge tracing.
- Risk prediction.
- Teacher monitoring.
- Dashboard.
- Progress.
- Steve.
- Student history.
- XP, badges and streaks.

Unsure answers must never become:

- Incorrect answers.
- Correct answers.
- Graded attempts.
- Knowledge evidence.
- Response-time evidence.
- Negative mastery evidence.

Rejected evaluations must remain excluded from
knowledge and abandonment calculations according
to the existing Phase 1A rules.

Teachers may see a neutral status:

"Beginner access · Evaluation pending"

Do not expose unnecessary student response details.

## B14. REQUIRED TEST-FIRST MATRIX

Write failing regression tests before implementing
each changed behavior.

Use deterministic fixtures and real production
grading and gate functions where possible.

A. ELIGIBILITY

A01 7/11 real attempts: normal acceptance.
A02 6/11 real attempts: rejected.
A03 6 real + 1 unsure: qualifying rejection.
A04 3 real + 4 unsure: qualifying rejection.
A05 0 real + 7 unsure: qualifying rejection.
A06 All unsure: qualifying rejection.
A07 6 unsure only: nonqualifying rejection.
A08 Two blank attempts: locked.
A09 Two fragment-only attempts: locked.
A10 One qualifying attempt: locked.
A11 Two qualifying attempts: beginner access.
A12 Same attempt submitted twice: counts once.
A13 Two teacher-ended rejections: no access.
A14 Timer expires with 6 addressed: no qualification.
A15 Timer expires with 7 addressed: qualifies.
A16 Historical rejected attempts: no accidental access.
A17 Different evaluation sizes: dynamic thresholds.
A18 Empty evaluation: no artificial qualification.
A19 Duplicate or unknown question IDs: no inflation.
A20 Accepted evaluation takes precedence.

B. ANSWER STATES

B01 Untouched → unsure.
B02 Fragment → unsure → restore fragment.
B03 Real answer → unsure → restore answer.
B04 Unsure → real answer.
B05 Real answer and unsure in the same payload.
B06 Slider value zero remains a real answer.
B07 Cleared answer stays cleared after reload.
B08 Every supported question format.
B09 Invalid self_report values rejected.
B10 Topic and class tests retain normal grading.

C. RECOVERY AND CONCURRENCY

C01 Refresh during evaluation.
C02 Resume on another device.
C03 Disconnect and reconnect.
C04 Lost submission reply.
C05 Duplicate submission.
C06 Teacher ends evaluation containing unsure.
C07 Student and teacher submit simultaneously.
C08 Timer and manual submit simultaneously.
C09 SQL infrastructure failure and successful retry.
C10 Transaction rollback.
C11 Server restart after beginner access.
C12 Delayed live grading cannot restore stale state.

D. PERSONALIZATION

D01 Beginner has no fabricated knowledge score.
D02 Beginner receives guided learning.
D03 Beginner receives an accessible first lesson.
D04 Genuine topic evidence replaces beginner support.
D05 Weak topics still precede developing topics.
D06 Unassessed and known zero remain distinct.
D07 ML unavailable: learning remains usable.
D08 Previous-semester topics remain excluded.
D09 Retake in progress keeps access open.
D10 Later successful evaluation preserves progress.
D11 Explicit teaching preferences remain respected.

E. REWARDS AND REPORTING

E01 Beginner receives no evaluation XP.
E02 Beginner receives no evaluation badge.
E03 Beginner access does not advance streak.
E04 First accepted evaluation receives 50 XP once.
E05 Duplicate submission grants no duplicate rewards.
E06 Unsure does not affect KT evidence.
E07 Unsure does not affect response-time features.
E08 Teacher and student counts agree.
E09 Results agree after reload.
E10 Existing exempt accounts remain functional.

F. DATABASE AND REGRESSION

F01 Clean database migration.
F02 Existing populated database migration.
F03 TiDB compatibility.
F04 Existing rows remain unchanged.
F05 Existing completed evaluations remain valid.
F06 No-content curriculum retains access.
F07 Incomplete profile retains its existing gate.
F08 No SQL grading regression.
F09 No timing or concurrency regression.
F10 All previously passing suites remain covered.

## B15. IMPLEMENTATION ORDER

Work in one coordinated Claude Code session.

Create small, reviewable commits.

Commit 1:
Migration, answer-state representation, validation,
shared logic and focused tests.

Commit 2:
Submission persistence, teacher attribution,
qualification, transactions and gate behavior.

Commit 3:
Student UI, drafts, socket synchronization,
reconnect and submission recovery.

Commit 4:
Dashboard, guided beginner teaching,
personalization and teacher status.

Commit 5:
Integration tests, concurrency checks, full
regression verification and final report.

Keep the branch coherent after each commit.

Do not run independent agents editing the same
submission, gate, live-test or dashboard files.

Independent read-only review is permitted.

## B16. QUALITY AND RELEASE REQUIREMENTS

Before pushing:

1. Run targeted tests after each implementation.
2. Run the complete repository test workflow.
3. Run integration tests on disposable databases.
4. Verify mobile and desktop behavior.
5. Run concurrency and recovery tests.
6. Check database migration compatibility.
7. Inspect the complete diff against 1f87f0d.
8. Review every changed grading and gate branch.
9. Check every existing regression test remains.
10. Verify no secrets or real student data are added.

Retrieve the actual baseline test counts from
1f87f0d and the repository test registry.

Do not rely on outdated handwritten totals.

Do not:

- Skip or disable existing tests.
- Reduce coverage to obtain green CI.
- Increase timeouts to hide failures.
- Suppress errors.
- Change scoring thresholds.
- Hardcode expected test results.
- Modify unrelated features.
- Change the existing SQL retry policy.
- Claim unexecuted tests passed.

Push the new feature branch only.

Run GitHub Actions twice on the SAME final commit
and inspect both results.

If application code changes afterwards, repeat the
relevant verification on the new commit.

Do not deploy or merge.

## B17. FINAL DOCUMENTATION AND HANDOFF

Create:

docs/PHASE1C_REPORT.md

Include:

- Baseline and final commit references.
- Implementation summary.
- Files changed and reasons.
- Database migration and rollback instructions.
- Final gate-state table.
- Qualification rules.
- Evidence for every required test category.
- Before-and-after regression evidence.
- SQL and transaction safety verification.
- Personalized learning behavior.
- Remaining reproducible defects.
- Checks that could not be executed.
- GitHub Actions run references when available.

Distinguish release blockers from future improvements.

Release blockers include:

- Wrong scores.
- Incorrect eligibility.
- Student lockouts.
- Lost answers or progress.
- Duplicate rewards.
- Corrupted knowledge evidence.
- Crashes.
- Security risks.

Keep the final chat response under 400 words.

Report:

1. Implementation status.
2. Commit SHA and branch.
3. Test totals and failures.
4. GitHub Actions results.
5. Migration readiness.
6. Remaining release blockers.
7. Anything requiring my decision.

Save detailed evidence in the report instead of
repeatedly printing files and logs.

Work autonomously through implementation and
verification. Stop for independent review before
deployment.

Accuracy and preservation of existing student
progress take priority over speed.
