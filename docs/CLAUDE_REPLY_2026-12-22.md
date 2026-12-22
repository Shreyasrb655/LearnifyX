# Reply to the 22 Dec 2026 engineering review

Checked against commit `4dd262d` (branch `personalise-fixes`, same as master and the live site).
Read-only: no project code or data was changed.
Method: read the current source, ran the shipped graders with minimal answers, and compared with the
three-student test done on the live site on 21 Dec (before the guided tier was added).

## Findings

| # | Finding | Status | Evidence |
|---|---|---|---|
| 02 | A fragment counts as an answer | **Reproduced** | All 8 solver-based evaluation items return `answered = true` for one minimal action. Partial credit earned: agent-e2 0.111, search-e1 0.1, search-e2 0.111, others 0. In the live test the weak student passed the gate at exactly 7/11, and two of those seven were a single button press. |
| 03 | 11 items cover 7 topics | **Confirmed** | `KEEP_EVAL` in `load_tasks.mjs` plus the live evaluation: SQL 2, Normalization 2, Agents 2, Search 2, Intro DBMS 1, Informed Search 1, ML 1. ER, Transactions, Logic and Uncertainty have none. |
| 03 | Starting levels 30/55/80 and 35/70 | **Confirmed, correct as is** | `evaluationStart()` returns these values. |
| 04 | Opposite SQL mistakes give the same lesson | **Confirmed by code** | Only a topic percentage is kept (50% -> 55 -> guided). There are no skill tags in tasks, grading or personalisation. |
| 05 | Roadmap can put an unassessed topic before a weak one | **Confirmed by code, seen live** | `weak_bonus` is 0.0 in `reco_report.json`; `withEvaluationStarts()` relabels but keeps KNN order. Live: demo.student's lesson of the day was ER (Not assessed) while SQL was 56, Weak. |
| 05 | Truncation may drop the weakest topic | **Not a problem today** | The dashboard asks for 10, the API requests 16, the ML service caps at 11, and there are 11 topics. It would matter with more topics or a small limit. |
| 06 | Teaching prototype | **Partly exists** | Full, guided, discovery and problem-first variants are live. Hint logging, an unaided follow-up and a delayed check are not verified here. |
| 07 | Report corrections | **Accepted** | See below. |

## Where I disagree or would change the plan

1. **Order.** Do the ranking fix (05) straight after the answer rule (02). Both are small and visible.
   Skill diagnosis (04) is a new feature with a schema change, so it comes third.
2. **Prerequisite group.** Leave it out of the first ranking fix. Start with weak, developing,
   unassessed. Add prerequisites only once the links are written down and reviewed.
3. **Rive.** Not now. It adds a dependency and an asset pipeline, and Steve already has working poses.
4. **Normalization rule.** One table holding every column is a real wrong answer ("no split needed"),
   so it must count. A table with one column must not.

## Phase 1 proposal (smallest change)

**1a. Meaningful attempt, evaluation only.** Add `meaningful(response, spec)` beside `answered()` in
each task logic file, synced to the frontend like the existing files.

| Task | Meaningful when |
|---|---|
| SQL | It has SELECT ... FROM a table of the task. A wrong result or a syntax error after that still counts. |
| Search | At least 2 nodes expanded (one beyond the given start) |
| Agent | At least 2 actions |
| Normalization | Every original column is placed in some table |
| Rows, slider | The student changed it from its default |

- The gate, the answered counter in the UI and the evaluation's knowledge evidence use `meaningful`.
- A fragment is saved as a draft but gives no knowledge evidence (`is_correct` NULL), no gate credit.
- Topic and class tests keep `answered()` and their partial marks.
- All four callers go through `submitAttempt()`, so manual, timed, teacher-ended and auto submits are covered.
- Already accepted evaluations are left alone.

**1b. Ranking policy.** One function applied after levels are resolved and before the limit:
weak, then developing, then unassessed. Inside a group keep KNN order, then lower knowledge, then
topic id. Use it for the ML path and the offline fallback. Strong topics stay out.

**Files.** `backend/src/tasks/logic/*.js`, `backend/src/tasks/index.js`, `assessmentService.js`,
`mlController.js`, `frontend/src/components/tasks/`, `EvaluationRunner.jsx`, `useDashboardData.js`,
`topicReason.js`, `sync_task_logic.mjs`.

**Tests.** A1 and A4 from the review, plus: one-table normalization answer counts; client and server
agree on a shared fixture; 6 meaningful + 1 fragment is rejected with no XP; ML offline gives the same
order; test scripts and live smoke scripts that use one-click answers are updated.

**Rollback.** No schema change. Redeploy the previous commit.

## Report corrections accepted

- Section 3.1 says the 11 items cover "the 11 topics". They cover 7.
- "Best baseline 0.137" is wrong. Hit@1: adaptive KNN 0.205, fixed KNN (k=10) 0.192, most popular 0.147,
  weakest first 0.137. Fixed k=10 is slightly better on Hit@3 (0.446 against 0.440).
- "Lessons do not move knowledge" is too strong. The tracing model adds a fading boost for study
  sessions, so study can move the number once a topic has a graded test.
- Section 7.4 must describe the ordering that is actually implemented.
- Test counts must name the commit they came from.

## Decisions needed from Shreyas

1. Add an "I don't know" button to the evaluation?
   Suggested: yes, not counted in the seven. After a second evaluation below the minimum, open the
   lessons anyway with those topics "Not assessed", so a beginner is never locked out.
2. Approve Phase 1 (1a + 1b)?

## Request to the reviewer

Please check the meaningful-attempt table and the ranking order above, and say what you would change
before the code is written.
