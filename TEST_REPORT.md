# Test pass: master @ ae36a3c (2026-10-29)

Scope: the full app after KT (#6), the admin monitoring hub, at-risk (#4), feature selection (#8) and KNN recommendations (#14).
Rules followed: nothing pushed, no code fixed. The only commit is this report.

**Result: no P0s. 3 P1s and 10 P2s, listed at the end.** Every critical path works end to end. The P1s are about behaviour: the at-risk model flags brand-new students as high risk, the knowledge-over-time chart is empty on a student's first day, and the KT knowledge counts evaluation answers.

## Setup

| Item | Status | Notes |
|---|---|---|
| ml-service :8000 `/health` | **Not running** | Nothing was listening on :8000, :5000 or :5173 when the pass started. Only an older at-risk test stack (:8001 / :5004 / :5177) from another session was up. |
| Test servers used | OK | I started fresh copies on spare ports: ML :8003 and API :5006 (new launch.json configs `ml-test`, `backend-test`, `frontend-test`). The app's 5-preview cap blocked a frontend dev server, so the UI ran from a scratch `vite build` (pointed at :5006) served to headless Chrome by request interception. |
| ML health on :8003 | OK | `{"status":"ok","database":{"ok":true,"students":202,"synthetic_students":200}}` |
| `app.reco.evaluate` run | OK | `ml-service/models/reco_report.json` exists (trained 2026-10-29 14:22 UTC) and `/reco/metrics` serves it. |
| ADMIN account | **Missing** | The DB has 0 ADMIN users. I didn't create one. Admin checks used a signed ADMIN JWT (the backend trusts the token's role), and `/auth/me` was stubbed in the browser. Real admin login was not tested. |
| Frontend build / lint | OK | `vite build` passes. oxlint reports 0 errors and 58 warnings, the same count as before. |

## Results by area

### A. Scripted checks (`suite.mjs`): 146 checks, 145 pass

The one other failure was an error in my test's expectation, not in the app. The "one wrong answer" topic test scored 86.67% instead of 80% because a reversed 3-item ordering correctly earns 1/3 partial credit.

| Area | Result | Details |
|---|---|---|
| Auth boundaries | **PASS** (55/55) | Student token on every admin ML or monitor route gets 403, including `POST /atrisk/train`. Admin gets 200 on all 12 admin routes. No token gets 401 everywhere. A student gets 200 on their own `/kt/me/state`, `/kt/me/trajectory` and `/reco/me`. A student reading another student's `/reco/student/{id}`, `/kt/students/{id}/state` or `/trajectory` gets 403. A garbage token, a token signed with the wrong secret and an expired token all get 401. Another student reading my attempt gets 404. Note: an admin gets 403 on the `/me` routes because they are STUDENT-only (by design). |
| #6 KT | **PASS** | State shape is valid: knowledge is 0-100, levels are an enum, bands match <62 / ≥80, and topics are sorted weakest first. Trajectory has `times` and per-topic `values` of equal length. `/kt/metrics` reports AUC 0.736. A cold-start student shows 11/11 unassessed with 0 answers and null overall. Unknown id gives 404, non-numeric id gives 400. *Route names are `/kt/students/{id}/state` and `/trajectory`, not `/kt/student/{id}`.* |
| #4 at-risk | **PASS with 1 behaviour FAIL** | Metrics include RF/KNN/SVM with F1 and AUC plus the early-warning block. The cohort is sorted by probability, and every row has level (low / elevated / high), probability and top_factors. Real students have `label: null` (no ground truth); synthetic ones carry the sim label. Detail for real student 94 is a prediction with label null. `include_synthetic=0` works. Unknown id gives 404. **FAIL: a brand-new student with zero activity is predicted High (p = 0.96). See P1-1.** |
| #8 feature selection | **PASS** | `/atrisk/metrics` has a `selection` block (methods, combination, adaptive_k, selected, ranking, payoff). 6/15 features are selected: kt_knowledge, engagement, weak_topics, tests, sessions, trend. |
| #14 reco | **PASS** | `/reco/student/1716` returns status ok with 5 recommendations ranked 1..n, sorted by score, each with a reason ("Learners like you improved most here: 5 of your 8 most similar learners…"). `limit=2` works. A student with fewer than 10 answers gets `status: no_profile` and empty recommendations, and the UI falls back to the diagnostic roadmap (verified in the browser). Unknown id gives 404. |
| ML service down | **PASS** | I stopped :8003. ML routes return 503 `{"success":false,"message":"The ML service is not reachable…"}` in about 60 ms. `/admin/monitor/cohort` still returns 200 with ML fields nulled. Student dashboard: the roadmap falls back to the diagnostic order. Progress Report: shows "Your knowledge report is temporarily unavailable" with a Try Again button. No crash. |
| Data integrity | **PASS** | 200 synthetic users and 200 sim_labels rows. Content: 432 subjects, 48 topics, 148 questions (22 evaluation), 43 resources. Every ISE sem-4 topic has 2 evaluation and 6 topic-test questions. No orphan rows. Across all 3,151 attempts in the DB, no evaluation question was ever served in a topic test and no evaluation ever served a topic-test question. A new student's evaluation scored 100% and set `evaluation_score = 100` on 11 topics, while `mastery_score` stayed 0 and `state` stayed unassessed. The next topic test raised mastery from 0 to 86.67 (strong). Resubmitting gives 409, and an unknown topic gives 404. |
| Grading | **PASS** | For one real question of each type (mcq, multi, fill_blank, numeric, code_output, ordering), the right answer is correct and wrong or blank answers are incorrect. Edge cases pass: case and whitespace in fill_blank and mcq, multi order and partial credit, numeric tolerance, code CRLF and trailing spaces, ordering partial credit. Served questions never include `correct` or `explanation`. |
| Signup API | **PASS** | Password rules are enforced (short, no uppercase, no digit, no special character). Missing USN, an invalid branch, and a cycle on sem 4 all give 400. Duplicate email is rejected. Wrong password gives 401. |
| Hints | **PASS** | A hint on an evaluation question gives 403 "Hints are off during the evaluation". A hint on a topic-test question gives 200 in about 9.5 s and does not contain the answer. |
| Rewards API | **PASS** | `/rewards` returns level, XP, quests, badges and skins. A locked skin gives 403 "Ember unlocks at 1750 XP". |
| Forgot password API | **PASS** | An unknown email gets the generic 200 (no account enumeration). Verifying a live token gives 200 and a bogus token gives 400. A weak new password gives 400. |

