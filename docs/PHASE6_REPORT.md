# Phase 6: the combined version

**This is the state of `b8d9e39`.** The corrections after it, among them the id that replaced `resend`, are in `PHASE6_FINAL_CORRECTIONS.md` and `PHASE7_FINAL_VERIFICATION.md`.

Branch `phase6-release`: `db913e7` (Phase 4) with `2182e98` (the live hotfix) merged in. Results per case: `PHASE7_RELEASE_CHECK.md`. Nothing here is live, and nothing was done on the live site or its database.

Unchanged: the 60% rule, scoring, SQL grading and retry, eligibility, rewards, the database (no migration), lesson texts and looks.
Changed in the API, both approved by Shreyas on 27 December: a lesson step may carry `resend` (fault 1), and two replies leave out a class test's score until its results open (fault 2).

## Steps 1 to 3

1. **Merge.** Six conflicts, the Phase 4 side kept in each. Afterwards `git diff db913e7 HEAD` was empty.
2. **Tests that were there.** Every case of the plan that already had a test was read and matched. All cover their case (`next-idea`, `early-moves`, `bcnf`, `concept-help`, `scene`, `reachable`, `scene-progress`, `lost-reply`, `reconnect`, `one-page`, `stale-page`, `hand-in-order`).
3. **Tests added.**

| File | Tests | What |
|---|---|---|
| `tests/e2e/release-journey.spec.mjs` | 4 (also WebKit) | A new student from sign-up on, in four ways |
| `tests/e2e/release-recovery.spec.mjs` | 20 (10 also in WebKit) | Lost steps and replies, two students on one computer, no chat, voice or ML service, class test before its results open |
| `tests/e2e/release-controls.spec.mjs` | 25 | Double taps, reduced motion, keyboard only, a chapter change during a run, a tap between two scenes |
| `tests/live/class-test-score.test.mjs` | 4 | Nothing tells a class test's score early |
| `tests/api/resend-step.test.mjs` | 6 | The server and a step that is sent again |
| `tests/unit/step-queue`, `routing-borders`, `lesson-inventory` | 12, 6, 5 | The queue of steps; 44, 45, 61, 62, 79, 80; every chapter, scene and mini-lesson can be reached |
| `tests/lessons/all-lessons.spec.mjs` | 55 | Every lesson played to its end: `node tests/run.mjs lessons`, not in the GitHub run |

## Step 4: faults

All four are in the code of `2182e98`, so also on the live site. They were reproduced on the test copy only.

### 1. FIXED: a lesson step whose save fails was never sent again

- **Live:** SQL lesson, Discovery. Connection off, tap an employee row, connection on, do the next step. The page counts both steps, the server has only the second.
- **Fix, page:** `frontend/src/services/stepQueue.js`. A finished step waits in localStorage until the server has answered. One queue per student, no login in it, at most 50 steps and 7 days, oldest first, one tab at a time. `api.js` is unchanged.
- **Fix, server:** only a step with `resend: true` is looked for first, in one transaction with the student's row locked. If it is there, nothing is added.
- **Known limits:** a late step gets the time it arrived. Misconception events and "abandoned" steps can still be lost the same way. If a first request arrives after its own repeat, there are two rows.

### 2. FIXED: a class test's score could be read before its results open

- **Live:** hand in a class test early and look at the reply to `submit` in the browser's Network tab, or at `GET /api/assessments/<attempt>`. No page showed it.
- **Fix:** `assessmentController.js`, on a copy, after the teacher's view was told. Until the results open, both replies hold only `attempt_id`, `kind`, `class_test_id`, `total_questions`, `answered_count` (hand-in only, as before) and `late`. The saved score, the events, the teacher's view and the student's own result page are untouched.
- **Nothing else tells it:** two students, one with everything right and one with everything wrong. Until the results open, 35 addresses, what Steve is told and every socket message are the same for both. Invitations to class tests are left out of the comparison: the clock sends them, and they hold no result.
- **Tests that read the score from these replies** now read the same number from the teacher's results or, after the test, from the student's own: `class-tests`, `monitor`, `load`, `ml`, `fair-start`, `grading-scores`, `one-fact`, `lost-reply`. No expected number was changed and no check removed.

### 3. FIXED: a tap in the moment between two scenes

- **Live:** SQL, Recap and drill, tap an employee row again and again while the first part ends. On a slow phone the console says "tappedRows is not iterable". The student loses nothing.
- **Fix:** `SceneLesson.jsx` ignores a move that belongs to another scene.

### 4. FIXED: an old lesson tab worked for the wrong student

- **Live:** A's lesson is open. In a second tab A signs out and B signs in. What is done in the first tab is saved for B.
- **Fix:** a lesson tab belongs to the student who opened it. With somebody else signed in it sends no mistake, no "abandoned" step (also when it is closed), no start and no change of approach. A finished step waits for its own student. The lesson itself goes on, as it does without a connection.
- **Not part of it:** the old tab still reads with the new login, so "What to do next" there is B's. Answers to videos and Steve's chat also use the new login. A reload makes it B's tab.

## Other changes

- `.github/workflows/tests.yml` allows 90 minutes instead of 60. The last rounds took 39 to 52, and the new tests add about 15.
- The lesson player from the starter was corrected: it no longer waits for ever for a button that is gone, it undoes its own wrong moves, and it has 10 minutes per lesson. An unfinished lesson is always a FAIL.

## The first GitHub run

Commit `320bcdb`: one test failed, the same one in both rounds, all others passed.

- **What happened:** the test puts 11 answers into the page and loads it again, so the page saves all 11 in the same moment. On TiDB these saves held each other up for 9 to 10 seconds, and the hand-in waited for them. The badge pop-up then came after the test had stopped looking for it (6 seconds), and it covered the button the test wanted to press.
- **Fix, in the test only:** it waits for the reply to the hand-in, then closes the pop-ups. With a reply that is 8 seconds late, the old test fails on the laptop in the same way and the new one passes.
- **For students:** nothing is lost, and it is not new. A student who answers many questions without a connection can wait about 10 seconds for the result after coming back. Not changed here.

## The second GitHub run

Commit `22184bb`: round 2 passed. In round 1 one test failed, all others passed: `release-recovery`, "two tabs come back online together", WebKit.

- **What happened:** a finished step was sent twice, once by each tab. The second time it carried `resend`, so the server added nothing: one row for each step, as it should be.
- **Cause, in the queue of steps (fault 1, not live):** the first tab removes a step that has arrived and lets the second tab in. In WebKit the second tab may still see the removed step for a moment. Measured on the laptop: in 5 of 100 such changes, for up to 30 ms.
- **Fix:** `stepQueue.js`. A tab that finds a step which another tab may have sent waits half a second and looks again. The lesson does not wait for this. A step that is sent for the first time goes out at once, as before.
- **Tests:** a new unit test failed before the fix and passes now; the test that failed on GitHub is unchanged. The queue in two real WebKit tabs, 3600 steps each: before the fix 5 were sent twice, after it none. All arrived in both.

## Which lessons were played when

- **Before the two last changes** (faults 2 and 4), with faults 1 and 3 fixed: all 55 at 1366 px, 55 passed; 21 of 35 at 390 px, 21 passed, 14 NOT RUN.
- **After them:** SQL and Normalization, Discovery and Worked example, at 1366 px, 4 of 4 passed. All others NOT RUN again, to be ready by 21:00.
