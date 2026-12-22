# Phase 1 report: fair start

22 December 2026. Local only: nothing was pushed, merged or deployed, and the live site, TiDB and the demo and persona accounts were not touched.

## Result

- **1A and 1B are built**, each in its own local commit with its tests. **1C is a proposal only** (`docs/PHASE1C_PROPOSAL.md`).
- **All the new tests pass.** Five of the seven suites pass completely.
- **Two suites are not fully green on this laptop**, with one failure each: a speed limit the original commit also misses, and
  a clash between two browser tests. See section 2.

## 1. Commits and files

| | |
|---|---|
| Started from | `personalise-fixes` at `4dd262d9d988e3cefe818a71c05786e1296516f9`, with only `docs/` and `.claude/` untracked |
| Branch | `phase1-fair-start` |
| 1A | `066e9f3416aac196e30a216c4b7ab16a95e86795` fix(evaluation): count meaningful onboarding attempts consistently |
| 1B | `67355e8e473c05612610a266491b14e650b9c3a6` fix(roadmap): prioritize resolved weak topics before applying limits |

### 1A files (28)

| File | Why |
|---|---|
| `backend/src/tasks/logic/{agentRun,searchOrder,normalise,sqlTask}.js` | `meaningful()` beside each `answered()` |
| `backend/src/tasks/logic/meaningful.js` (new) | Picks the rule from the served question; covers the 4 tasks, tap rows and slider; holds the 60% minimum |
| `frontend/src/components/tasks/logic/*` | Exact copies, made by the sync script |
| `backend/src/services/assessmentService.js` | One decision per item in `gradeAttempt()`; a fragment is stored like an untouched question; `answered_count` on every accepted result |
| `backend/src/services/liveTestService.js` | The teacher's live count and running score use the same rule; audit events report the graded count |
| `ml-service/app/atrisk/features.py` | A rejected evaluation is no longer a "test abandoned" |
| `frontend/.../evaluation/attemptState.js` (new), `EvaluationRunner.jsx` | "In progress" state, "Not counted yet" lines, the shortfall text and the way back to unfinished work |
| `frontend/.../assessmentUtils.js`, `AssessmentPage.jsx` | An import Node can load; the exact count on the rejection page |
| `backend/scripts/smoke_live.mjs`, `test_live_tests.mjs` | One-click answers replaced with real attempts. Edited, **not run** |
| `tests/…` (9 files) | New tests, and shared helpers that used to answer with one click |

### 1B files (14)

| File | Why |
|---|---|
| `backend/src/services/personalise/rankTopics.js` (new) and its frontend copy | The one ranking policy |
| `backend/src/services/roadmapService.js` (new) | Sets current levels, adds missing topics, then ranks, then limits |
| `backend/src/controllers/mlController.js` | The student and teacher endpoints share one path |
| `frontend/.../dashboard/upNext.js` (new), `useDashboardData.js`, `SubjectPath.jsx` | Three hand-written orders replaced by the shared policy |
| `frontend/.../monitor/StudentDetailPage.jsx` | The caption described the old order |
| `backend/scripts/sync_task_logic.mjs`, `verify_task_keys.mjs` | Copy the ranking file and check that the copies match |
| `tests/…` (4 files) | New tests and the brief's fixture |

## 2. Test results

Final commits, Node 25.6.1, local MySQL, the disposable `learnifyx_test` database.

| Command | Passed | Failed | Skipped |
|---|---|---|---|
| `npm run test:unit` | 150 | 0 | 0 |
| `npm run test:db` | 8 | 0 | 0 |
| `npm run test:api` | 98 | 0 | 0 |
| `npm run test:live-tests` | 20 | **1** | 0 |
| `npm run test:content` | 539 | 0 | 0 |
| `npm run test:ml` | 25 | 0 | 0 |
| `npm run test:e2e` | 101 | **1** | 0 |

These are the last runs. Earlier ones had more failures, all explained below.

### The failures

