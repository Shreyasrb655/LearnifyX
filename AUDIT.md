# AUDIT (branch logic-fixes, off master a9265f2, 2026-12-11)

Status key: **exists** / **partial** / **missing**. Paths are repo-relative. Nothing was built for this audit.

## How things work now

**Test creation (class tests).** `backend/src/services/classTestService.js` (`pickerOptions`, `pickerQuestions`, `validate`, `createClassTest`). The teacher picks 5-20 *individual questions* from a subject's `assessment_questions` (any qtype, text and visual, `is_evaluation=0`), a duration (2-180 min), a start time, audience (branch+semester) and tab-switch chances. UI: `frontend/src/pages/admin/ClassTestsPage.jsx`. Table `class_tests` (migrations 25, 27). Order is the picked order (not shuffled per student). Routes `backend/src/routes/classTestRoutes.js`.

**Test taking.** Student page `frontend/src/pages/student/ClassTestPage.jsx` → `components/assessment/AssessmentRunner.jsx` → `QuestionRenderer.jsx` (mcq, multi, fill_blank, numeric, code_output, ordering, plus the visual `presentation` kinds drawn by `components/scene/visual/VisualQuestion.jsx`). Attempt start `assessmentService.startClassTestAttempt`. Evaluation uses `components/evaluation/EvaluationRunner.jsx` + `EvalInteractive.jsx`. Steve is correctness-blind via `components/evaluation/coachLines.js` (pure function, tested).

**Grading.** `backend/src/services/grading.js` is pure per-qtype grading (`gradeAnswer`); `assessmentService.gradeAttempt` writes `assessment_answers` (unanswered = 0, `answered` flag via `isAnswered`), `submitAttempt` applies mastery/XP/gate. Class tests return before mastery (no KT, no XP).

**Live monitoring (Socket.IO).** `backend/src/realtime/socket.js` (JWT-authed sockets; rooms `admins`, `attempt:<id>`, `user:<id>`), `services/liveTestService.js` (`buildCard`, `liveCards`, `reportAnswer/Position/Focus/Idle/Away`, `addTime`, `endTest`, `resetWarnings`), tables `test_events`, `test_live_answers` (migration 22). Admin page `frontend/src/pages/admin/LiveTestsPage.jsx`, student hook `components/live/useLiveTest.js`. Cards carry name, test, question index/of, answered, score, connected/focus/idle, tab_switches/max_warnings, alerts, event tail.

**Tab-switch policy (migration 27).** `reportAway` counts away > 2 s per attempt on the server (`assessment_attempts.tab_switches`), warnings 1..N, auto-submit on N+1 (`ended_reason='left_window'`), admin bell notification, "Reset warnings" logged.

**Auth / sessions.** `services/deviceSessionService.js` + `middleware/authenticate.js`: every JWT carries `sid` and `tv`; `user_sessions` (migration 21: device_label from User-Agent, ip, revoked_at) and `users.token_version`. "Log out other devices" exists. Multiple sessions per user are allowed today. UA parsing: `utils/userAgent.js` (label only, no Client Hints).

**Evaluation gate.** `middleware/requireEvaluation.js` (403 `EVALUATION_REQUIRED`), `services/evaluationGate.js`, `users.evaluation_cleared_at` (migrations 23/24). `submitAttempt` marks cleared for *any* submitted evaluation, including timer expiry and admin "End test", with no minimum answered. Evaluation draws 2 questions per topic (`EVAL_PER_TOPIC`), max 24, from `is_evaluation=1`. Skipped topics (0 answered) keep their old mastery rather than writing a 0.

**Time.** `server_time` is returned by class-test and live-test endpoints and the client keeps an offset (`useClassTests.js`, `ClassTestPage.jsx`, `LiveTestsPage.jsx`), so timers are mostly server-driven already.

## Parts 1-3 against the current code

| Item | Status | Notes |
|---|---|---|
| 1.1 shared task component per kind, mobile first | **partial** | Scene components exist (`components/scene/scenes/*`) and `VisualQuestion.jsx` draws 6 simple kinds; no per-kind *task* component with reset, 44px targets audit, or agent-run / search-run / SQL / normalisation task. |
| 1.2 no hints / no reveal / Steve blind | **partial** | Evaluation is correctness-blind (`coachLines.js`). Class-test and topic visual tests still show `SteveHintButton` paths; to verify and gate. No per-task Reset. |
| 1.3 self-contained prompts | **partial** | 4 visual prompts say "same tree / same crowd / same test / same confusion matrix" (ids 180, 192, 195, 198); 2 text prompts start lower-case (6, 89). |
| 1.4 solver-computed keys + `verify_task_keys.mjs` | **missing** | Keys are hand-authored JSON (`backend/scripts/content/*_scene.json`). The scene logic files can serve as solver bases (`AgentWorldScene.logic.js`, `SearchRunScene.logic.js`, `searchGraph.js`, `Nf*.logic.js`). |
| 1.5 step-wise deterministic grading, rubric, trace view | **missing** | Grader is per-question; visual multi-step has partial credit only for multi/ordering. No trace stored or shown. |
| 1.6 pick topics + count; verified bank; shuffle per student | **missing** | Teacher picks individual questions today. |
| 1.7 evaluation = 2 interactive tasks for the 4 topics; others scene-only | **missing** | See PART0_REPORT 0.3. |
| 2.1 answered = real action | **partial** | `isAnswered` = non-blank response; a default slider/count value or pre-filled state can count. |
| 2.2 60% acceptance rule | **missing** | Any submit clears the gate; 0 answered still gives XP/badge/streak and clears. |
| 2.3 "Not assessed" | **partial** | Knowledge UI shows "—" for `unassessed` (`KnowledgeState.jsx`); the number can still show elsewhere; approach selector reason not checked. |
| 2.4 "Knowledge 11 · Weak" + info tip | **missing** | `fmtKnowledge` shows a bare number. |
| 2.5 dashboard "Every topic is strong" | **partial** | Strings in `PathDashboard.jsx:80`, `TodayDashboard.jsx:108`, `EvaluationGateCard.jsx:119`; the conditions need checking for new students with an empty roadmap. |
| 2.6 "Not attempted · 0/M", answered separate from score | **partial** | `answered_count` is returned for class tests; no "Not attempted" state; teacher monitor shows answered. |
| 2.7 list of students with <60% accepted evals | **missing** | Query only, no re-gating without your yes. |
| 3.1 live monitor fields | **partial** | Has name, status-ish (connected/in_progress/submitted), question n/of, answered, tab switches, last event. Missing: device ("Android · Chrome"), explicit online/disconnected/submitted header counts, last activity column, presence cleanup rule. |
| 3.2 single-device lock | **missing** | Only per-login session rows; no device ID, cookie, registered device, refusal, teacher reset, admin toggle. `cookie-parser` is not used. |
| 3.3 tab switching | **exists** | Re-verify in FINAL VERIFY (name in alert, count in row, 2 warnings, 3rd submits, phone + desktop). |
| 3.4 teacher → student messages | **missing** | No table, socket event or UI. |
| 3.5 live tests fail to open | **partial** | The bound-`INTERVAL` bug was fixed in class-fix Part 1 (8afd182, on master). Not done: IST display/UTC check with a test 2 min ahead, "Waking the server..." retry with backoff, socket re-join on reconnect, `tidb_audit.mjs` re-run. |

## Reuse, don't rebuild

Keep: class_tests/attempt flow, socket rooms, cards, tab policy, notifications, gate, grader, scene logic files. New: task engine, solvers, evidence/acceptance rule, device lock, messages.
