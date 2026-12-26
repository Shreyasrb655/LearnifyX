# Phase 4: the gaps from PHASE4_GAPS.md

Branch `phase4-gaps`, from `34cb4b2` (live since 26 December, 6:17 PM). Worktree `C:\Users\Shreyas\lx-p4`.
All tests on this laptop with Node 24.24.0, database `learnifyx_test`. Nothing here is live: it waits for Monday's demonstration.

No change to scoring, the 60% rule, SQL grading, mastery, the database (no migration) or the server (`backend/src` is unchanged).
Every number in a new test was worked out by hand first; the working is written above each test.

## What was added

| Point | What | Commit |
|---|---|---|
| 1 | Set operations: UNION ALL keeps the repeats (step added at the end) | 39d1de6 |
| 2 | Aggregation: SUM, MIN, MAX, and COUNT(*) against COUNT(column) with a NULL | 317941b, 5938152 |
| 3 | Logical order: LIMIT 1 runs last, after ORDER BY | 632cc75 |
| 4 | 3NF: join the two tables again; none lost, none extra | 2785736 |
| 6 | Agents: the price of a move in the performance measure | 953f6fd |
| 7 | Logic: all four rows of P → Q, each guessed first | 01592ab, 88af2af |
| Changed examples | 11 chapters end with one new case on other data, prediction first | 049ab7c, 88b9850, b071337, 3a8919f |
| Tests | The Phase 2 lesson tests play the new 3NF steps | 8e74263 |
| 5 | BCNF, the fourth chapter of Normalization | this commit |

## Steps added to an existing chapter

- New steps go at the end of their chapter with `added_later: true`. Old ids and their order are kept.
- A record saved before Phase 2 (no `chapters` list) is judged by its steps. Steps added later are not needed for it.
- Only Set operations, Aggregation and Logical order may have up to 7 steps, through `max_missions` in the content. Every other chapter stays at 3 to 5.

## BCNF (point 5)

**Content.** The table is `teaching(student, course, instructor)`. Its dependencies are {student, course} → instructor and instructor → course. The keys are {student, course} and {student, instructor}. Every column is part of a key, so the table is in 3NF. instructor decides course but is not a key (Dr. Rao has two rows), so the table is not in BCNF. The five steps are:

1. Find the true arrows.
2. Find the determinant that is not a key.
3. Change one instructor's course and see two rows rewritten.
4. Split at instructor: teaches has 3 rows, takes has 5, and the join gives the 5 rows back.
5. Add Asha with Dr. Sen. Each table takes the row, but in the join Asha has DBMS twice.

Step 5 says it plainly: {student, course} → instructor now spans both tables, so the BCNF split lost that dependency.

The changed example uses `addresses(street, city, zip)`, where zip → city. After the split, zips has 3 rows.

BCNF is in every way of teaching:
- discovery;
- worked example ("Show me every step" opens it);
- problem first;
- story;
- Recap & drill: one summary step and one drill question, both added later.

**Old records (Shreyas, option A).** The rule is in `sceneProgress.js`:
- **Decided once.** The rule is applied when a record without the new stamp is loaded for the first time.
  - If its three old chapters are all done, BCNF is noted as added later for that record, and the topic stays finished.
  - A record that is not finished, a record that already has the stamp, and a new student all need BCNF.
- **One place.** `chaptersLeft` holds the rule, and `isFinished`, `chapterAfter`, `placeOf` and "Still to do" all use it. `SceneLesson.jsx` has no second check.
- **Old tabs can't undo it.** The decision is also kept under a second key, `learnifyx.scene.<id>#later`, which the code from before never writes. A tab still running old code may save the record without the stamp, but it cannot take the note away or make a new student finished.
- **Two tabs.** `mergeProgress` keeps the stamp and the note from either side.
- **Opening BCNF later.** A finished old student who opens BCNF and leaves halfway stays finished. Completing it counts it, with its XP once.
- **Gap between the deploy and the content load.** A lesson without an added-later chapter decides nothing and saves no stamp. So a student who opens Normalization after the code is deployed but before the BCNF content is loaded is decided only once BCNF is in the lesson.
- An old finished student therefore stays finished, and the unit test `a lesson opened after the deploy but before the new content…` fails without this fix.
- **Per approach.** Each approach has its own record and its own decision.

**Known limitation.** The server is unchanged:
- The topic test's BCNF task (`norm-3`) still counts towards the 3NF idea, not towards BCNF.
- "What to do next" shows BCNF as a new idea to learn, including for a student who had shown every other Normalization idea.
- The unit test `BCNF: a new idea after the three shown ones` records both behaviours.

## Tests (local)

- Frontend scene and approach tests: 555 of 555.
- Unit tests: 351 of 351. 10 are new for BCNF: the 9 old-record cases and the server's view of BCNF.
- Content suite against the API: 605 of 605.
- End to end, `bcnf.spec.mjs`: 6 of 6. It covers:
  - an old finished record that stays finished;
  - BCNF left halfway;
  - BCNF counted once;
  - an old record with two chapters;
  - a new student after three chapters, where "Next chapter" opens BCNF;
  - "Show me every step" on BCNF;
  - fitting on screen at 360, 390 and 1366 px.
- `next-idea.spec.mjs`: 22 of 22. The 3NF steps and BCNF were added to the Phase 2 lesson tests. Their checks are kept, and the XP totals were worked out by hand.
- Lint and build are clean.
- The full local suite (`node tests/run.mjs all`, 3130 s) is green. All 1,752 tests pass, 0 fail:

  | Suite | Passed |
  |---|---|
  | unit | 351 |
  | db | 238 |
  | api | 129 |
  | live | 59 |
  | content | 632 |
  | ml | 28 |
  | e2e | 308 |
  | gates | 7 |

  Backend line coverage: 98.2% for services and 94.8% overall.
- GitHub: the run on 8e74263 (points 1 to 4, 6, 7 and the changed examples) is green in both rounds.

## Going live (after Monday, not before)

1. Deploy the code first. The new page reads the added-later chapter. The old page would see four chapters and count old finished students as unfinished.
2. Then load the 11 changed content files with a load tool like `docs/load_phase3_content.mjs`:
   - `ise4_ai_agents`: scene and approaches
   - `ise4_ai_logic`: scene and approaches
   - `ise4_ai_ml`: approaches
   - `ise4_dbms_er`: approaches
   - `ise4_dbms_intro`: approaches
   - `ise4_dbms_normalization`: scene and approaches
   - `ise4_dbms_sql`: scene and approaches
