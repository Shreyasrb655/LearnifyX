# Phase 3: adaptive teaching

Branch `phase3-adaptive-teaching`, on top of the corrected Phase 2 commit `9e2e429`. This file describes what Phase 3 changes
in the lessons, and why. The chapter-by-chapter state is in `PHASE3_COVERAGE_MATRIX.md`. The test evidence is in `PHASE3_TEST_REPORT.md`.

## Architecture

Phase 3 adds no scene, no page, no table and no migration. It is two small rule modules, content, and wiring in the lesson page.

| Part | File | What it does |
|---|---|---|
| Help ladder | `frontend/src/components/scene/approach/assist.js` | Decides how much help a mistake gets, from how often this mistake was made in this visit. Pure, tested in `assist.test.mjs`. |
| Support levels | `frontend/src/components/scene/approach/teach.js` | Full, guided, challenge or none, from the lesson plan. Decides where Steve points, when he adds the hint, the "Not sure yet" chip and what Steve says about a prediction. Pure, tested in `teach.test.mjs`. |
| Objectives | `backend/scripts/content/ise4_*_approaches.json` (`objectives`) and `approachPlan.js` (`plan.objectives`) | One objective for each chapter, the same in every approach. The validator checks it. |
| Content | the same 11 approaches files | 5 new misconceptions with mini-lessons, 22 changed-example steps, 12 new predictions. |
| Wiring | `frontend/src/components/scene/SceneLesson.jsx` | Uses the two modules. It shows the objective and offers the choice after a repeated mistake. |

Nothing here writes to the database. What the page sends about a step (`mission_events`: outcome, time, wrong moves, hints)
and about a misconception (`personalise/misconception`) is unchanged.

## Existing features reused

- The approach rules (`backend/src/services/personalise/profileRules.js`) and the five approaches of Phase 11: discovery, worked example (full and guided), problem first, story and recap drill.
- The engine's own reaction to a wrong move. The first gets the line written for it, then the hint. A third offers the ghost-hand demo, which shows and never solves.
- Misconceptions and their mini-lessons (Phase 11), now 27 of them, two or three a topic.
- "Check yourself" (Phase 2): drills for every idea, no help, not saved as lesson progress.
- `conceptRules.js` stays the one source for the next step. A lesson step is practice and never evidence.

## Teaching policy

Every student meets the same ideas and the same scenes. What changes is how much Steve does, and when.

| Student (knowledge on the topic) | Approach | Support | What they see |
|---|---|---|---|
| Beginner (Phase 1C), not assessed | Worked example | Full | Steve shows each example in full first. The place to act is lit until a step is solved cleanly. The hint comes after one miss. |
| Below 45 | Worked example | Full | The same as the beginner. |
| 45 to 61 | Worked example, guided | Guided | Steve starts each example and the student finishes it. Nothing is lit: the student finds the place. The hint comes after two misses. |
| 62 to 79 | Discovery | None | The scene as written, with its own highlights. |
| 80 and above | Problem first | Challenge | The challenge first, with nothing lit. Two misses, or "Teach me first", open the theory. The student comes back to the same challenge after it. |

In every path:

- Each chapter opens with its objective, shown under the mission line and said by Steve at the chapter's first step.
- Each prediction in a lesson step offers "Not sure yet" (drill questions keep their own chips). It is never a mistake and never shows a misconception. Steve answers "That's honest. Watch closely and you'll see.", and when the step lands he says "Now you know: it's ...".
- Most chapters end with a changed example, a new case of the same idea, when the student is on a worked example or problem first. It asks for a prediction first (see Content coverage).

## Knowledge boundaries

These are the existing rules, unchanged by Phase 3. `teach.test.mjs` tests them through the real `knowledgeFrom`, `bandOf` and `selectApproach`.

- Below 45: full worked example. At 44.9 it is still full.
- From 45 to below 62: guided. At 61.9 it is still guided.
- From 62 to below 80: discovery. At 79.9 it is still discovery.
- From 80: problem first.
- No knowledge, no beginner access: discovery.
- No knowledge, on beginner access: full worked example.

## Approach-selection precedence

This is from `selectApproach` and `ruleFor` in `profileRules.js`, unchanged:

1. The weak band (below 62) gets a worked example, the guided variant from 45.
2. Beginner access with an unknown band gets the full worked example.
3. A disengaged student gets the story.
4. A rushing student gets the recap drill. Rushing means fast missions with many wrong moves.
5. Revision mode gets the recap drill.
6. The strong band gets problem first.
7. Everyone else gets discovery.
8. If the chosen approach measurably did not help this student in two topics, the next one in its fallback order is chosen.
9. If the topic has no such approach, the student gets discovery.

The student can always switch in the approach bar. The rules' choice stays marked as recommended.

## Beginner behavior

A beginner (Phase 1C, "I don't know this yet") gets the full worked example: Steve shows every step first, the place to act is lit, and
the hint comes after one miss. A beginner never gets problem first or an unsupported challenge from the rules. The help ladder's
choice offers "Show me again", which restarts the chapter, because a beginner is already on the simplest start.

## Adaptive assistance rules

These are in `assist.js` (`helpFor`, `choicesFor`, `mistakeKey`, `countMistake`).

