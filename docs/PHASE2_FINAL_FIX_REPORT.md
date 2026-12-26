# Phase 2: the two last corrections (P2-01, P2-02)

26 December 2026, branch `phase2-next-idea`, on top of `8571b30`. One commit for each fault. Not merged, not deployed.

## P2-01: the last chapter finished the whole topic

**Seen on the old code**, in the browser, with the steps of the brief: evaluation with only `norm-e2` wrong, "Practise: Third normal form", chapter 3 played
to its end. The page said "Topic complete" and the record held `finished: true`, with two chapters never opened.

**Now** (`sceneProgress.js`, `SceneLesson.jsx`)

- The record holds `chapters`: the ids of the chapters that were played to their end, however they were opened. `finished` is not stored any more.
  The topic is finished when every chapter of the plan is in that list. Each approach still has its own record.
- At the end of a chapter the next one is the first that is missing, also an earlier one. The page and Steve say what is left.
- A link opens a chapter, and its place in the menu, but does not move the student's own place.
- When the saved chapter is already done, the lesson opens at the first missing one.
- Replay goes chapter by chapter to the end. It gives no XP twice and takes nothing away. A done chapter picked from the menu is played again.
- An old record counts what its missions prove. Theory that a problem-first student may skip is not needed. "Check yourself" saves nothing here.

## P2-02: an ORDER BY mistake was called a filtering mistake

**Seen on the old code**, with the exact query of the brief: score 0.5, and the advice "Practise: Selection & projection".

**Now** (`conceptRules.js`, `personaliseService.js`)

- `nextStep()` reads the stored marking (`assessment_answers.rubric`). When the query runs and columns and rows are right, and only the order is wrong, the
  task's own idea is right and `ch-order` needs work. This holds for every task that asks for an order. It never looks at the 0.5.
- The reason: "In your topic test, your rows were right, but not in the order that was asked."
- A later answer with the right order ends the mistake, but does not show the whole idea of ordering. A right check in "Check yourself" does.
- After practice the advice is "Check yourself", because the topic test has no task on ordering alone.
- A missing or broken marking is read as before. Scores, the 0.5 and the marking did not change. No query, key or marking leaves the server.
- A class test still says nothing before its results are open.

## Three more, found by the reviewer after `9e2e429`

- **P2-03:** `norm-3` asks for BCNF, which no chapter teaches. Right, it still shows 3NF; wrong, it says nothing about 3NF.
- **P2-04:** going on from a linked chapter takes the link out of the address, so a refresh opens the student's place. I added: a change of the way of teaching after that does not go back to the link either.
- **P2-05:** two tabs with the same lesson keep each other's chapters, missions and concepts. I corrected the XP: story panels and recap slides give none, and the patch counted 10 for each.

Run for these three: `next-idea` in unit, database (13 of 13) and browser (17 of 17), and `scene-progress`. The other suites were last run in full on `9e2e429`, all green.

## Tests of the first two (Node 24.24.0, this computer)

The new tests for both faults were run on the old code first and failed there for the right reason.

| What | Result |
|---|---|
| Unit, all | 309 of 309 (was 302) |
| Database, `next-idea` | 12 of 12, 4 of them new |
| Browser, `next-idea` | 14 of 14, 5 of them new |

The brief's 25 cases for P2-01, by where they are checked:

- Unit, with all 11 lessons and five approaches: every order of the chapters (all orders up to four chapters, forwards and backwards above that), one
  chapter only, twice, a lesson of one chapter, replay, old and broken records, two students, separate approaches, optional theory.
- Browser: the original steps at 390 and 1366 px, a refresh in the middle, leaving and coming back, two students on one computer, a check during a
  lesson, an unknown chapter, replay and one chapter again. The tests from before cover the worked example and exam revision.
- The browser's Back and Forward buttons came with the three later corrections.

All 20 cases for P2-02 are in the database and unit tests.

## What is left

- **GitHub has not run this.** It refuses to start any run (payment or spending limit). `deploy.ps1` needs a green run of the commit it deploys.
- One database test from before Phase 2 (`under-the-lock`, "40 times: time is added ...") needs both sides of a race to win at least once. With Node 25 it failed
  2 of 5 times on this computer when one side always won. This branch does not touch that test or the live test code.
- Older than Phase 2, as in the earlier report: the server's reply to a class test hand-in already holds the marks for each topic.
