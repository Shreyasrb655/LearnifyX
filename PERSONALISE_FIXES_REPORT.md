# Personalise fixes: report (branch personalise-fixes, 21 Dec 2026)

Off master 8ff4602. Nothing pushed, master not moved. DB backup: `C:\Users\Shreyas\learnifyx_db_backup_20261221_182454.sql`.

## Comparison (local, TiDB sql_mode on, 3 throwaway students)

Evaluation: weak 7 answered all wrong (0%), average intro right + SQL 1/2 + normalisation 1/2 (2NF right, 3NF wrong) + agents 1/2 (36%), strong 11/11.

| | Weak (0%) | Average (36%) | Strong (100%) |
|---|---|---|---|
| **SQL knowledge** | 30 Weak | 55 Weak | 80 Strong |
| Approach + reason | Worked examples: "...30 (Weak)... so Steve shows each example in full first" | **Guided worked examples**: "...55 (Weak)... so you've got the basics: Steve starts each example and you finish it" | Problem first ("Steve is your challenger") |
| First lesson step | "Watch me: tuple, attribute, keys", all 4 demo beats | "Start with me: tuple, attribute, keys", 2 beats, then "Steve stops here. You do the next one yourself." + "You've got the basics, so I'll start you off and you finish it." | Mission 1 "Challenge: mark the column that can identify every employee", predict first |
| 3 videos | basic 4:14, 5:44, 6:14 (slow) | intermediate 3:50, 3:57, 7:20 | advanced 13:55, 49:56, 81:16 |
| **Normalization knowledge** | 30 Weak | 55 Weak | 80 Strong |
| Approach | Worked examples (full demo) | Guided worked examples (faded demo) | Problem first |
| First step | "Watch me: first normal form" | "Start with me: first normal form", 1 beat then your turn | "Add the phone and check", predict first |
| 3 videos | basic 12:51, 17:46, 12:44 | intermediate worked examples 4:46, 11:15 + basic 12:44 | advanced 33:35, 43:44, 44:12 |
| **Intro DBMS knowledge** | 35 Weak (one item, wrong) | 70 Developing (one item, right) | 70 Developing (one item, right) |
| Approach | Worked examples, "Watch me: why not just files?" | Discovery ("you explore the scene yourself") | Discovery |
| 3 videos | basic 16:24, 11:49, 12:00 | intermediate 6:49, 14:56, 15:25 | same as average |
| **Today's lesson** | SQL, "Weak · start with the basics" | SQL, "Weak · you've got the basics" | Relational/ER, "15 of 38 similar learners · +4 pts" (Not assessed) |
| **Up next** | Normalization "Weak · start with the basics"; Intro DBMS "Weak · start with the basics"; ER "Not assessed yet" | Normalization "Weak · you've got the basics"; Intro DBMS "Still developing"; ER "Not assessed yet" | Transactions "14 of 38 similar learners · +5 pts"; Intro DBMS "5 of 38 · +5 pts" |

Weak and average now differ on SQL and Normalization in approach, first step, videos, today's lesson reason and roadmap reasons.

