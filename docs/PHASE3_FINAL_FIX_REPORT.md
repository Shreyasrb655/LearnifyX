# Phase 3: help stays on the same idea (P3-01)

Branch `phase3-adaptive-teaching`, on top of `579ef09` (Phase 3 with every Phase 2 fix up to `46a35e3` merged in).
Design: `docs/PHASE3_CONCEPT_HELP.md`. All tests on this laptop with Node 24.24.0, database `learnifyx_test`.

## Cause

After the same mistake three times, "Show me every step" and "Try another way" called `onSwitch(approach)`. Only the approach
was passed on, not the idea, and the new lesson opened at that approach's own place. Stuck on Joins, a student landed in
"Tables & relations". The help was also stored as the student's own choice of approach, so one hard step changed how the
whole topic was taught from then on.

## The rule now

Asking for help is a visit to one idea, not a switch of approach.

- "Show me every step" and "Try another way" open **the chapter the student is stuck in**, taught another way, for this visit only.
  The address becomes `?chapter=<idea>&help=<approach>` as a new history entry. Nothing is sent to the server and the student's own
  approach is not changed.
- "Back to your lesson" (in the header during the visit, and the only way on at the end of the help chapter) and the browser's
  Back both return to the approach, chapter **and step** the student left, with the scene as it was. That place is kept in
  memory only: after a refresh the chapter starts again.
- A help visit never ends with "Next chapter" or "Topic complete". Steps done in it count once, as before (no XP twice).
- The switcher in the header is unchanged: it opens an approach at its own place, and it ends a help visit.
- "Try another way" never offers the recap. In a recap (no chapter for one idea) only "I'll try again" and "Leave it for now" are offered.
  Inside a help visit the choices are "Show me again", "Leave it for now" and "I'll try again".
- No change to scoring, the 60% rule, SQL grading, mastery, the database or the server. Watching the help is not evidence.

## Change

| File | What |
|---|---|
| `approach/approachPlan.js` | `ideaOf(lesson, plan, i)`, the other direction of `chapterOf`. |
| `approach/assist.js` | `choicesFor` takes the idea: the help choices carry it, no recap as "another way", none without an idea. |
| `approach/PersonalisedScene.jsx` | `onHelp`: the new history entry and the place to come back to. A `help` value in the address builds that approach's plan (unknown values and the recap are ignored). `help` and the variant are in the React key, so guided to full opens a new lesson. |
| `approach/ApproachBar.jsx` | "Back to your lesson" during a help visit. |
| `SceneLesson.jsx` | The choice takes the idea when it is offered; before leaving, `snapshotChapter()`; the returning lesson starts once from the kept snapshots; the end of a help chapter. |

Where the design did not fit the code, and what I did:

- **The place to come back to is read once, when the lesson starts.** The lesson that asked for help is still on the screen for a
  moment while the address changes. Read on every render, it took the place for itself and the student came back at the
  chapter's start; read later, after it was handed over, it crashed the page. The browser test found both.
- **The test case starts from the student's own place, not a link.** Opened by a link (`?chapter=ch-join`), the old code kept
  the link in the address and happened to show Joins. The fault shows when Joins is where the student got to by working
  through the lesson, which is the reported case.

The two small faults next to it: `enterChapter` now clears a waiting choice and a waiting mini-lesson (`choiceOffer` was already
cleared there), and resets `cleanRun` unless the chapter resumes from a snapshot.

## One more fault, found by Claude chat's break test on `d7d1e73`

In a recap: open a link to one idea (`?chapter=<idea>`), go to another chapter with the menu, get stuck, "Try another way", "Back to your
lesson". The page was empty. A recap shows a linked idea as a worked example, and the place to come back to was taken from that worked
example. By then the link had left the address, so the student came back to the recap, which has other chapters, and the kept place
was put into it. Now the kept place remembers which plan it was taken from (`shown`) and is used only for that plan. In this case
the recap opens at its own place. The fix is three lines in `PersonalisedScene.jsx`, written and handed over by Claude chat with a browser test.

## Tests

