# Phase 4 corrections: report

Branch `phase4-gaps`, on top of `0b65657`. What was wrong and why: `docs/PHASE4_FINAL_FIX.md`. Case by case: `docs/PHASE4_EDGE_CASE_MATRIX.md`.
No change to the server, the database, scoring, mastery or SQL grading. Nothing is live.

## What changed

| Finding | Correction | Where |
|---|---|---|
| P4-01 BCNF and 3NF could get stuck | A move of a later step waits, and Steve says what comes first | `NfBcnfScene.logic.js`, `NfTransitiveScene.logic.js`, `SceneLesson.jsx` |
| P4-02 LIMIT accepted ASC | The step needs DESC and the result Research; a changed direction clears the old run | `SqlOrderScene.logic.js`, SQL content |
| P4-03 recap XP | An unknown step is worth what the other record holds for it | `sceneProgress.js` |
| P4-04 answer said early | The table's statement is left out until its row is guessed | `LogicWorldScene.logic.js` |
| P4-05 MIN and Marketing | The three MIN steps need LEFT JOIN | `SqlAggregateScene.*`, SQL content |
| 9A agents | The step needs a cost of 1 point | agents content |

## One change to the patch: browser tests only (agreed with Shreyas, 27 December)

- Steve says a step's opening line about 0.35 s after the step appears. A test that pressed too early at once could have its "Not yet" line replaced by that opening line. This was seen in the 3NF test on `hotfix-demo`.
- `next-idea.spec.mjs` and `early-moves.spec.mjs` now wait for the step's own `steve.start` text before an early press whose "Not yet" line is checked: 3nf-3, bcnf-1, bcnf-2, bcnf-3 and order-1.
- The presses during Steve's praise stay immediate, and every check is kept.
- Not fixed, known: a student who presses too early in that first moment sees the opening line and not "Not yet". The move is still held back and nothing gets stuck.

**Added after `cfd75da` (`HOTFIX_DEMO_2.patch`, as written):** "Split" pressed right after "Your turn" reached the student's own step, because `finishStep` in `SceneLesson.jsx` did not keep the scene; now every step begins with exactly the scene it was given. Run again with it: scene and approach 573 of 573, build clean, the 3NF browser tests 3 of 3 (2 new, full and guided) and early-moves 7 of 7; the other results below are from before it.

## Results (this laptop, Windows 11, Node 24.24.0, local database)

| Check | Result |
|---|---|
| Unit suite | 355 of 355 |
| Content suite | 650 of 650 |
| Scene and approach tests | 573 of 573 |
| Frontend build | clean |
| Lint | exit 0, warnings only |
| The five changed browser tests, 3 rounds in a row | 5 of 5 in each round |
| Five browser files in full (Chromium) | 47 of 47: early-moves 7, bcnf 6, long-chapters 3, next-idea 23, concept-help 8 |
| Full local suite | NOT RUN (GitHub runs it) |
| TiDB, WebKit | NOT RUN locally; GitHub had not run on this commit when this was written |

**Do the new tests catch the old faults?** They were also run against the code and content of `0b65657`:

| New tests | On `0b65657` |
|---|---|
| `reachable.test.mjs` | 1 of 11 lessons fails: Normalization, with 8 stuck steps (3NF step 3 and BCNF step 3, in 4 ways of teaching) |
| 7 new tests in `scene.test.mjs` | all 7 fail |
| 3 P4-03 tests in `scene-progress.test.mjs` | all 3 fail |

## Known limits

- `reachable.test.mjs` looks at no more than 600 states per step: a strong check, not a proof.
- A tab that still runs the old code can show 10 XP too many for the new recap slide, until the lesson is opened again in the new version.
- The topic test's BCNF task still counts for 3NF (server unchanged).

## Going live (after the demonstration)

Deploy the code first, then load the 11 content files listed in `docs/PHASE4_REPORT.md`. The agents and SQL files among them changed again here. `hotfix-demo` changes some of the same lines: if it went live, merge `master` into `phase4-gaps` and keep the Phase 4 side.