### B. Browser smoke (headless Chrome, screenshots in the scratchpad `shots/` folder)

| Path | Result | Evidence |
|---|---|---|
| Signup → subjects confirmation | **PASS** | A weak password keeps you on step 1 (B01). Step 2 lists the DBMS and AI subjects (B02). Step 3 says "You're in!" and offers "Start your evaluation" (B03). |
| Evaluation | **PASS** | 22 questions of mixed types (mcq, multi, fill_blank, numeric, ordering). **No hint button.** Results show the diagnostic wording and weak / developing / strong buckets, and the "First Steps" badge modal appears (B04–B06). |
| Roadmap + #14 recommendations | **PASS** | With 22 answers (≥10), the roadmap is KNN-ranked with reasons ("based on the 5 learners most like you", B07). |
| Topic page + Steve chat | **PASS** | The lesson renders. Clicking Steve's body opens the chat, and the reply is grounded ("I answer from this lesson… relational model and ER modelling"), but took about 39 s (B08, B09). |
| Topic test | **PASS** | The hint button works on a topic test (B10). Submitting shows score and XP (B12). A good test triggers a **Level 2 level-up modal with confetti** (B24). |
| Progress Report | **PASS with P1** | Overall knowledge, topics at a glance, topics to strengthen (<62, weakest first) and all topics are shown. **The knowledge-over-time chart is empty on day one** (B13, P1-2). |
| Steve | **PASS** | Roams on his own (6 distinct positions in 30 s, B21). The Byte skin swaps the character and the name stays "Steve" (B22, reverted afterwards). Reacts to a bad test ("Not this time, but now we know what to practise…", B23) and a good one ("Test done! Nice work." then "Level 2! You're climbing fast.", B24). |
| Rewards / Profile | **PASS** | Level, XP, quests, badges, skins (locked ones disabled with the unlock level) and "Retake evaluation" are shown (B14). Level-up was verified (B24). |
| Forgot password, full cycle | **PASS** | Request screen says "Check your email…" (B17). The reset form works (B18, B19). The token is consumed and a reused link shows "invalid or has expired" (B20). The old password then fails and the new one works. *The token was inserted directly in the DB rather than emailed, because SMTP is configured and would have sent a real email to a fake address.* |
| Admin hub: Overview | **PASS** | KPIs, hardest topics, at-risk tile (90, 69 high), knowledge distribution, and a needs-attention list with factors (B30). |
| Admin hub: Students | **PASS** | Sort by risk works both ways. The weak level filter works. The synthetic toggle drops 25 rows to the 5 real students. Search by USN finds exactly one student (B31–B34). |
| Admin hub: student detail | **PASS** | Knowledge state, trajectory, at-risk factors and recommendations all render for 1716 (B35). |
| Admin hub: Models | **PASS** | KT, at-risk, feature selection and recommender blocks all render with metrics, each with a limitations / "reading these numbers honestly" box (B37). |
| Edge: logout | **PASS** | Sign Out clears the token, and /dashboard then redirects to /login. Logging back in through the form works. |
| Edge: student on admin URLs | **PASS** | /admin, /admin/monitor, /admin/monitor/students/1716 and /admin/monitor/models all show "Access Denied – requires ADMIN" (B15), and the API returns 403. |