| Test | Result |
|---|---|
| The new browser test for the exact case, on the code before the fix (`579ef09`) | **failed as expected**: `data-chapter` was `we-sql-tables`, not `we-sql-join` |
| `tests/e2e/concept-help.spec.mjs`, 7 tests (below), after the fix | **7 passed** |
| The same file with the recap test added, 8 tests, on the final code | **8 passed** (two runs before that gave 7 of 8 for a cause in the tests, see `PHASE3_TEST_REPORT.md`) |
| `tests/e2e/phase3-teaching.spec.mjs` | 4 passed |
| `tests/e2e/next-idea.spec.mjs` | 22 passed |
| `tests/e2e/journey.spec.mjs`, `tests/e2e/phone-lessons.spec.mjs` | 18 and 4 passed |
| Unit: `assist.test.mjs` (10, one new), the other rule tests and `tests/unit/existing.test.mjs` | all passed |
| Content: `approach.test.mjs`, one new test: 36 chapters, every pair of discovery, worked example, problem first and story (576 pairs) gives the same idea back; the 240 steps that reuse a discovery step reuse one from the same chapter; a recap has no idea | passed |
| Quick set (unit, scene progress, next idea, approach, scene) | 624 of 624 |
| Build (Vite) | OK |

The 8 browser tests, real clicks at 1366 x 768:

1. SQL, discovery, Joins as the student's own place, Asha on Engineering three times, "Show me every step": worked example, chapter `we-sql-join`, full support, the Joins objective, the help reason in the header, and no request that stores an approach.
2. Back from the help, once by the header button and once by the browser's Back: discovery, Joins, step `join-2`, with Asha and Ravi still in Sales.
3. Worked example already finished: the help plays Joins to its end, ends with "Back to your lesson", no "Topic complete", no "Next chapter", XP unchanged, its own place unchanged; Back returns to discovery.
4. Worked example half done (own place Aggregation): the place stays during the visit; a refresh stays on the idea; the header switcher opens discovery at its own place and takes `help` out of the address.
5. Guided to full: support `full`, the worked player is no longer guided.
6. Story, "Try another way": discovery, Joins, the reason "The same idea, taught another way". Full worked example, "Show me again": Joins starts again at its first step.
7. One idea in each of the other 10 topics (their last chapter): the help opens that chapter of the worked example.
8. Recap, a link to one idea, another chapter by the menu, stuck, "Try another way", "Back to your lesson": the recap is there, no empty page. Claude chat reports that it fails without the fix; it was not run against the old code here.

## Not tested

- Design test 8, "the help offer does not appear after changing the chapter", is not a browser test: with Steve muted the offer
  opens about 0.4 s after the third mistake, too fast to change chapter in between by real clicks. The clearing in `enterChapter`
  is three lines next to the existing clearing of the offer.
- Problem first to full in a browser: the theory steps of problem first get the help, the challenge keeps its own rule (two misses
  open the theory). The plan for every problem-first chapter is covered by the content test above.
- Phones and WebKit for the help visit, and a full run on this laptop of the final commit: see `PHASE3_TEST_REPORT.md`.

## Every chapter

Made by `node tests/concept-help-table.mjs <browser-tested chapter ids>` from the content, with the lesson's own rules.

