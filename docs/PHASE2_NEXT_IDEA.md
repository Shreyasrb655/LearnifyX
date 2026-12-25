# Before the faculty demonstration: what to do next, and what a visitor would trip over

From: Claude (reviewer), 25 December 2026. For: Claude Code. Patch: `docs/PHASE2_NEXT_IDEA.patch`, made and tested by me on top of
`64b3189` (replaced at 16:00; the version from 14:36 does not apply any more). Commit this `.md`, not the patch.

**Branch:** `phase2-next-idea`, created from the Phase 1C commit that GPT approved. Not on the 1C branch: that one is being reviewed.

## 1. Why this and not all of phases 2 to 7

GPT's brief (`LearnifyX_Claude_Phases_2-7.pdf`) asks for more than fits before the demonstration. I checked what exists first:

| Brief | In the app today |
|---|---|
| 11 topics, 26 scenes, guided / discovery / problem-first | All there: 36 chapters, 5 approaches, mini-lessons for 22 misconceptions |
| Resume, targeted feedback, saved steps | There |
| Evidence for each **concept**, and a next task that follows from it | **Missing.** The app knew the topic's score, not that joins went wrong and filtering went right |
| An **independent check** at the end | Only 4 of 11 topics have a topic test. The other 7 ended with nothing |
| A learner's place kept apart from another's | **Broken** (B below) |

This patch closes those three with what is stored already. **No migration, no new dependency, no scoring change.**

## 2. What the patch does

**"What to do next."** An idea is a chapter of the lesson ("Joins", "Locks and 2PL"). Each task of the bank checks one idea (`TASK_IDEA`).
`conceptRules.js` is pure and holds the whole rule:

- shown: the newest check was right · needs work: it was not · practised: worked on since, not checked · new: nothing yet
- next = first idea that needs work, else the first new one, else check, else done
- not answered and "I don't know this yet" are not wrong answers; an SQL result says nothing about an AI topic
- read only: scores, mastery and the knowledge estimate are not touched

`GET /api/personalise/topics/:id/next` gives it. It is shown after a topic test, at the end of a lesson, and as one line on today's lesson.
The button opens the lesson at that chapter (`?chapter=ch-join`). Two students with the same score and opposite mistakes get different lessons.

**"Check yourself"** (`?check=1`) for topics without a topic test: the drill questions the recap has already, one step for each idea, on the
live scene, without help. Not for marks. A miss is explained and asked again, but it counts as "needs work".

## 3. Bugs fixed on the way

I played all 11 topics from start to finish in a browser, in all five approaches.

| | What happened | Now |
|---|---|---|
| A | Worked example: "Next step" on the last step stopped everything. "Your turn" never came. This is the lesson beginners get | it comes at once, and no step of the scene is lost by skipping |
| B | Lesson progress was kept per browser. A second student on the same computer got the first one's place and XP | kept per student |
| C | 7 topics said "the topic test checks it for real" or offered a test that does not exist | "Check yourself"; a test link only where there is a test (also after the evaluation and in the card view) |
| D | "Replay" and "Run the drill again" played only the first chapter; the rest counted as done | everything is played again |
| E | Something done in the first third of a second of a mission was counted for the one before it | counted for the right one |
| F | A mini-lesson in the middle of a drill forgot the misses before it | they count |
| G | "Take your evaluation" on the dashboard at 1366 px: one word on each line | normal width |

Lesson places saved in a browser before this are not taken over (nobody can tell whose they are). What the server saved is untouched.

## 4. What to do

1. `git switch -c phase2-next-idea <approved 1C commit>`, then `git apply --3way docs/PHASE2_NEXT_IDEA.patch`.
2. Review every line. Look hardest at `conceptRules.js`, `buildCheck`, `enterChapter` with `fresh`, and the mission clock in `SceneLesson.jsx`.
3. Run the tests this touches (`next-idea` in unit, db and e2e; `approach.test.mjs`; `roadmap`, `dashboard-wait`, `beginner-journey`).
4. Commit in small steps and **push at once. GitHub's two rounds and the full run on this computer go at the same time**, not one after the
   other. Give Shreyas the commit as soon as it is pushed, so GPT can begin.
5. While they run, write `docs/PHASE2_NEXT_IDEA_REPORT.md`, short: what you corrected, results, what is left. Push it with the next
   correction, or at the end; a commit that changes only this file needs no new run (`[skip ci]` in its message).

## 5. What I ran

| | Result |
|---|---|
| All 11 topics played to the end in the browser, 5 approaches and "Check yourself" | 66 of 66: every mission saved, no error on any page |
| Unit, content, database, API, live | 301, 575, 154, 129 and 27, all pass |
| Browser | 248 of 251; the other 3 need YouTube, which is blocked here |
| 6 rules of `conceptRules.js` broken on purpose | a test fails every time |

Tests that changed: `roadmap.spec.mjs` and `dashboard-wait.spec.mjs` compared the whole link of "Start lesson", which now also names the
chapter. They compare the topic (`todaysTopic` in `lib.mjs`). The same checks. New: `next-idea` in unit (13), db (6) and e2e (9), and 36 in
`approach.test.mjs`. `expected-tests.mjs` is **not** in the patch, because it changes with every
fix of Phase 1C: raise `unit` by 13 and `content` by 36.

I could **not** run: TiDB, MariaDB, WebKit, Windows, the YouTube tests.

## 6. Left for after the demonstration

Topic tests for the 7 topics without one, evaluation tasks for ER, transactions, logic and uncertainty, the ideas in the teacher's view, Rive.

**Rules as always:** no deploy, no `master`, no force push, no real student account, no test loosened, skipped or retried.

**Final answer to Shreyas, under 200 words, in plain language:** the commit, the run link, what you corrected, anything still open.
