# The new evaluation test (DBMS and Introduction to AI)

Built for the demo on 4 January 2027. Off by default. Nothing changes for students until the switch is on.

## Rules

- One test for a whole subject. DBMS: 5 topics, at most 15 questions. AI: 6 topics, at most 18 questions.
- Up to 3 questions per topic, from easy to hard. No time limit. No multiple choice: students tap rows, nodes and squares, put things in order, sort cards or move a slider.
- A topic ends after 3 questions, after "I don't know this", or after 2 wrong answers.
- 3 right: **Strong**. 2 right: **Average**. Everything else, also a topic that was not reached: **Doesn't know it yet**. Never "not assessed".
- The level decides how a lesson starts. It is **never** part of the learning score: nothing is written to test attempts, mastery, knowledge tracing or XP.
- During the test Steve asks the questions, gives no hints, and his chat is not on the page. Students see their levels at the end, not after each question.

## Switches

| File | Line | What it does |
|---|---|---|
| `backend/.env` | `SUBJECT_EVALUATION=on` | the new evaluation test |
| `frontend/.env.local` | `VITE_STORY_LESSONS=on` | the three story lessons (as before) |

Restart the backend after changing its line. Without it the address does not exist, no table is made, and the present evaluation is used.

## From the level to the lesson

| Level | Lessons in the app | Story lessons |
|---|---|---|
| Doesn't know it yet | worked examples, every step shown | level 1 of 3 |
| Average | discovery: the student tries, Steve helps | level 2 of 3 |
| Strong | problem first | level 3 of 3 |

What decides, in this order:

1. The approach the student chose for the topic ("Change approach").
2. A topic test that was finished **after** the evaluation: then the learning score decides, as it does without the new evaluation.
3. The newest finished evaluation test.
4. Nothing known: the lesson starts as it did before; a story lesson starts at level 1.

Story lessons ask the server when they open (`GET /subject-evaluation/story`), and wait for the answer. JOIN belongs to "SQL and Relational Algebra", BFS/DFS to "Problem Solving and Search". Bubble sort has no evaluation test and starts at level 1. A story lesson has three levels, so an approach without a level of its own (story, recap) uses the student's band. The level of the evaluation itself stays visible as history on the page "Your evaluation tests".

The profile of a student (`learner_profiles`) keeps only earned knowledge. The evaluation changes how a lesson is taught, never that row's score.

## Code

- `backend/src/subjectEvaluation/`: `rules.js` (when a topic ends, levels), `tasks.js` (33 questions), `search.js`, and their tests.
- `backend/src/services/subjectEvaluationService.js`, `backend/src/routes/subjectEvaluationRoutes.js`.
- `personaliseService.js` and `profileRules.js`: the level becomes the knowledge band of a lesson, with no score.
- `frontend/src/evaluation/`: the page, the pictures, the dashboard card.
- `tests/e2e/subject-evaluation.spec.mjs`: runs with the switch on or off.

Answers: each question is made from a secret number that only the server has. The right answer is worked out from the question's data when an answer arrives. There is no answer list in the repository, and the page never receives an answer or the number.

## Table

`subject_evaluations` is made by the backend the first time the feature is used (`CREATE TABLE IF NOT EXISTS`). No present table is changed. Before this goes live it must become a numbered migration.

To remove everything from a local database: `DROP TABLE subject_evaluations;`

## Show it on Monday

1. Use a **new student account**: ISE, semester 4. It goes straight to the test.
2. Choose Database Management Systems. Answer some topics right, press "I don't know this" on one.
3. Show the levels. Press "Play INNER and LEFT JOIN": the lesson opens for that level.
4. Go to the dashboard: each topic shows the level, and XP and the learning score are still empty.
5. Choose "Open the tests" for Introduction to AI.

## Not done yet

The other five subjects, the Gemini voice, and saving marks with the new test sizes.
