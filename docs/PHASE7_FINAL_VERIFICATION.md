# Phase 7: final verification

Branch `phase6-release`, corrections from `b8d9e39`. What was changed and why: `PHASE6_FINAL_CORRECTIONS.md`.

**L** = laptop (Windows, Node 24, MariaDB, Chromium). **W** = laptop, WebKit with an iPhone's screen. **G** = GitHub (Linux, TiDB, Chromium and WebKit): the full suite, twice, on the pushed commit. The result of G is on the run page of the commit, not in this file.

## GPT's 40 cases

"New" = written for these corrections. "There" = a test that already existed.

| Case | Test | New or there | Run on the laptop |
|---|---|---|---|
| Q01 ordinary completion | `mission-events` (api) | New | PASS, L |
| Q02 saved, reply lost | `mission-events` (api), `release-recovery` | New, there | PASS, L, W |
| Q03 second try before the original | `mission-events` (api, db), `release-recovery` | New | PASS, L, W |
| Q04 original before the second try | `mission-events` (api, db) | New | PASS, L |
| Q05 eight at once | `mission-events` (api) | New | PASS, L |
| Q06 two plays, the same in everything | `mission-events` (api), `step-queue` | New | PASS, L |
| Q07 two plays above 15 minutes | `mission-events` (api) | New | PASS, L |
| Q08 refresh before the answer | `step-queue`, `release-recovery` | There | PASS, L, W |
| Q09 browser closed and opened again | `step-queue` | New | PASS, L (unit test) |
| Q10 two tabs back online together | `release-recovery`, `step-queue` | There | PASS, L, W |
| Q11 no Web Locks | `step-queue` | There, extended | PASS, L (unit test) |
| Q12 server restarted | `step-queue`: no answer and 5xx keep the step | There | PASS, L. No test stops a real server while a step is on its way |
| Q13 transaction undone, then a good try | `mission-events` (db) | New | PASS, L |
| Q14 deadlock | `mission-events` (db) | New | PASS, L |
| Q15 HTTP 429 | `step-queue` | New | PASS, L |
| Q16 entry from the older queue | `step-queue` | New | PASS, L |
| Q17 same id, other values | `mission-events` (api) | New | PASS, L |
| Q18 same id, two students | `mission-events` (api) | New | PASS, L |
| Q19 completed chapter played again | `release-recovery` (counts twice), `next-idea` (no XP twice) | There | PASS, L |
| Q20 several steps without a connection | `release-recovery`, `step-queue` | There | PASS, L, W |
| A01 A's late 401 after B signed in | `release-login` | New | PASS, L, W |
| A02 a real 401 | `release-login` | New | PASS, L |
| A03 A signed in again before the old 401 | `release-login` | New | PASS, L |
| A04 login replaced | `release-login` | New | PASS, L |
| A05 A's queue while B is signed in | `release-login`, `release-recovery` | New, there | PASS, L, W |
| A06 A comes back later | `release-login`, `release-recovery` | New, there | PASS, L, W |
| A07 change of student during sending | `release-login` (step, mistake, approach), `step-queue` | New | PASS, L, W |
| A08 change of student while a read is repeated | `release-login` | New | PASS, L |
| A09 wrong password shows its message | `release-login`, `auth` | New, there | PASS, L |
| A10 Sign Out while a step is on its way | `release-login` | New | PASS, L, W |
| C01 early hand-in, no score | `class-test-score` | There | PASS, L |
| C02 early, the attempt loaded again | `class-test-score` | There | PASS, L |
| C03 handed in twice early | `class-test-score` | There | PASS, L |
| C04 teacher's monitor | `class-test-score`, `monitor` | There | PASS, L |
| C05 results open | `class-test-score`, `class-tests` | There, extended | PASS, L |
| C06 score of every topic | `one-fact`, `topic-scores` | New | PASS, L |
| C07 part of the marks | `one-fact`, `topic-scores` | New | PASS, L |
| C08 handed in by the system | `class-test-score` (left the window too often) | There | PASS, L |
| C09 time added | `class-test-score` | There | PASS, L |
| C10 dashboard, bell, Steve, sockets | `class-test-score`, `release-recovery` | There | PASS, L |

## The questions of section 9

