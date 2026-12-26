# Phase 2 navigation: final report (P2-06, P2-07)

Branch `phase2-next-idea`, on top of `08c47a3`. 26 December 2026.

| Commit | What |
|---|---|
| `249e4c0` | the patch from `PHASE2_NAVIGATION.md`, unchanged |
| `da8c9f4` | that document |
| `3b93d45` | one more fault, found while reading the patch |

## Cause

**P2-06, "Next chapter" led back to the same end screen for ever.** Two places decided that a chapter was done. A snapshot said "done" when the last step was reached, also when its "why?" had no answer. The progress record did not have that chapter, so the next missing chapter was the same one again.

**P2-07, old progress in a second tab.** A tab saved what other tabs had finished, but did not take it into its own memory. XP, "Still to do" and the next chapter were old until a refresh.

**Found while reading, two tabs.** With the patch, a tab also saves when it only hears the other tab. It then wrote its own place over the place of the tab where the student works. Example: tab A is open at chapter 1 and not used. In tab B the student works in chapter 3, with chapter 1 not finished. After a refresh, tab B opened chapter 1.

## The rule now

- A chapter becomes done in one place only: `closeChapter` in `SceneLesson.jsx`. A "why?" without an answer waits, with its scene, wherever the student goes meanwhile.
- What another tab finishes counts at once. The place, the scene and Steve's words in this tab stay.
- A tab that only heard something adds what is missing in the record and leaves the place alone. The place in the record is the one of the tab where the student last did something.

No change to scoring, the 60% rule, SQL grading, mastery, the database or the server.

## Tests

Windows, Node 24, MariaDB, database `learnifyx_test`. No test was loosened, skipped or retried.

| Test | On | Result |
|---|---|---|
| unit `scene-progress` | `249e4c0` | 10 of 10 |
| unit `next-idea` | `da8c9f4` | 15 of 15 |
| unit `expected-tests` | `da8c9f4` | 3 of 3 |
| browser: `next-idea`, `journey`, `beginner-journey`, `teacher`, `phone-lessons`, `steve-bubble`, `overlap`, `one-knowledge`, `a11y` | `da8c9f4` | 100 of 100 |
| browser: the new two-tab test, before the fix | `da8c9f4` | failed as expected: place 0, not 2 |
| browser: `next-idea`, after the fix | `3b93d45` | 22 of 22 |

## Not tested

- The full suites on these commits. The last full local run was on `9e2e429`, all green. GitHub does the next one.
- After the last fix only `next-idea` was run again, not the other browser files. That fix changes only what a tab saves when it hears another tab.
- Two rows of the table were read in the code but have no browser test: leaving in a mini-lesson, and leaving while Steve sends the student to the theory.
- Two tabs in Safari (WebKit), two tabs that save in the same moment in a real browser (unit test only), and a page that comes back from the browser's cache.
- TiDB. Nothing in this change touches the database.

## GitHub, 26 December

Run [51930700112](https://github.com/Shreyasrb655/LEARNIFYX/actions/runs/51930700112) on `46a35e3`, attempt 2 (attempt 1 never started, because of billing).

- Round 2: green, all suites, 1,635 checks.
- Round 1: every test passed, and the last gate was red. The API had one error 500 on `GET /api/notifications`, TiDB error 8133.

**Cause.** The fault of GitHub's test database that `PHASE1_GITHUB_DATABASE_ERROR.md` describes: read newest first, an index shows rows saved after the read began.
TiDB's own log shows it again. The read has the number 471408995962454017, and the notification it saw was saved later, at 471408995969794048. The navigation change does not touch this query.
The same list made Phase 1C runs 36 and 40 red. They were run again then, without a fix.

**Fix, `38f2c5c`.** The list reads the student's notification ids oldest first and takes the newest 30. It is the same list in the same order. `tests/db/notifications.test.mjs` has two tests:
the list itself (passes before and after), and a notification saved during the read (fails before, passes after). On this computer it fails because the old query says `DESC`:
MariaDB does not have the fault, so only GitHub can show error 8133 itself.

**Still possible.** About 30 other queries read newest first. None of them has caused this error in a GitHub run so far. Testing on TiKV, the storage of TiDB Cloud, would end it for all of them.