| Failure | What I found | On the original commit? |
|---|---|---|
| **Load test:** 30 students at once, 95% of hand-ins within 5 s | Every request succeeded, but hand-ins took 5.4 to 6.5 s | **Yes.** 3 of 3 runs missed it, at 6.0 to 7.5 s |
| **Page overlap:** `/topics/42` at 390 px | The pop-up "Class test scheduled: Week 5 check" covered the page. Another browser test sends it to every matching student. The overlap file alone passes 14 of 14, three times | **Not known.** That file passes alone, but the full suite crashed before settling it |
| **Test process crashes** (came and went) | The test API or the SQL engine process died. The exit code captured for the API was `0xC0000005`, the Node 25 memory fault already in `FINAL_REPORT_3.md`. On the final branch it cost one `db` run and one `e2e` run (14 failures); both passed that point when repeated | **Yes.** 1 of 5 `db` runs, and the full `e2e` run (15 failures) |

The page-overlap clash happened in all three full browser runs on this branch. My six new browser tests change the timing and
may have made it more likely. I left the check alone. **It could fail the GitHub test gate**, so fix it before a deploy (section 5).

### Failing first

| Test | On the old code |
|---|---|
| A1 | "agent_run: a fragment was counted" |
| A2, A3 | Failed because accepted results had no `answered_count` |
| A5 | Six real attempts and a fragment were accepted instead of rejected |
| Live monitor | "the fragment was counted on the teacher's row" |
| At-risk features | A rejected evaluation counted as abandoned (2 instead of 1) |
| Shared rule and bank check | The rule did not exist yet |
| B, the brief's fixture | Order **11, 12, 13, 15**. With `limit=1`, **11**, the unassessed topic |
| B, a real student through the API | Order: unassessed ×3, weak, unassessed, weak, … |
| Ranking unit tests | The shared function did not exist yet |

Not seen failing first: the browser tests, and three checks added after the fix (old accepted evaluations, class tests and knowledge
tracing, timer expiry in the browser). The A6 checks guard behaviour that was meant to stay the same.

## 3. Evidence

| Requirement | Result | Test |
|---|---|---|
| 6 real attempts and a fragment | Rejected at **6/11** on the page, the server and after a reload, for each of the 4 task types and the slider. No XP, badge, streak, mastery or access | `api/fair-start` A1, `e2e/evaluation-attempts` |
| 7 serious wrong answers | Accepted at **7/11** with a score of 0%; lessons open | `api/fair-start` A2 |
| One right SQL answer and one SQL fragment | SQL starts at **70**; untouched topics stay "Not assessed"; result, profile and knowledge agree after a reload | `api/fair-start` A3 |
| Starting levels | **30, 55, 80** for two items; **35, 70** for one | `unit/rules`, `ml/test_knowledge` |
| Hand-in paths | Manual, double submit, late, timer expiry in the browser, and ended by a teacher | `api/fair-start` A5, `e2e/evaluation-attempts`, `live/monitor` |
| Online order | **13, 15, 12, 11**; 14 never appears; `limit=1` gives 13 | `unit/rank-topics` |
| Offline order | **15, 13, 12, 11**; `limit=1` gives 15 | `unit/rank-topics` |
| Student and teacher roadmaps | Identical at limits 1, 2 and 10 | `api/ml` |
| More than 11 topics | With 14 topics, weak ones the model left out still come first | `unit/rank-topics` |
| Dashboard | Opens on a weak topic with the recommender working and with it down | `e2e/roadmap` |
| Topic and class tests | One action still counts; partial marks kept; class tests don't change knowledge | `api/fair-start` A6 |
| Past evaluations | One accepted under the old rule keeps its result, starting level (55) and access | `api/fair-start` A6 |

At-risk training data: the local database and the test database have **0** synthetic students with a `not_accepted` attempt, so the
training features do not change. Nothing was retrained.

## 4. Reader audit

"Safe" means it needed no edit, because a fragment is now stored with no response, correctness, time or date.

