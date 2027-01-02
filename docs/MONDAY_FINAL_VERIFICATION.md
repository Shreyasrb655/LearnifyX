# Final verification before the demonstration

2 January 2027. Branch `demo/evaluation-design-final`. Base `f4eb8b4`. **No application code was changed**: the application commit is still `bf186ad`. This round changed only tests, one tool and documents.

## 1. Found and corrected

| | Fault | Seen how | Correction | Test | Result |
|---|---|---|---|---|---|
| 1 | **Reset of a demo student was incomplete.** Deleting the evaluation rows left `users.evaluation_cleared_at`, so the student was not asked for the evaluation again. The running backend also remembers it. | The old statement run on a test database: evaluation still "not required" | New steps in the demo guide: both statements, restart of the backend, sign in again. They work only for `demo...@example.test` addresses | `tests/db/subject-evaluation`: runs the statements out of the guide itself | fails with the old steps, passes with the new ones; a real student and another demo student keep every row |
| 2 | **Offline file missing from the package.** | Not in the ZIP or the bundle. It was in `docs\` on the laptop all the time | Built again from the present lessons: byte for byte the same file. Now in the backup ZIP. Not in Git (4 MB, made from the code) | played without network | passed |
| 3 | The guide named the wrong message for a stopped backend, and a topic name was short | Backend really stopped during a test | Text of the guide | - | corrected |

## 2. Offline lessons

Played in Chrome with the network of the process switched off completely (no interface but the local one), opened as a file. Three lessons, three levels, at 1366 x 768 and 390 x 844: 18 complete runs with question, film, prediction, practice, exam words and check. Right and wrong checks, "New questions", "Learn it again", hints and the help after three mistakes were used. Also from the list of lessons: open, "Start this step again", "Back", at both sizes. No script error and no missing picture. The file loads nothing from outside.

It has no keys, no personal data and no stored answers. Like in the app, these practice lessons work out the right answer on the page, because nothing in them is saved as a mark.

It shows the three lessons only: no sign-in, evaluation, dashboard or saved progress.

## 3. Database

| Check | Where | Result |
|---|---|---|
| Version on the laptop | its earlier test logs | MariaDB 10.4.32 (XAMPP). To be confirmed by the check below |
| Evaluation table is made, two runs, two tabs, isolation, reset | MySQL 9.7, test database | passed |
| Results after the backend was killed and started again | MySQL 9.7, real backend process | kept |
| "migration 32" and "deploy.ps1 step 3d" | MySQL 9.7 | **fail**, as on the live version `53c9277`. They need `ADD COLUMN IF NOT EXISTS`, which MariaDB has |
| The same tests on the laptop | MariaDB 10.4.32 | **PENDING** |
| Earlier students unchanged on the laptop, table made, results kept after a restart | `node tests/laptop-check.mjs before`, later `after` | **PENDING** |

The two failures do not touch the demo: no migration is run on Monday. They were not changed.

`tests/laptop-check.mjs` is new. It only reads, stops if the database is not on this computer, and shows no password or student data. Tried here: it passes after a whole demo by a new student, and fails when one number of an earlier student is changed.

## 4. Rehearsal

Real app, real services, test database, all three switches on. The whole journey at **1920 x 1080, 1366 x 768, 1280 x 720, 390 x 844, 360 x 800 and 320 x 568**, each with a new student: home, day and night sky, subject choice, registration, DBMS test with all three levels and a reload in the middle, story lesson, dashboard, AI test, search tree, BFS and DFS, Normalization, Progress, Profile, Settings, sign out, sign in, levels still there.

| Point | Result |
|---|---|
| All six of the crew, eyes covered at both password fields, typed text readable (contrast at least 4.5) | passed |
| Beginner: worked example in full. Average: explores with guidance. Strong: harder problem first | passed, in DBMS and for Strong in AI |
| JOIN and BFS/DFS open at the level of the evaluation | passed |
| New student after both tests: 0 attempts, 0 mastery rows, 0 XP, no knowledge score | passed |
| Student with a real topic test, XP and a profile: every row and the Progress page the same after the evaluation | passed |
| Questions reach the page without answer, mark or seed | passed |
| AI test leaves the DBMS result as it was | passed |
| Nearest neighbours: what the eye sees is what the numbers say, 1000 versions | passed |
| Steve answers inside a lesson | passed with the test model, not with Gemini |
| Less motion: every page with its picture | passed |
| No page wider than the screen | passed |

## 5. Something goes wrong

| Case | Result |
|---|---|
| Reload during a question | goes on at the same question |
| Backend killed during a question (laptop and phone size) | nothing is lost; "Waking the server..." after a reload; back 4 seconds after the restart |
| Backend restarted after the end | levels still there |
| Browser closed, opened again | goes on at the same question |
| Reload after the end | levels shown |
| Error answers and "Try again" | passed (EV-02 tests) |

## 6. Tests

| Suite | Result |
|---|---|
| Unit | 473 of 473 |
| Content | 650 of 650 |
| API | 140 of 140 |
| Database | 269 of 271; the two of section 3 |
| of these, evaluation | 25 of 25 |
| Browser, all switches on, seven files | 41 of 41 |
| Browser, all switches off | not run again: the application is the same as in the two rounds of `EVALUATION_DESIGN_FINAL_FIX.md` (424 passed, 22 not for this setting, twice) |
| Offline lessons | 18 of 18 runs |

New: `tests/e2e/monday-rehearsal.spec.mjs` (6), one database test, and four more sizes in `evaluation-design-demo.spec.mjs`. No test was removed, skipped or made easier.

## 7. Not tested

- On the laptop itself: everything marked PENDING, and one start of this version there.
- Physical phone, Firefox, Safari.
- Steve with the real Gemini, his voice and the projector.
