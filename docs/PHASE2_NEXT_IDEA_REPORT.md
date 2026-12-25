# Phase 2, "What to do next": report

From: Claude Code, 26 December 2026. Plan: `docs/PHASE2_NEXT_IDEA.md`. Branch `phase2-next-idea`, from the approved `8df1c4f`.
Not merged, not deployed. No migration, no new dependency, no scoring change.

## Commits

| Commit | What |
|---|---|
| `ed94489` | The patch as it was given, and the expected numbers of tests (unit 302, content 575) |
| `1a8657b` | `deploy.ps1`: an unchanged service does not stop the deploy |
| `6e0ed3d` | What I corrected after reading every line |
| `73b2a73` | A class test says nothing before its results are open: **the final app commit** |

## What I corrected

| | In the patch | Now |
|---|---|---|
| 1 | **Advice that never ended.** The topic test has tasks on some ideas only (SQL: 3 of 6). A student who had practised everything and had full marks was told "Take the topic test" for "Tables", again and again. All 4 topics with a topic test had this | Ideas the test can check come first. The others lead to "Check yourself" |
| 2 | Exam-revision mode, turned on in a lesson opened at one idea, did nothing on the screen | The recap opens |
| 3 | "What to do next" waited only for the last saved step. A slower one before it could be missing | It waits for all of them |
| 4 | "Replay" of a problem-first lesson could not open the theory of a chapter again | It can |
| 5 | "Next step" while Steve said the opening line of a guided example started that line again (older than the patch) | It goes to the first step |

1 is tested in unit and db, 2 in e2e (the test fails without the correction). 3 and 5 I checked in a browser with a script that is not in the branch: with the old line of 3
back in, the advice was wrong; with the correction it was right. **4 I only read; no test plays it.**

## A class test that is still running (`73b2a73`)

"What to do next" read the answers of every finished attempt, also of a class test that others were still taking. A student who handed in
early could see which idea was wrong. In the first version of this report I listed that as a limit; it was a fault.

- Answers of a class test count only once its results are open: `starts_at` + `duration_minutes` is over, and it was not cancelled. This is the
  rule of the result page itself. It moved to `classTestTimes.js`, which imports nothing, so there is no circular import.
- Two new database tests, first run on the old code, where they failed. A wrong join in a running class test changes neither the next idea nor
  any state, also 20 seconds before the end; after the end it does. It holds for a student with nothing yet and for one who had shown joins
  before. An evaluation and a topic test taken meanwhile count at once.
- I looked at every line of the patch that reads answers. The dashboard, the end of a lesson and the page after a topic test all show this one
  answer of the server. The only other query (topics with a topic test) runs for an evaluation only.
- **Older than Phase 2, not changed:** the server's reply to the hand-in of a class test, and `GET /api/assessments/:id`, already hold the
  number of right answers and the marks for each topic. No page shows them early, but a student who opens the browser's tools can read them.

## `deploy.ps1`

- Step 6 compares the folder of a service (`rootDir` in `render.yaml`) in the commit it reports and in the new one. The same folder: up to
  date, and the script goes on to the live checks. The log and the final state name the service and its commit.
- It still fails after 20 minutes when the folder did change, when git does not know the reported commit, or when the service does not answer.
- After a failed deploy, the rollback steps say to leave a service alone that was not rebuilt.
- `$ExpectedRollback` is `8df1c4f`.

I ran step 6 itself with made-up answers from Render and the real commits, in 7 cases: the failed deploy of yesterday (now passes), all
services new (passes), and five that must fail (all fail). **Not run:** the script as a whole, against Render.

## Results

| | GitHub, TiDB, Node 24, [both rounds](https://github.com/Shreyasrb655/Major-project/actions/runs/51833008411) | This computer, Windows, Node 25.6.1 |
|---|---|---|
| Unit | 302 of 302 | 302 of 302 |
| Database | 229 of 229 | **205, then 201 of 229** (see below) |
| API | 129 of 129 | 129 of 129 |
| Live | 59 of 59 | 59 of 59 |
| Content | 575 of 575 | 575 of 575 |
| ML | 28 of 28 | 28 of 28 |
| Browser | 274 of 274 | 274 of 274 |
| Gates | 7 of 7 | 7 of 7 |

Both on `6e0ed3d`, before `73b2a73`. No test was loosened, skipped or retried on GitHub.

**The database suite on this computer never passed as a whole.** Both times a setup script died without a message (`load_tasks.mjs` and
`verify_task_keys.mjs`, then `verify_task_keys.mjs`), and every test of that file failed with it: 24 and 28 tests, in different files. No test
failed for another reason, and each test passed in one of the two runs. I ran `verify_task_keys.mjs` 200 times without recording coverage: no
crash. With coverage, as the suite runs it: 1 of 200, exit code `0xC0000005`, a memory fault in Node itself, like the Node 25 crash of
Phase 1. The script loads none of the files this branch changes. For `load_tasks.mjs` I did not catch the exit code.

After `73b2a73`, on this computer: `next-idea` in unit 13 of 13, db 8 of 8, e2e 9 of 9; class tests in live 9 of 9; the teacher's pages in e2e
(with a whole class test) 6 of 6. The full run of the final version is the GitHub run of the commit with this report; the database suite has
231 tests there.

## What is left

- Section 6 of the plan: topic tests for 7 topics, evaluation tasks for 4, the ideas in the teacher's view, Rive.
- Lesson places saved in a browser before this version are not taken over, as the plan says.
- Once its results are open, a class test counts as a check. The next idea can then name an idea that went wrong; the result page shows only the
  marks for each topic.
- The early marks in the server's replies, as described above.
- Node 24 on this computer would show whether the local crash is only Node 25. It needs a download, so I left it.
- **Not checked:** the live site, real phones, Render.

The commit with this report has no `[skip ci]`: `deploy.ps1` looks for a green run of exactly the commit it deploys.
