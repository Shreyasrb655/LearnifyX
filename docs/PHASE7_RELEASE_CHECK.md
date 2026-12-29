# Phase 7: release check

**This is the state of `b8d9e39`.** The corrections after it, among them the id that replaced `resend`, are in `PHASE6_FINAL_CORRECTIONS.md` and `PHASE7_FINAL_VERIFICATION.md`.

Branch `phase6-release`. **L** = this laptop (Windows, Node 24, MariaDB, Chromium). **W** = this laptop, WebKit with an iPhone's screen. **G** = GitHub (Linux, TiDB, Chromium and WebKit, two rounds, on the pushed commit): its result is on the run page and in the thread, because this file is part of the commit it tests.

On 27 December in the evening two last fixes went in: a class test's score stays hidden, and an old lesson tab sends nothing for another student. After them only the tests they touch were run again, to be ready by 21:00. Every other row is **NOT RUN** on the final code, with its last result before the two fixes. The full suite on GitHub runs all of them except the lessons.

After the second GitHub run the queue of steps got one more small fix (see `PHASE6_REPORT.md`, "The second GitHub run"). After it these were run again on the laptop: `step-queue`, `resend-step`, all of `release-recovery` (L, W), all unit tests, build and lint. Nothing else in the app was changed.

## On the final code

| Case | Env. | Expected | Result | Test |
|---|---|---|---|---|
| Class test handed in early: the reply, a second hand-in, the stored attempt | L | No score; the teacher has it at the same moment; the student gets it when the results open | PASS | `class-test-score`, `release-recovery` |
| Everything else a student can read, Steve, the bell, the socket | L | The same after a right test as after a wrong one | PASS | `class-test-score` |
| Class test: dashboard, next idea, links | L | Nothing changes before the results open; afterwards 67% and the join idea | PASS | `release-recovery` |
| B signs in in a second tab, then in A's old tab a mistake, a finished step, and the tab is closed | L, W | B has nothing new; A's step arrives once when A signs in again | PASS | `release-recovery` |
| The same old tab: exam revision, another approach | L, W | No start and no change for B; A's lesson goes on | PASS | `release-recovery` |
| Lesson step without a connection, reply lost, played twice, two tabs, A and B on one computer, "What to do next" afterwards | L, W | Each step once and in order; a replay counts; nothing of A's for B | PASS | `release-recovery`, `step-queue`, `resend-step` |
| Steve's chat answers 503; no voice; ML service off; deep links before the evaluation | L | The lesson goes on; the evaluation stays first | PASS | `release-recovery` |
| Hand-in with a lost reply: evaluation, topic test, class test | L | One saved result | PASS (2) | `lost-reply` |
| Knowledge none, 44, 45, 61, 62, 79, 80 | L | The way of teaching in `profileRules.js` | PASS | `routing-borders` |
| Every chapter, scene and mini-lesson reachable | L | Nothing unreachable | PASS | `lesson-inventory` |
| Class tests, live monitor, 30 students at once | L | As before, with the score from the teacher's view | PASS | `class-tests`, `monitor`, `load` |
| Scores and grading, one fact on every page, assessment, fair start, semester change | L | As before | PASS | `grading-scores`, `one-fact`, `assessment`, `fair-start`, `ml` |
| All unit tests, 378 | L | | PASS (1) | |
| Production build, lint | L | No error | PASS, only the warnings from before | |
| Normalization and SQL played to the end, Discovery and Worked example, 1366 px | L | The end is reached, XP and concepts once, nothing in the console | PASS, 4 of 4 (3) | `all-lessons` |

(1) With `node tests/run.mjs unit`, one file at a time, as on GitHub. Started all in parallel, the speed test in `answer-limits` was over its 250 ms twice (338 and 277 ms). The grader it measures is not changed on this branch.
(2) The class test case first read its score from the student's reply. It now reads the same number from the teacher's results.
(3) Normalization, Discovery was then played once more, with a new exact check: no step is saved twice for one time played. PASS. The other three were played before that check was written.

## On GitHub, commit `320bcdb` ([run](https://github.com/Shreyasrb655/LearnifyX/actions/runs/52126312329))

| Suite | Round 1 | Round 2 |
|---|---|---|
| unit 377, db 238, api 135, live 63, content 650, ml 28, gates 7 | PASS | PASS |
| Browser, 381 | **FAIL**, 380 passed | **FAIL**, 380 passed |

The one that failed, in both rounds: `release-journey`, "one mistake", Chromium. The fault was in the test (see `PHASE6_REPORT.md`, "The first GitHub run"). The next commit, `22184bb`, corrects this test and changes nothing in the app.

## On GitHub, commit `22184bb` ([run](https://github.com/Shreyasrb655/LearnifyX/actions/runs/52136527996))

| Suite | Round 1 | Round 2 |
|---|---|---|
| unit 377, db 238, api 135, live 63, content 650, ml 28, gates 7 | PASS | PASS |
| Browser, 381 | **FAIL**, 380 passed | PASS |

The one that failed: `release-recovery`, "two tabs come back online together", WebKit. This was a real, small fault in the new queue of steps (see `PHASE6_REPORT.md`, "The second GitHub run"). The next commit fixes it. Its two rounds are on its own run page.

## Not run again on the laptop on the final code

| Case | Result | Last result, before the two fixes |
|---|---|---|
| New student from sign-up on, in four ways (`release-journey`) | NOT RUN: time; GitHub runs it | PASS, L and W |
| Double taps, reduced motion, keyboard only, chapter change, a tap between two scenes, at 390 and 1366 px (`release-controls`) | NOT RUN: time; GitHub runs it | PASS, L, before the queue of steps; at 1366 px all but the chapter change also before the fix of fault 3 |
| `next-idea`, `concept-help`, `early-moves`, `bcnf`, `phase3-teaching` | NOT RUN: time; GitHub runs them | PASS, 50 of 50, L, before the queue of steps |
| Lessons and tasks (content), 650 | NOT RUN: time; GitHub runs them | Not run on the laptop on this branch |
| All other API, database, live, ML and browser tests | NOT RUN: they run on GitHub | |
| All 55 lessons at 1366 px | NOT RUN: Shreyas asked for four only | PASS, 55 of 55 at the first try |
| 35 lessons at 390 px (seven topics) | NOT RUN: as above | 21 of 21 PASS, then stopped on request; 14 not played |

**The 14 not played at 390 px in that run:** ER (Story, Recap and drill), SQL (Discovery, Worked example), Normalization (Problem first, Story, Recap and drill), Agents (all but Recap and drill), Machine learning (Problem first, Story, Recap and drill). In an earlier run, before the queue of steps, all 35 reached the end; one only after a correction of the test player.

## Never run

| Case | Result |
|---|---|
| The lessons in WebKit or on GitHub | NOT RUN: too long for a round |
| `release-controls` and the rest of `release-recovery` in WebKit | NOT RUN: Chromium only |
| A real phone, Firefox | NOT RUN: not available here |
| The live site and its database, loading the 11 content files | NOT RUN: after the demonstration, by Shreyas |

BLOCKED: nothing.