| Topic | Lesson chapter (discovery) | Worked example | Problem first | Story | "Show me every step" opens | Browser |
|---|---|---|---|---|---|---|
| Introduction to DBMS and Data Models | ch-files (Why not just files?) | we-ch-files | pf-ch-files | st-ch-files | we-ch-files | no |
| Introduction to DBMS and Data Models | ch-levels (The three schema levels) | we-ch-levels | pf-ch-levels | st-ch-levels | we-ch-levels | no |
| Introduction to DBMS and Data Models | ch-models (Data models) | we-ch-models | pf-ch-models | st-ch-models | we-ch-models | yes |
| The Relational Model and ER Modelling | ch-keys (Relations and keys) | we-ch-keys | pf-ch-keys | st-ch-keys | we-ch-keys | no |
| The Relational Model and ER Modelling | ch-er (The ER diagram) | we-ch-er | pf-ch-er | st-ch-er | we-ch-er | no |
| The Relational Model and ER Modelling | ch-map (ER to tables) | we-ch-map | pf-ch-map | st-ch-map | we-ch-map | yes |
| SQL and Relational Algebra | ch-tables (Tables & relations) | we-sql-tables | pf-sql-tables | st-sql-tables | we-sql-tables | no |
| SQL and Relational Algebra | ch-filter (Selection & projection) | we-sql-filter | pf-sql-filter | st-sql-filter | we-sql-filter | no |
| SQL and Relational Algebra | ch-join (Joins) | we-sql-join | pf-sql-join | st-sql-join | we-sql-join | yes |
| SQL and Relational Algebra | ch-sets (Set operations) | we-sql-sets | pf-sql-sets | st-sql-sets | we-sql-sets | no |
| SQL and Relational Algebra | ch-agg (Aggregation) | we-sql-agg | pf-sql-agg | st-sql-agg | we-sql-agg | no |
| SQL and Relational Algebra | ch-order (Logical order & ORDER BY) | we-sql-order | pf-sql-order | st-sql-order | we-sql-order | no |
| Normalization | ch-1nf (First normal form) | we-ch-1nf | pf-ch-1nf | st-ch-1nf | we-ch-1nf | no |
| Normalization | ch-2nf (Second normal form) | we-ch-2nf | pf-ch-2nf | st-ch-2nf | we-ch-2nf | no |
| Normalization | ch-3nf (Third normal form) | we-ch-3nf | pf-ch-3nf | st-ch-3nf | we-ch-3nf | yes |
| Transactions and Concurrency Control | ch-acid (Atomicity and durability) | we-txn-acid | pf-txn-acid | st-txn-acid | we-txn-acid | no |
| Transactions and Concurrency Control | ch-interleave (Interleaving gone wrong) | we-txn-inter | pf-txn-inter | st-txn-inter | we-txn-inter | no |
| Transactions and Concurrency Control | ch-locks (Locks and 2PL) | we-txn-locks | pf-txn-locks | st-txn-locks | we-txn-locks | yes |
| Intelligent Agents | ch-agent-peas (Build the robot: PEAS) | we-ch-agent-peas | pf-ch-agent-peas | st-ch-agent-peas | we-ch-agent-peas | no |
| Intelligent Agents | ch-agent-reflex (The simple reflex robot) | we-ch-agent-reflex | pf-ch-agent-reflex | st-ch-agent-reflex | we-ch-agent-reflex | no |
| Intelligent Agents | ch-agent-model (A model in the dark) | we-ch-agent-model | pf-ch-agent-model | st-ch-agent-model | we-ch-agent-model | yes |
| Problem Solving and Search | ch-search-map (A problem is a map) | we-ch-search-map | pf-ch-search-map | st-ch-search-map | we-ch-search-map | no |
| Problem Solving and Search | ch-search-run (BFS floods, DFS dives) | we-ch-search-run | pf-ch-search-run | st-ch-search-run | we-ch-search-run | no |
| Problem Solving and Search | ch-search-ucs (Uniform cost: price matters) | we-ch-search-ucs | pf-ch-search-ucs | st-ch-search-ucs | we-ch-search-ucs | yes |
| Informed Search and Heuristics | ch-inf-fgh (f = g + h) | we-ch-inf-fgh | pf-ch-inf-fgh | st-ch-inf-fgh | we-ch-inf-fgh | no |
| Informed Search and Heuristics | ch-inf-guess (Guess well, search less) | we-ch-inf-guess | pf-ch-inf-guess | st-ch-inf-guess | we-ch-inf-guess | no |
| Informed Search and Heuristics | ch-inf-lie (When the guess lies) | we-ch-inf-lie | pf-ch-inf-lie | st-ch-inf-lie | we-ch-inf-lie | yes |
| Knowledge Representation and Logic | ch-logic-props (Statements light up) | we-ch-logic-props | pf-ch-logic-props | st-ch-logic-props | we-ch-logic-props | no |
| Knowledge Representation and Logic | ch-logic-quant (For all, there exists) | we-ch-logic-quant | pf-ch-logic-quant | st-ch-logic-quant | we-ch-logic-quant | no |
| Knowledge Representation and Logic | ch-logic-trap (The → and ∧ trap) | we-ch-logic-trap | pf-ch-logic-trap | st-ch-logic-trap | we-ch-logic-trap | yes |
| Reasoning under Uncertainty | ch-bayes-count (Counting the crowd) | we-bayes-1 | pf-bayes-1 | st-bayes-1 | we-bayes-1 | no |
| Reasoning under Uncertainty | ch-bayes-prior (The prior swings the answer) | we-bayes-2 | pf-bayes-2 | st-bayes-2 | we-bayes-2 | no |
| Reasoning under Uncertainty | ch-bayes-rare (Rare disease, accurate test) | we-bayes-3 | pf-bayes-3 | st-bayes-3 | we-bayes-3 | yes |
| Introduction to Machine Learning | ch-ml-boundary (A boundary is a classifier) | we-ch-ml-boundary | pf-ch-ml-boundary | st-ch-ml-boundary | we-ch-ml-boundary | no |
| Introduction to Machine Learning | ch-ml-metrics (When accuracy lies) | we-ch-ml-metrics | pf-ch-ml-metrics | st-ch-ml-metrics | we-ch-ml-metrics | no |
| Introduction to Machine Learning | ch-ml-overfit (Overfitting) | we-ch-ml-overfit | pf-ch-ml-overfit | st-ch-ml-overfit | we-ch-ml-overfit | yes |

36 chapters.