- A mistake is known by its misconception when the content tags one. Otherwise it is known by the step and the line the scene answered with, so the same wrong move counts as the same mistake.
- The count runs for the whole visit of the lesson, so the same mistake on a later step counts too.
- In Check yourself nothing helps. A missed question gets its explanation and comes back, as before.

| Times | Help |
|---|---|
| 1st | The line written for this mistake, and the relevant part of the scene lit. The student's work stays. |
| 2nd (same mistake) | The reason: the misconception's explanation, else the step's hint. Then one worked step. That is the misconception's mini-lesson if it has one, which opens with the reason. Otherwise Steve's hand shows the move once. Then the student is back at the same challenge, where they were. |
| 3rd and after | The choice: "Show me every step" (the full worked example; "Show me again" for a student already on it), "Try another way" (another approach this topic has, never the recap), "Leave it for now" (back to the subject) or "I'll try again". The first two open the same idea, see below. |
| A misconception after its mini-lesson | The choice, not the same mini-lesson again. A mini-lesson runs once a visit. Before Phase 3, the count started again after each mini-lesson, so it could come round again and again. |

Problem first keeps its own rule on the challenge: two misses open the theory, then the student comes back to the challenge.

Asking for help is a visit to one idea, not a switch of approach (P3-01, `PHASE3_FINAL_FIX_REPORT.md`):

- "Show me every step" and "Try another way" open the chapter the student is stuck in, taught another way (`ideaOf` in `approachPlan.js`). The address is `?chapter=<idea>&help=<approach>`. Nothing is sent to the server, and the student's own approach stays.
- "Back to your lesson" and the browser's Back return to the approach, chapter and step the student left, with the scene as it was.
- A help visit ends with "Back to your lesson", never with the next chapter or "Topic complete".
- In a recap there is no chapter for one idea, so only "Leave it for now" and "I'll try again" are offered.

## Feedback escalation

The engine's reaction to a wrong move still runs (`reactions.js`): first the line, then the hint, then the demo offer. Steve's pose and
voice are unchanged. The help ladder sits on top of it, by mistake rather than by miss:

- the hint is added after one miss for full support, after two for guided;
- the same mistake twice gets the reason and the shown step even when the misses are on different steps;
- a third time ends with the choice, so a student is never left retrying the same thing with nothing new.

## Independent checks

Help is never evidence:

- Check yourself has no help: no ladder and no extra pointer. It is not saved as lesson progress.
- A lesson step is practice: `conceptRules.js` counts only checks (tests and drills), and a drill answer is right only with no wrong moves.
- The ladder never marks a step right. The demo shows the move and the student still makes it.
- The choice only shows the same idea another way for one visit, restarts the chapter or leaves.

## Progress and evidence handling

- No score, mastery, knowledge estimate or eligibility rule changes. No new table or column.
- What is sent about a step is unchanged: outcome, time, wrong moves, hints and misconceptions. A step solved after the demo still counts its wrong moves.
- "Not sure yet" sends no misconception.
- The changed example is a normal lesson step: it is saved as lesson progress like any other.
- Resume and account isolation are as in Phase 2 (P2-01 fixed in `4d60125`).

## Content coverage

- 11 topics, 36 chapters, 26 scene kinds.
- Objectives: 36 of 36 chapters. Each has at most 15 words and starts with a verb, not "Learn" or "Understand". The validator checks this.
- Misconceptions: 27, up from 22. The new ones are `sql.order_dir`, `txn.lock_share`, `er.weak_entity`, `logic.neg_quant` and `ml.prec_recall`, each with a mini-lesson and reachable in every approach and its drill. 33 of 36 chapters have a mistake tied to a misconception. The three without one are ch-tables, ch-filter and ch-sets. SQL already has the three misconceptions a topic may have (the validator allows two or three). In these chapters the ladder gives the line, then the reason from the hint and the shown step, then the choice.
- Predictions: every chapter asks at least one prediction on every path (discovery, full, guided, problem first). A test checks this.
- Changed example: 25 of 36 chapters end with one for the worked-example and problem-first students.
  - New in Phase 3, in 13 AI chapters: search (3), informed search (3), ML (2), agents (2) and logic (3). They use a new board, new emails, a new room or new objects. On the fixed search map, it is a new start. In the agent's model chapter the worked example already ended with a new room; problem first now gets one too.
  - Already there: Bayes, SQL and Transactions, with changed numbers. The DBMS scenes have one fixed set of tables and take no data settings, so their changed examples are new cases on the same tables.

## Known limitations

- 11 chapters have no changed example yet: the 9 chapters of Introduction to DBMS, ER and Normalization, ch-agent-peas (its scene has one fixed robot) and ch-ml-overfit (only one data set has new emails to test on). They go on the list for after the demonstration.
- The DBMS scenes cannot load other data, so a changed example there is a new task on the same tables.
- The content changes reach a database only through `backend/scripts/load_content.mjs`. No migration is needed.
- The ladder's count is for one visit: a reload starts it again. Nothing is stored. The step to come back to after a help visit is in memory only too: after a reload the chapter starts again.
- The guided pointer rule is simple: nothing is lit. A student can always ask for a hint.
