# Phase 2: leaving a chapter in the middle (P2-06) and the same lesson in two tabs (P2-07)

Base: `08c47a3` on `phase2-next-idea`. Patch: `docs/PHASE2_NAVIGATION.patch`. Claude (chat) wrote and tested it on Linux with MySQL 9.7 and Chrome. Not tested there: TiDB, MariaDB, Windows, WebKit, YouTube.

## What was wrong

**P2-06.** `snapshotChapter` called a chapter "done" when the last step was reached, also when its "why?" had no answer yet. The progress record did not have the chapter. So "Next chapter" led back to the same end screen, for ever. The same old rule also skipped a "why?" in the middle of a chapter, and could open a theory step that a problem-first student does not need.

**P2-07.** A tab wrote what other tabs had finished into storage, but never took it into its own memory. So its XP, "Still to do" and next chapter were old until a refresh.

## The rule now

A chapter becomes done in one place only: `closeChapter` in `SceneLesson.jsx`. A snapshot never decides it.

| The student leaves a chapter | When they come back |
|---|---|
| in a step | the same step, the same scene |
| at a "why?", or before it is asked | the same "why?" with the same scene |
| after the answer, while Steve still talks | the step that comes next (problem-first: theory that is not needed stays skipped) |
| after the last answer, while Steve still talks | the chapter is done |
| in a mini-lesson | the step where the mini-lesson began |
| while Steve sends them to the theory | the first theory step |
| at the end screen | the end screen, as long as the record has the chapter |

Leaving the page (link, back, closing the tab) follows the same rule. Nothing that waited for Steve goes on, or speaks, after the page is left.

Two tabs: `watchSceneProgress` hears the other tab (`storage`, and `pageshow` for a page from the browser's cache). XP, concepts, done steps and chapters are added; place, scene, question and speech stay. Every decision about the next chapter reads storage first (`known`). If both tabs save at the same moment, `addMissing` puts back what was lost and keeps the other tab's place. The same record is never written twice, so the tabs do not wake each other for ever. "Check yourself" stays on its own.

No change to scoring, the 60% rule, SQL grading, mastery, the database or the server.

## Tests in the patch

- `tests/e2e/next-idea.spec.mjs`: 4 new (P2-06 at 390 px and 1366 px with GPT's exact steps, P2-06 while Steve talks and after a refresh, P2-07 with two real tabs).
- `tests/unit/scene-progress.test.mjs`: 2 new. `unit.total` 312 -> 314.