Screenshots: `C:\Users\Shreyas\learnifyx_pf_shots\` (`<who>__dashboard_360_light.png`, `<who>__topics_42_360_light.png`, `<who>__topics_42_1280_light.png`, `<who>__dashboard_1280_light.png`, `bubble_*`).

## Fixes

1. **Weak band split** (27aa4ec). Knowledge < 45: worked examples, full demo, shortest single-concept basic videos get a bonus. 45-61: "Guided worked examples" (rule `weak_guided`), a faded variant of worked_example: Steve plays the first half of the demo, then "Your turn"; the skipped beats' scene changes apply on Your turn so the next mission still works. Videos: basic + intermediate, slow / worked-example bonus. The approach selector, video ranker, lesson header, "Why?", today's lesson and roadmap all use the same cut (`KT_GUIDED_FROM = 45`, `weakTier()`); the frontend copy in `topicReason.js` is checked against the server by a unit test. Thresholds unchanged (Weak < 62, Strong >= 80).
2. **Roadmap reasons match the level** (f039428). One reason function for every level: "Not assessed yet", "Weak · start with the basics", "Weak · you've got the basics", "Still developing", "Already strong". The ML reco reasons end with the real level sentence (also "Learners like you have not reached it yet" when no neighbour practised it). ml-service changed too; deploy.ps1 waits until api, ml and web all run the new commit.
3. **One-item topics** (12f6af0, no code change). Intro DBMS, Informed Search and ML each have one evaluation item, and it is a visual item (tap_rows / having_slider). The task engine has solvers only for sql_query, normalise, agent_run and search_order (BFS/DFS/UCS, no A*), so no existing scene can give a second verified item with computed keys. Rule kept: one item right = 70 Developing, wrong = 35 Weak. Viva line: "With one question we only have weak evidence, so a single right answer can't prove Strong; the student proves Strong in the topic test." The 60% acceptance count is `ceil(items x 0.6)` from the served item count.
4. **Submit dialog wording** (12f6af0). Evaluation: "N questions are unanswered. Those topics stay Not assessed." Topic and class tests: "...They count as 0 marks."
5. **Dashboard stuck after the evaluation** (4037e62). Cause: on Render `ML_SERVICE_TIMEOUT_MS` is 30 s but the browser gives up at 25 s and retries with backoff, and the ML service had gone to sleep during the evaluation, so every retry waited again. Fix: student reads wait at most 8 s for ML, then show the stored state with "Updating..."; submitting the evaluation wakes ML; the page re-asks every 10 s (up to 9 times). Test: `tests/unit/ml-wait.test.mjs` against a hung server.
6. **Steve chat** (2bc4ec6). See below.
7. **Steve bubble contrast** (db6184a). The caption bubble measured >= 6.04:1 on all 11 topics at 360 and desktop, light and dark, so the exact live case did not reproduce locally. Two real faults fixed: the gradient had no solid colour under it (if the image is dropped, e.g. a browser dark-mode or forced-colours setting, white text fell on the pale pink page wash), and the "Steve suggests" label kept its dark topic colour on the gradient (1.0-1.4:1). Now a #95209b fallback (7.1:1) and every line inside a bubble takes the bubble's ink. Nudge (dark on amber, 15:1) and plain bubbles checked. Test: `tests/unit/bubble-contrast.test.mjs`.

## Steve's real error

The key works: the model list call returns 200 with 54 generateContent models, and all 4 old names are still listed. The failures were: `gemini-3.6-flash` and `gemini-flash-latest` returned **503 "This model is currently experiencing high demand"**, `gemini-3.7-flash` and `gemini-3.8-flash` hung until the 20 s budget ran out. The flash-lite models answer in under 1 s, but only without `thinkingBudget: 0` (with it they return 400 INVALID_ARGUMENT). **No new key is needed; it was a code change.** Steve now tries 3.6-flash, then 3.5-flash-lite, then flash-lite-latest, then the others; one log line per model with the reason (503 high demand, timeout, 404, 400...) and a summary line. `backend/scripts/check_steve_models.mjs` lists and tries the models without printing the key.

## Decisions for Shreyas

- Topic 46 (Uninformed Search) basics videos include off-topic YouTube cache rows (ids 447-452: SEO, binary search, beam search). Unapprove them in Admin > Videos?
- One-item topics: keep the 70 cap (current), or add a new task kind later for a second item.
- Average SQL guided videos: the catalogue has no slow intermediate SQL video, so the guided student gets normal-pace intermediate ones.

## Checks

- `node tests/run.mjs all`: all 8 suites green (unit 115, db 8, api 90, live 20, content 537, ml 23, e2e 82, gates 7; 679 s; services line coverage 97.2%)
- `node backend/scripts/verify_task_keys.mjs`: 20/20 verified, 0 problems
- `node backend/scripts/tidb_audit.mjs`: 174 files, 0 errors, 0 warnings
- Throwaway students deleted: yes, 4 accounts (2667-2670) through the admin API; 0 pf_* users, 0 approach_choices and 0 kt_state_cache rows left

## Commits

27aa4ec, f039428, 12f6af0, 4037e62, 2bc4ec6, db6184a, plus this report.

## Deploy

From the branch (it runs the tests gate and pushes):

```
git switch personalise-fixes
.\deploy.ps1
```

Render redeploys all three services from the push; the script checks api, ml and web report the new commit.

## Follow-up: mobile overlap + videos 447-452

- The overlap in `average__dashboard_360` / `average__topics_42_360` was partly the full-page screenshot (a fixed bar is painted where the first screen ends). In a real 360 px screen the end of the page already cleared the bar, but the padding was a guessed 88 px and the lesson dock covered the worked-example lines while Steve played them.
- Every bar fixed to the bottom (Steve's phone bar, the lesson dock) now reports its measured height as `--fixed-bottom` (`frontend/src/components/steve/fixedBottom.js`). StudentLayout pads the page by it, and `html { scroll-padding-bottom }` uses it.
- Worked example: as Steve plays each line, the example card scrolls clear of his dock (the whole card when it fits, otherwise the current line).
- New e2e `tests/e2e/overlap.spec.mjs`: 7 student pages at 360 and 390 px check that the padding is at least the bar's height, that nothing fixed covers content at the end of the page, and that the current worked-example line stays above the dock. 14/14 pass.
- Videos 447-452 (topic 46, off-topic YouTube cache rows) were unapproved through the admin API on the local DB. The YouTube refresh never resets `approved`. **On the live site, unapprove them in Admin > Videos**: TiDB has its own cache rows, and their ids may differ. The fallback classifier let "search" match SEO and binary search, so new off-topic rows can still appear. That would be a separate fix.
- Suite after the change: unit, db, api, content, ml, e2e (96/96) and gates are green. In the full run, live failed the 30-student load limit once (submit p95 5420 ms vs 5000 ms) while my dev servers were also running. Run alone, it passed 20/20 (p95 submit 3084 ms). No backend code changed in this follow-up.