## Bug list

### P0: broken / crash
None.

### P1: wrong behaviour

1. **The at-risk model flags new and lightly-used real students as High risk.** A brand-new student with zero activity gets p = 0.96 (High). The test student who scored 100% on the evaluation and 87% on a topic test gets High at 77%, even though KT rates them 83/Strong. All 5 real students in the DB are High, which pushes the hub's at-risk tile to 90 when the synthetic labels say 84. Likely cause: the model was trained on 35-day synthetic histories, so a missing history (0 tests, 0 sessions, 0 engagement, null KT) reads as maximum risk. A minimum-tenure or minimum-activity guard (for example "not enough data yet" before N days or answers) would fix it. Evidence: `/ml/atrisk/students/94` and the Students table in B33.
2. **"Your knowledge over time" is empty on a student's first day.** The trajectory for a student whose answers all fall on the current day has a single non-null point (`overall: [null, null, null, 15.2]`, times `06:00, 12:00, 18:00, 20:32`), so the line chart draws nothing, not even a dot. Every new student sees an empty chart until a second day of activity. Evidence: B13, `/kt/me/trajectory` for the UI journey student.
3. **KT knowledge counts evaluation answers, so the Progress Report inflates after the evaluation alone.** After a 100% evaluation and no topic tests, `/kt/me/state` shows 11/11 Strong with overall 84, while `topic_mastery` correctly says unassessed. The project rule is that evaluation never moves mastery, because inflated scores after the diagnostic misled students. KT is a separate measure and may count the evaluation on purpose, but the student-facing Progress Report and the admin hub now show the same inflation through KT. The at-risk `kt_knowledge` feature inherits it too. **This needs your decision: intended or not?**

### P2: cosmetic / minor

4. The dashboard shows two recommendation lists with different orders: the KNN "personalized roadmap" and the older "Recommended For You" card below it (B07). This is confusing. Consider hiding the old card when KNN recommendations are available.
5. The dashboard's "Average Score" and "Quiz Score Trends" include the evaluation (93% = mean of the 100% evaluation and the 87% topic test), but "Overall Progress" excludes it. The two measures disagree (B00, B07).
6. The admin Students risk filter offers Any / At risk / High / Low, with no **Elevated** option. Elevated students can only be found through "At risk (any)".
7. Steve can sit on top of page content. On the dashboard he covered the text of roadmap row 5 (B07), even though wandering is meant to prefer gutters.
8. Steve is slow: a chat reply took 33 to 39 s and a hint about 9.5 s (Gemini). There is a loading state, but no timeout message.
9. The ML-down 503 message includes the developer start command (`cd ml-service; .venv\Scripts\python -m uvicorn …`) and goes to student clients too. The UI doesn't show it (it shows a friendly message), but it's visible in the network tab.
10. `POST /steve/hint` accepts any active non-evaluation `question_id`. It doesn't check that the question is in the student's in-progress topic test, so hints can be requested on any topic-test question outside a test.
11. Dates are serialized in UTC from DATE columns: `last_active_date` for 2026-10-29 (IST) comes back as `2026-10-28T18:30:00.000Z`. The UI looked right, but any client that reads the date part of that string gets the day before.
12. Only 1 "Limitations" heading appears on the Models page (KT). The at-risk block uses "Reading these numbers honestly" and the recommender has an unlabeled list. The content is there, but the naming isn't consistent.
13. The frontend bundle is a single 1.15 MB chunk (vite warns about chunks over 500 kB). There are 58 oxlint warnings, including a real one: `AdminTopicsPage.jsx:16` reads `fetchData` before it is initialised.

## Test data left behind

- Test students created through register: 1905 and 1906 ("Test Pass", `testpass…@test.local`) and 1907 ("Ui Journey", `uijourney…@test.local`), with their attempts, mastery and rewards rows. They show up as 3 of the 5 "real" students in the hub. One unused password-reset row for 1906 expires 30 minutes after the run.
- Synthetic 1850's skin was switched to Byte and set back to default.
- `.claude/launch.json` gained `ml-test` (:8003), `backend-test` (:5006) and `frontend-test` (:5179). The file is untracked.
- Test scripts are in `backend/node_modules/.cache/kt/testpass/` (gitignored): `suite.mjs` for the API, plus `journey.mjs`, `reset.mjs`, `steve*.mjs`, `admin.mjs` and `mldown.mjs` for the UI.