| File | What it reads | Status | Proof |
|---|---|---|---|
| `assessmentService.js` result reload | `response IS NOT NULL` | Safe | A1 and A3, after a reload |
| `assessmentService.js` mastery page | `response IS NOT NULL` | Safe | A3, starting level 70 |
| `evaluationStarts.js` | `response` and `is_correct IS NOT NULL` | Safe | A3 |
| `personalise/personaliseService.js` | `response IS NOT NULL` | Safe | A3, lesson profile |
| `ml-service/app/kt/starts.py` | `response` and `is_correct IS NOT NULL` | Safe | A3, knowledge state 70 |
| `ml-service/app/kt/data.py` | `is_correct IS NOT NULL` | Safe | A3; A1 for rejected attempts |
| `ml-service/app/atrisk/features.py`, answer times | `time_taken IS NOT NULL` | Safe | A1 checks the stored time is NULL. The feature itself is not tested with a fragment |
| `ml-service/app/atrisk/features.py`, abandoned | `status = 'abandoned'` | **Changed** | `ml/test_fair_start` |
| `liveTestService.js` `buildCard()` | Its own `isAnswered()` | **Changed** while an evaluation runs | `live/monitor` |
| `liveTestService.js` `reportAnswer()` | An SQL count | **Changed** for evaluations | `live/monitor` |
| `liveTestService.js` audit events | `answers.length` | **Changed** to the graded count | `live/monitor`, for teacher-ended. The two class-test events have no new test |
| `classTestService.js` | `response IS NOT NULL` | Safe, class tests only | `live/class-tests` |
| `scripts/fix_skipped_eval_mastery.mjs`, `list_low_answer_evaluations.sql` | `response IS NOT NULL` | Safe by reading; one-off scripts, not run | None |

## 5. Unverified, risks and differences

### Not verified

- **TiDB** (`--db=tidb`): Docker is not installed on this PC.
- **The live site:** `test:live` and `smoke_live.mjs` were not run, as instructed. The edits to `smoke_live.mjs` are untested.
- **Node 24:** no copy on this PC, so everything ran on Node 25.6.1. Earlier reports were clean on Node 24.
- **A real iPhone.** Slider touch was tested in an emulated phone.

### Risks

1. **More students will be rejected** than before. That is the purpose, but until 1C there is no way in for a true beginner.
2. **Drafts the server never received.** When a teacher ends a test, only answers that reached the server count. Work done offline, or in the
   last 0.7 s before the end, is missed. This was already so.
3. **Closed tabs.** An evaluation whose timer runs out while the tab is closed is handed in only when the student returns. This was already so.
4. **Seed scripts.** `seed_personas.mjs` and `seed_demo_student.mjs` still use one-click wrong answers. Run again, their evaluations may count fewer
   answers or be rejected. I left them alone.
5. **The overlap clash** could block a deploy. The clean fix is to keep that test's student out of the other test's class-test audience.

### Differences from the brief

- **The teacher's roadmap is no longer cached** for a few minutes, so it always matches the student's. If the ML service is asleep, the
  teacher now sees "unavailable" sooner instead of an older list.
- **`SubjectPath.jsx` had a third hand-written order** that the brief did not list. It now uses the shared one.
- **`EvaluationGateCard.jsx` is dead code.** Nothing imports it, so I left it.
- **One bank item has an odd answer key:** slider question 165 has 4.5 ± 0.5 on whole-number steps. Both 4 and 5 are accepted, so students are unaffected.
- **An API call with no `limit`** still returns 5 topics.

## 6. Rollback

Not run. Revert 1B first, then 1A:

```powershell
git revert 67355e8
```

```powershell
git revert 066e9f3
```

Neither commit changes the database schema, so no data needs undoing. Evaluations handed in while 1A was live keep their stored results.

## Next

Review the two commits, then answer the five decisions at the end of `docs/PHASE1C_PROPOSAL.md`.
