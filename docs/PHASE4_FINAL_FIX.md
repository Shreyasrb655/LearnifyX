# Two patches: the live hotfix and the Phase 4 corrections

Both are written and tested. Apply them, check them, push them. Do not rewrite them.

| | Patch | From | Branch |
|---|---|---|---|
| A | `docs/HOTFIX_DEMO.patch` | `34cb4b2` (live) | new: `hotfix-demo` |
| B | `docs/PHASE4_FINAL_FIX.patch` | `0b65657` | `phase4-gaps` |

B already contains everything in A, in the Phase 4 form. Never apply A to `phase4-gaps`.

## A: live hotfix (frontend and tests only, no content, no migration)

1. **3NF could get stuck, on the live site too.** "Split at dept_id" pressed before the HOD change (also in steps 1 and 2) made step 3 impossible until a refresh. New `tooEarly(mission, state, action)` in `NfTransitiveScene.logic.js`, asked by `dispatch` in `SceneLesson.jsx`: a move of a later step changes nothing, is no mistake, and Steve says what comes first.
2. **Buttons pressed while Steve still praises a step** changed the next step. `landed` in `SceneLesson.jsx` keeps the scene as it was when the step was solved; the next step starts from that. A run that is still playing (`auto`) goes on.
3. **ORDER BY without a direction** was called "not guaranteed". SQL sorts ASC. Rows, note and Steve's line now say so.
4. **AVG without GROUP BY** showed `SELECT e.name, AVG(e.salary)`, which is not allowed. Now `SELECT AVG(e.salary)`.

## B: GPT's findings on `0b65657`

| Finding | Cause | Correction |
|---|---|---|
| P4-01 BCNF stuck | the split used up what `bcnf-3` asks for | `tooEarly` in `NfBcnfScene.logic.js` holds back moves of later steps, in every approach. The challenges that ask for the split itself stay free. Same rule for 3NF, with "Join again" |
| P4-02 LIMIT accepts ASC | success was only "LIMIT ran" | needs DESC and the result `Research`. With LIMIT on, a changed direction clears the old run. ASC now gets "LIMIT 1 kept Engineering (56,500). Choose DESC, then play again." LIMIT stays off in the other steps of the chapter |
| P4-03 recap XP | an unknown step counted 10 | `xpParts` in `sceneProgress.js`: an unknown step is worth what the other record holds for it. On load, XP is never more than its steps are worth, so what an old tab added goes away |
| P4-04 answer said early | `narrate` listed every changed statement | the statement of the table is left out until its row is guessed |
| P4-05 MIN and Marketing | the text said NULL, the inner join has no Marketing | the three MIN steps start with LEFT JOIN and need it; without it Steve says Marketing is not in the result. The seventh row shows without GROUP BY too |
| 9A agents | costs 2 and 3 finished a step that explains cost 1 | the step needs cost 1; the goal says "1 point" |

**New test for the whole class:** `approach/reachable.test.mjs` walks every step of all 11 lessons, every approach, with the real reducers and looks for a state from which the step cannot be finished. On `0b65657` it reports the 3NF and BCNF steps; now it reports none. It has a limit of states per step, so it is a strong check, not a proof.

**One test value was corrected, on purpose:** in `scene-progress.test.mjs` a made-up old record had 10 XP for each story panel. No lesson ever gives that. The record now has the right XP; the assertion is the same. The scripted wrong move of the three LIMIT steps is now "ASC, LIMIT, play" instead of "ASC" alone.

## My results (Node 24, MySQL in place of TiDB)

- Unit 340 of 340. Content 650 of 650.
- Browser: `early-moves.spec.mjs` 7 of 7, `bcnf.spec.mjs` 6 of 6, `long-chapters.spec.mjs` 3 of 3, the new 3NF test on both branches, and P2-01 and P2-07 in part. For A also `next-idea`, `concept-help`, `phase3-teaching`, `phone-lessons`, `steve-bubble`: 46 of 47 in one run; the one that ran out of time beside other work passed 6 of 6 alone.
- Not checked by me: TiDB, MariaDB, WebKit, Windows, the full suite.

## Known limit

A tab that still runs the old code can show 10 XP too many for the new recap slide until the lesson is opened again in the new version.

## After the demo

If A went live, `phase4-gaps` and `master` change the same lines. Merge `master` into `phase4-gaps` and keep the Phase 4 side in those files.
