# LearnifyX Phase 1: instructions for Claude Code

Approved by Shreyas on 22 Dec 2026. Read `docs/ASTRA_PHASE1_BRIEF.pdf` in full first: it is the
specification. This file adds facts checked in the code at `4dd262d`. Where the two differ, follow this
file and say so in the report.

## Scope and safety

- Build 1A and 1B. For 1C write a proposal only. No Phase 2, no visual redesign, no Rive.
- Create branch `phase1-fair-start` from the current `personalise-fixes` HEAD. Two local commits, one per part,
  each with its own tests. Use the commit messages in the brief.
- Do not push, merge, checkout master, or run `deploy.ps1`, `npm run test:live`, `smoke_live.mjs`
  or any seed or migration against TiDB. Never read out or print `.env` values.
- Tests use only the disposable `learnifyx_test` database that `tests/run.mjs` builds. Never touch
  demo.student or the asha, rahul, kiran and meera accounts.
- `docs/` and `.claude/` are untracked and belong to Shreyas. Leave them out of the commits.
- For each problem, write the failing test first and record its failure before fixing it.

## 1A: additions to the brief

1. **Store a fragment exactly like an untouched question.** In `gradeAttempt()`, for kind `evaluation`
   only: response, is_correct, rubric, **time_taken and answered_at** all SQL NULL, partial_score 0.
   `ml-service/app/atrisk/features.py` reads `time_taken` without checking the response, so leaving it
   set would let a fragment reach the at-risk features.
   With this write rule, the existing `response IS NOT NULL` readers in `assessmentService.js`,
   `evaluationStarts.js`, `personaliseService.js` and `kt/starts.py`, and the `is_correct IS NOT NULL`
   readers in `evaluationStarts.js`, `kt/data.py` and `kt/starts.py`, should need no change.
   Confirm each one with a test. Do not edit them without a reason.

2. **The teacher's live monitor counts separately.** `liveTestService.js` has its own `isAnswered()`,
   used in `buildCard()`, plus an SQL count in `reportAnswer()`. While an evaluation is running, both
   counts must use the new rule, so the teacher, the student and the server agree. Keep storing the
   fragment in `test_live_answers`: it is the draft. Running right, partly and points must ignore
   fragments. For finished attempts keep reading the stored rows, so old evaluations do not change.
   Class and topic tests keep today's behaviour here too.

3. **The server decides.** The student page filters its payload, but `endTest()` and the auto-submit
   path send every stored live answer, fragments included. `submitAttempt()` must apply the rule itself
   using the served question's own type and spec. Audit fields such as `answered: answers.length` in the
   `track()` calls must report the graded count for evaluations.

4. **Rejected evaluations currently count as "Tests abandoned" in the at-risk features.**
   `features.py` counts every `abandoned` attempt, and a rejected evaluation is saved as `abandoned`
   with `ended_reason = 'not_accepted'`. The stricter gate will create more of these. Leave them out of
   that count with a NULL-safe filter, and add a test. Do not retrain. First confirm that no
   training row has that reason, so the training features stay identical; if any do, stop and report it.

5. **Say what is missing, without hinting at the answer.** A student who typed a wrong table name or
   left out a column has really tried, but the rule treats it as in progress. Show a neutral line on
   that question, for example:
   - SQL: "Not counted yet: write a SELECT from a table shown in this question."
   - Normalization: "Not counted yet: place every column in at least one table."
   - Search: "Not counted yet: expand at least two nodes."
   - Robot: "Not counted yet: add at least two actions."

   Never say whether the work so far is right. A wrong result or a syntax error after a real source
   table counts, as the brief says.

6. **SQL rule details.** Ignore comments and text inside string literals. Accept any letter case, line
   breaks, quoted names, aliases, comma joins, subqueries, and a WITH query whose source is a real
   table. Table names come from the question's spec, not a fixed list.

