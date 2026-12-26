# Phase 4 corrections: edge case matrix

Only results that were really run, on this laptop. **Rule** = scene, approach or unit test. **Browser** = Chromium, on the page. NOT RUN = no test of that kind for the case.

## P4-01: moves in another order (BCNF and 3NF)

| Case | Expected | Rule | Browser |
|---|---|---|---|
| BCNF step 1: "Split" before the arrows | waits, "find the two true arrows first" | pass | pass, 390 and 1366 |
| BCNF step 2: "Split" before the determinant | waits, "determinant that is not a key first" | pass | pass, 390 and 1366 |
| BCNF step 3: "Split" before the course change | waits, "change the course first"; the table is not split | pass | pass, 390 and 1366 |
| BCNF: "Split" pressed twice more, then the course change | the step is finished, no refresh | NOT RUN | pass, 390 and 1366 |
| BCNF: course change pressed while Steve still praises step 1 | does not use up step 3 | NOT RUN | pass, 390 and 1366 |
| BCNF played to the end after all of this | 50 XP | NOT RUN | pass, 390 and 1366 |
| BCNF step 3 in worked example, problem first and story | "Split" waits | pass | NOT RUN |
| Challenges that ask for the split itself | "Split" is free | pass | NOT RUN |
| 3NF steps 1 and 2: later moves | wait | pass | NOT RUN here (step 1 and 2 pass on `hotfix-demo`) |
| 3NF step 3: "Split" before the HOD change | waits, "change the HOD first" | pass | pass, 1366 |
| 3NF: "Split" while Steve still praises step 2 | step 3 can still be finished | NOT RUN | pass, 1366 |
| 3NF step 4: "Join again" before the split | waits | pass | NOT RUN |
| Every step of all 11 lessons, every way of teaching | no state it cannot be finished from (up to 600 states a step) | pass | NOT RUN |

## P4-02: LIMIT

| Case | Expected | Rule | Browser |
|---|---|---|---|
| ASC, LIMIT, play | Engineering (56,500); not finished; "Choose DESC" | pass | pass, 390 and 1366 |
| LIMIT first, then ASC | same | pass | NOT RUN |
| DESC switched off (no direction), LIMIT, play | sorts ASC: same | pass | NOT RUN |
| DESC chosen after the ASC run | the old run is cleared; not finished until played again | pass | pass, 390 and 1366 |
| DESC, LIMIT, play | Research; finished | pass | pass, 390 and 1366 |
| Direction changed while the query runs | the run stops | pass | NOT RUN |
| DESC and play without LIMIT | not finished | pass | NOT RUN |
| LIMIT pressed in the other steps of the chapter | waits, "Leave LIMIT off for now" | pass | pass for step 1, 390 and 1366 |

## P4-03: XP with two tabs

| Case | Expected | Rule | Browser |
|---|---|---|---|
| Old-lesson tab hears of the 4 recap slides | 0 XP | pass | NOT RUN |
| The same record heard again and again | no change | pass | NOT RUN |
| New steps done in the new tab, in all five ways of teaching | exactly their own XP | pass | NOT RUN |
| Old code added 10 XP for the new slide | gone when the new lesson is opened | pass | NOT RUN |
| Real old record | keeps all its XP | pass | NOT RUN |
| Record with steps the lesson no longer has | keeps their XP | pass | NOT RUN |
| Broken XP value in the record | 0 | pass | NOT RUN |

## P4-04, P4-05, agents and ORDER BY

| Case | Expected | Rule | Browser |
|---|---|---|---|
| Logic table: an object changed before the guess | Steve does not say the answer | pass | pass, 390 |
| Logic table: changed after the guess | the statement is said | pass | NOT RUN |
| MIN without LEFT JOIN | Marketing is not in the result; not finished | pass | pass, 1366 |
| MIN with LEFT JOIN | Marketing is NULL; finished | pass | pass, 1366 |
| MIN without GROUP BY, with LEFT JOIN | not finished | pass | NOT RUN |
| SELECT line without GROUP BY | no name beside SUM | pass | pass, 1366 |
| Agents: a move costs 0, 2 or 3 | scores shown; not finished | pass | pass, 390 |
| Agents: a move costs 1 | finished | pass | pass, 390 |
| ORDER BY without a direction | ASC in the rows, the note and Steve's line | pass | NOT RUN |

## Not covered by any run here

| Area | Status |
|---|---|
| iPhone Safari (WebKit) for these cases | NOT RUN |
| TiDB for these cases | NOT RUN locally |
| A real tab left open over a deploy | NOT RUN; the old code's merge is copied in a unit test |
