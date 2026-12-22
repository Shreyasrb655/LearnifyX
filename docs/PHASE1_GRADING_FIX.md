# Phase 1: search and robot grading fix

Approved scope, 22 Dec 2026. Part A holds the additions from checking the reviewer's brief against the code.
Part B is the reviewer's brief, unchanged. Where they differ, follow Part A.

## Part A: additions

1. **Finish the current work first.** The unit-test loading fix and its guard stay in their own commit. Then
   do this fix in a separate commit. Push once, after both.

2. **Reproduced.** Every search task in the bank (BFS, DFS, UCS; 5 of 5) gives `is_correct = false`,
   `partial_score = 1` with one extra path node or one extra expansion. The extra path node can be
   tapped on the page. The page cannot produce an extra expansion, but a direct request can.
   `first_mistake` is null in these cases, so the review shows no mistake.

3. **The robot has the same defect, reproduced.** All 5 robot tasks give a wrong answer with 1 or 5 extra
   actions `partial_score = 1`. The page stops accepting actions once the squares are clean, so only a
   direct request can do it. Fix it in the same way.

4. **`ordering` in `backend/src/services/grading.js` too.** `['A','B']` answered as `['A','B','C']` gives 1. Fix it in
   the same way and add a unit test. Duplicate keys in `multi` are handled as a set: leave that alone.

5. **When the penalty applies.** Two points in the brief conflict: "missing or incorrect steps retain
   existing partial credit" and "extra entries must incur a penalty". A student who takes a wrong turn often
   ends with a longer list, and must not be marked down twice. So:
   - Some expected step is missing or wrong: the score stays exactly as today, `good / steps`.
   - Every expected step matches, but there are extras: `steps / (steps + extras)`.
   - Exact: 1.

   For search, extras = extra expansions + extra path nodes. Expected results: search-e1 with one extra
   path node 10/11 = 0.909; search-e2 9/10 = 0.9; agent-e1 with one extra action 5/6 = 0.833.
   Together the two search answers must start the topic below 80 (Developing, about 75).

6. **Rubric.** List each extra as its own failed step with a clear label, set `first_mistake` to the first one, and set
   `of` to include them, so `counted / of` equals the score. Check that `EvaluationReview.jsx` and
   `TraceDialog.jsx` show it properly, and that stored rubrics from before still open.

7. **Page.** After the goal is in the path, ignore further taps and show a neutral note such as "Your path has
   reached the goal. Use Undo to change it." It must not say whether the path is right. A draft saved
   with extra nodes must still open and be undoable.

8. **A property test over the real bank.** For every task and every `ordering` item: exact gives 1, anything
   not correct gives less than 1 after rounding to three decimals. This guards future items too.

9. Do not rescore past attempts.

## Part B: the reviewer's brief

# LearnifyX — Final Phase 1 grading correction

Independent review completed against 07e2a7f.
619 local tests passed. GitHub Actions run #15 passed.
Phase 1A/1B corrections are accepted.

One reproducible pre-existing grading defect remains.
Fix it independently before proceeding to Phase 1C.

## Scope

Branch: phase1-fair-start
Read CLAUDE.md and inspect current HEAD.
Preserve subsequent test-only changes and unrelated work.
Do not repeat the complete project audit.

## Defect: Incorrect search paths receive full marks

File: backend/src/tasks/logic/searchOrder.js
Function: grade()
Reviewed lines: 82–84

Reproduced using actual evaluation tasks:

BFS search-e1:
Correct expansions: S,A,B,C,D,G
Correct path: S,B,D,G
Submitted path: S,B,D,G,A

DFS search-e2:
Correct expansions: S,A,D,B,E,G
Correct path: S,B,G
Submitted path: S,B,G,A

Both currently produce:
is_correct = false
partial_score = 1

Combined result:
correct = 0/2
score = 100%
starting knowledge = 80 (Strong)

Root cause:
The exact correctness check validates sequence lengths.
Partial credit uses good / steps.length, ignoring extra
entries after all expected steps match.

## Required correction

1. Backend grading

Preserve the existing correct-prefix grading policy.

Enforce these invariants:
- Exact correct response receives 1.
- Incorrect response receives less than 1.
- Missing or incorrect steps retain existing partial credit.
- Extra expansions or path nodes must incur a penalty.
- Scores remain finite and within [0,1].
- Stored three-decimal rounding must never turn an
  incorrect response into full credit.

Use a principled extra-step penalty, such as dividing
matched prefix steps by expected steps plus excess entries.
Do not use an arbitrary 0.99 cap.

Ensure rubric.counted, rubric.of and first_mistake remain
consistent with the awarded score and identify extra steps.

2. Frontend

Inspect:
frontend/src/components/tasks/SearchOrderTask.jsx

Prevent additional path selections after the student
selects the goal node.

Preserve Undo, Reset, keyboard operation, draft restoration
and the ability to correct a premature goal selection.

Backend validation must remain independent of UI restrictions.

3. Synchronization

Use backend/scripts/sync_task_logic.mjs to regenerate
shared frontend logic. Verify identical copies.

4. Related grading check

Inspect agentRun.js for the same full-credit defect when
extra actions follow a correct sequence.

Only fix it if independently reproduced.
Report the reproduction and add regression coverage.
Avoid unrelated grading changes.

## Mandatory regression tests

Write failing tests first.

Cover BFS, DFS and UCS using real task specifications:

- Exact correct sequence.
- Correct path plus one extra node.
- Correct path plus multiple excess nodes.
- Extra expansion.
- Missing final node.
- Incorrect intermediate node.
- Correct prefix followed by a mistake.
- Empty response.
- Existing legitimate partial-credit cases.
- Score after database precision rounding.
- Frontend/backend grading parity.

Add an assessment-level regression proving the two
reproduced incorrect evaluation answers no longer
produce 100% or starting knowledge 80.

Verify correctly answered tasks still receive full marks.

Add a browser interaction test for goal selection,
Undo, Reset and resubmission.

## Constraints

- Preserve Phase 1A meaningful-attempt rules.
- Preserve Phase 1B recommendation ordering.
- No knowledge threshold or ML model changes.
- No database migration or historical score rewriting.
- No unrelated refactoring, redesign or animation work.
- Never weaken existing assertions to obtain passing tests.
- Use disposable test databases only.
- Do not begin Phase 1C.
- Do not merge or deploy.

## Verification and delivery

Run targeted regressions first, then applicable unit,
content, API and browser suites.

Commit grading corrections separately from unrelated work.
Follow CLAUDE.md for feature-branch pushing.
Never force-push or push master.

Check GitHub Actions for the latest pushed commit.

Return a concise report containing:
1. Reproduction before and after.
2. Files changed and grading formula.
3. Test results and remaining failures.
4. Commit SHA and CI status.
5. Any remaining reproducible scoring defects.

Limit the final report to 350 words.
Do not generate additional documentation unless required
by CLAUDE.md.

Stop for independent review.