7. **Slider.** `ValueSlider` already reports a value when the student presses the starting position or
   uses an arrow key at the minimum, so this may need only tests (mouse, touch, keyboard, value 0,
   return to start, reload). An untouched slider stays uncounted.

8. **Bank check.** Every evaluation item's correct answer must pass the new rule in both the backend
   and frontend copies. Loop over the real bank, so a future item that breaks this fails the test.
   If the frontend spec lacks something the rule needs, report it. Never send the answer key.

9. **Accepted students stay accepted.** Do not rescore, rewrite or re-gate past evaluations.

## 1B: additions to the brief

1. **One pure ranking function**, for example `rankTopics(topics, { limit })`, with one source copied to
   the frontend by the existing sync script and covered by its "copies match" check. No second
   hand-written version. If the sync script needs a small extension, include it in the 1B commit.
2. **Rank after the page's final levels are known.** `useDashboardData.js` replaces each topic's level
   from the page's own knowledge estimate after the API has ordered the list. Run the shared function
   on those final levels, or an old order can sit next to new labels.
3. **Fallback paths.** `useDashboardData.js` has two, and `EvaluationGateCard.jsx` has its own sort that
   leaves out unassessed topics. Check whether that card is still used. If so, use the shared
   function; if it is dead code, leave it and report it.
4. **Fill gaps before the limit.** Merge eligible topics missing from the ML list, then rank, then slice.
   Python caps at `MAX_LIMIT = 11` and Node asks for limit + 6, so check a student with more than
   11 topics and `limit=1`. Admin and student endpoints must behave the same.
5. **Reasons.** A merged or fallback topic must never claim that similar learners did well on it.
6. **Leave `videoService.js` alone.** It calls the recommender only for neighbour ids, not for an order.
7. Do not change `weak_bonus`, the model files or the saved metrics.

## 1C: facts for the proposal

- `evaluation_cleared_at` cannot simply be set for a beginner: `evaluationGateStatus()` would report
  `done`, and `markEvaluationCleared()` only writes when it is NULL, so a later real pass would never
  be recorded.
- The in-memory `cleared` set never forgets a student while the server runs, so beginner access
  must not enter it.
- `useDashboardData.js` derives `evalDone` from the completed count and the gate reason, so a beginner
  reason needs its own handling there.
- A rejected attempt keeps `not_accepted` even when a teacher or the timer ended it. Work out which
  cases can still be told apart (`ended_by`, events, elapsed time) before proposing what counts.
- First-evaluation XP depends on the number of completed evaluations, so rejected ones do not use it up.
- Compare a derived state (counted from attempts) with a stored reason, and recommend one.
- "I don't know" must be stored so that no `response IS NOT NULL` reader treats it as an answer.

## Tests to run

The brief's A1 to A6 and B1 to B4, then `npm run test:unit`, `test:db`, `test:api`, `test:live-tests`,
`test:content`, `test:ml` and `test:e2e`. Update fixtures and scripts that pass with one click (check
`tests/lib/users.mjs`, `tests/e2e/steps.mjs`, `tests/api/`, `tests/content/`, `backend/scripts/test_*.mjs`,
`smoke_live.mjs`), and edit `smoke_live.mjs` without running it. Never loosen a check to make it pass.
Say plainly what could not run, for example `--db=tidb` without Docker.

## Hand back

Save `docs/PHASE1_REPORT.md` and `docs/PHASE1C_PROPOSAL.md`, and print the report in the terminal:

1. Starting commit, the two new commit ids, files changed and why.
2. Pass, fail and skipped counts per command, with the failing-first evidence.
3. Evidence: 6/11 rejected, 7/11 wrong answers accepted, one correct SQL gives 70, online order
   13, 15, 12, 11, offline order 15, 13, 12, 11, topic and class tests unchanged.
4. The reader audit as a table: file, reader, changed or safe, and the test that proves it.
5. Anything unverified, remaining risks, and differences from the brief.
6. Rollback: revert 1B first, then 1A. Do not run it.

Then stop. Shreyas, Claude and the reviewer check it before any deployment.