1. **Can one completion create several rows?** No, if it carries an id: the unique index allows one (Q03, Q04, Q05). Only a step from a page opened before this release has none.
2. **Can two identical plays become one row?** No, each has its own id (Q06, Q07).
3. **Can an interrupted transaction lose a completion?** No, nothing is left of it and the step waits for the next try (Q13, Q14).
4. **Can an old tab credit another student?** Not with a lesson step, a mistake, a start, a change of approach or a study session (A05, A07). Answers to videos, Steve's chat and tests in an old tab still use the login that is in the browser now.
5. **Can a late reply remove a newer login?** No (A01, A03, A04, and the start of the app).
6. **Can a repeated request change the student?** No (A07, A08).
7. **Is a waiting queue compatible?** Yes, an entry without an id gets one from its key (Q16). The live version has no queue.
8. **Does the migration damage old rows?** No, all rows are the same before and after, also when it is run again (`migrations`).
9. **Does the live version work after a rollback?** Yes, its INSERT works with the column and the index in place (`migrations`).
10. **Can one topic's score be wrong while the test passes?** No, tried with a wrong score on purpose: the old test passes, the new one fails.
11. **Does a class-test result get out early?** No (C01 to C04, C08 to C10).
12. **Does a correction change mastery, eligibility, scoring or XP?** No, none of that code is touched.
13. **Is a lesson impossible to finish?** None is known. SQL, Discovery was played to its end again on the corrected code. All 55 were finished before these corrections; no lesson file is changed since.
14. **Are content load and undo still safe?** Yes by reading: no content file has changed, and the tool uses only the lessons table, which this migration does not touch. It was not run for this report.

## Run on the laptop

All on the app code of `8de0d61`, which has not changed since. The browser tests on the pushed commit run on GitHub.

| What | Result |
|---|---|
| Unit tests, `run.mjs unit` | 400 of 400 |
| New server and database tests: `mission-events` (api 10, db 6), `migrations` (13), `one-fact` (1) | 30 of 30 |
| Class tests: `class-tests`, `monitor`, `load`, `class-test-score`, `ml`, `fair-start`, `grading-scores` | 51 of 51 |
| Sign-in and access: `auth`, `student`, `access`; `restart`, `one-page` (live), `next-idea` (db), `stale-page` (api) | 99 of 99 |
| `release-login`, Chromium and WebKit | 18 of 18, and 6 of 6 |
| `release-recovery`, Chromium and WebKit | 21 of 21, and 11 of 11 |
| New student: `journey`, `beginner-journey`, `release-journey`, Chromium | 13 of 13 (1) |
| `release-login`, `lost-reply`, `reconnect`, `second-device`, `next-idea`, `stale-page`, `teacher`, Chromium | 78 of 78 |
| `release-recovery`, `stale-page`, `one-page`, WebKit | 18 of 18 |
| SQL, Discovery, played to its end, 1366 px | PASS |
| Production build; lint | No error; 89 warnings, as before |

(1) In a first run, with three groups of tests at once on this laptop, 5 of the 13 failed: the recommendation service answered 503 or the page was too slow. Alone, on the same code, all 13 passed. The 5 are counted here as passed because of the second run.

A run on 28 December was cut by a lost connection to the laptop (3 failures of `release-recovery` in those minutes). The whole file was run again: 21 of 21. In the same run three WebKit tests of `release-login` stopped because Sign Out is not in view on a phone's screen. This was a fault in the new test: it now uses a wide window.

## On GitHub, commit `a238af7` ([run](https://github.com/Shreyasrb655/LearnifyX/actions/runs/52505065849))

| Suite | Round 1 | Round 2 |
|---|---|---|
| unit 400, db 246, api 139, live 63, content 650, ml 28, gates 7 | PASS | PASS |
| Browser, 407 | PASS | **FAIL**, 406 passed |

The one that failed: `release-login`, A10 in Chromium, a new test. After Sign Out the app shows the sign-in page and then loads it anew. The test only waited for the address and looked at the page in between, and on GitHub the page was replaced at that moment. Measured on the laptop in the same test: the old wait ends 0.3 s before the page has loaded, and there is only this one load. The exact error message did not appear on the laptop.

**Fix, in the tests only:** wherever a test signs out and then uses that page, it now waits until the sign-in page has loaded. Afterwards on the laptop: the 17 runs that sign out or change the student passed (Chromium and WebKit), and the four Sign Out tests of `release-login` passed 8 times each. The two rounds of the commit with this fix are on its own run page.

## Not run

- The full suite on the laptop: GitHub runs it twice.
- All lessons again: only SQL, Discovery was asked for.
- The deploy script and the content load tool, the live site and TiDB by hand.
- A real phone and Firefox: not available here.
- A real server stop while a lesson step is on its way.
