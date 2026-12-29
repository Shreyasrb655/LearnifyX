# Phase 7: verification of the last sign-in corrections (P6-04, P6-05, P6-06)

Branch `phase6-release`, compared with `d494009`. What was changed and why: `PHASE6_AUTH_FINAL_FIX.md`. The first part (P6-04 to P6-06) is commit `580041e`. The second part, one account per tab, came after its review; its code, tests and this file are in the commit that follows.

**C** = laptop, Chromium. **W** = laptop, WebKit with an iPhone's settings and a wide window. **A** = laptop, API test. **U** = laptop, unit test. **G** = GitHub (Linux, TiDB, Chromium and WebKit): the full suite, twice. The result of G is on the run page of this commit (Actions, "tests"), not in this file: https://github.com/Shreyasrb655/LearnifyX/actions?query=branch%3Aphase6-release

## The matrix of section 7

The test is `tests/e2e/release-auth.spec.mjs` unless another one is named.

| Case | Test | Result |
|---|---|---|
| L01 ordinary sign-in | every test signs in through the form; "L01, a sleeping server" | PASS, C, W |
| L02 wrong password | "L02, L10"; `release-login` A09 | PASS, C |
| L03 A's held answer after B signed in | "P6-04 as reported", A first | PASS, C, W |
| L04 the other way round | "P6-04 as reported", B first; "L04", a teacher | PASS, C |
| L05 the same student, newer session | "L05" | PASS, C |
| L06 two from one tab | "L06" | PASS, C |
| L07 repeated after a lost connection | "L07": it is not sent again | PASS, C |
| L08 answered after Sign Out | "L08"; and twice while the server still works on the Sign Out | PASS, C, W |
| L09 late registration | "L09" | PASS, C |
| L10 a failed sign-in leaves the session | "L02, L10" | PASS, C |
| L11 no Web Locks | "P6-04 as reported", without Web Locks; no code of the order uses them | PASS, C, U |
| L12 reload both tabs | at the end of the cross-tab cases (`isSignedIn`); the teacher's case reloads the teacher's tab only | PASS, C, W |
| T01, T02 ordinary "Log out all other devices" | "T01, T02" | PASS, C, W |
| T03 the new token after B signed in | "T03, P6-05 as reported" | PASS, C, W |
| T04 after the same student signed in again | "T04" | PASS, C |
| T05 after Sign Out | "T05" | PASS, C |
| T06 two at once | "T06", both orders. The two tokens are real; the test hands the answers to the pages itself | PASS, C, U |
| T07 refused | "T07". The refusal is made by the test, not by the server | PASS, C |
| T08 late 401 of the old token | "T08"; `release-login` A04 | PASS, C |
| D01 old tab, all other devices | "D01, P6-06 as reported" | PASS, C, W |
| D02 old tab, one device | "D02" | PASS, C |
| D03 the list arrives after B signed in | "D03, D04, D09, D12" | PASS, C |
| D04 a refresh starts after B signed in | the same test: no list is asked for with B's login | PASS, C |
| D05 Sign Out in the old tab | "D05" | PASS, C |
| D06 student's old tab, a teacher signs in | "D06" | PASS, C |
| D07 teacher's old tab, a student signs in | "D07" | PASS, C |
| D08 between the look and the sending | "D08": it goes out as A's | PASS, C |
| D09 between the answer and its use | "D03, D04, D09, D12"; T03 | PASS, C, W |
| D10 the same student, after a refresh | "D10" | PASS, C |
| D11 B's sessions on the server | sessions and token version in the database, before and after, in D01, D02, D05 to D08, T03 | PASS, C, W |
| D12 nothing of B's devices is shown | "D03, D04, D09, D12"; D01, D02 | PASS, C, W |

### One account per tab (second part)

A's tab stays open while B signs in in a second tab of the same browser. In every case no request of A's tab goes out with B's login.

| Case | Test in `release-auth` | Result |
|---|---|---|
| O1 "Join test" of a class test in A's old tab | "A's old tab shows a class test": no attempt for A or B, the page says why; loaded anew, B can start it | PASS, C, W |
| O2 "Start test" of a topic test | "... a topic test" | PASS, C |
| O3 the evaluation, again | "... the evaluation, again" | PASS, C |
| O4 A hands in a running topic test while B is signed in | "A is in a topic test": refused with the message, the answer stays, and it is handed in once A is signed in again | PASS, C, W |
| O5 A walks through Subjects, Progress, Profile and Home | "A walks through the old tab": the bar on every page, nothing asked, nothing of B shown | PASS, C |
| O6 a teacher's old tab, another teacher signed in | "a teacher's old tab": the announcement is not sent, its text stays; the live page connects as nobody else | PASS, C |

O1 and O2 were also seen failing on `580041e` before this correction: B got a class test and a topic test with 0%. In O4 the bell's answers are given by the test.

Not in the matrix, also tested: the form on the Profile page in an old tab; an expired login found by the sign-in page; two first sign-ins at once in a browser without a device id; `device_offer` on the server (A).

## Run on the laptop

| What | Command | Result |
|---|---|---|
| Unit tests | `node tests/run.mjs unit` | 409 of 409 with the patch as it came, 410 of 410 on the final code |
| Sign-in, API | `node tests/one.mjs tests/api/auth.test.mjs` | 21 of 21 |
| `release-auth`, C | `node tests/one.mjs release-auth.spec.mjs --project=chromium` | 34 of 34 |
| `release-login`, `release-recovery`, `second-device`, C | the same with their names | 44 of 44 |
| `release-login`, `release-recovery`, `@phone`, W | `--project=webkit-two-devices` | 17 of 17 |
| `release-auth`, `@phone`, W | the same | 5 of 5, its first run in WebKit |
| `release-auth`, `@phone`, W, 10 times | `--repeat-each=10` | 60 of 60 (6 tests) |
| The two new Sign Out tests, C, 10 times | `--repeat-each=10` | 20 of 20 |
| Production build | `npm run build` | no error |
| Lint | `npm run lint` | no error, 89 warnings (89 in `d494009`) |

For P6-04 to P6-06 the failures on `d494009` were shown before this work (23 of the first 31 tests) and not repeated. The fault found in the review was seen here: both new tests failed on the patch as it came, and pass since the correction. Nothing was skipped, loosened or run again until it passed.

### On the code with one account per tab

| What | Result |
|---|---|
| Unit tests | 410 of 410 |
| `release-auth`, `release-login`, `release-recovery`, `second-device`, C | 84 of 84 |
| `lost-reply`, `stale-page`, `one-page`, `pages`, C | 74 of 74 |
| `release-auth`, `release-login`, `release-recovery`, `@phone`, W | 25 of 25 |
| The two new `@phone` tests, W, 10 times | 20 of 20 |
| Lint; production build | no error, 89 warnings; no error |

Read in the review, without a test of its own: the time running out while B is signed in hands in once, is refused with the message and does not repeat; the requests that name their login themselves (lesson steps, Sign Out, study session) check it on their own.

## The questions of section 12

1. **Can an earlier sign-in replace a newer one?** No: L03 to L06, and the unit tests of all orders. "Newer" is the button pressed last.
2. **Can a pending sign-in bring back an account after Sign Out?** No: L08, also while the server still works on the Sign Out.
3. **Can a late registration replace another login?** No: L09.
4. **Can an old new token replace a newer account?** No: T03 to T05.
5. **Can an old Profile tab log out another student's devices?** No: D01, D02, D08, checked in the database. Nor start or hand in a test for them: O1 to O4.
6. **Can it show another student's devices?** No: D03, D04, D12.
7. **Teacher's old tab and a student, or the reverse?** No: D06, D07; two teachers: O6.
8. **Can a repeat change the account?** No: L07, and `release-login` A08 for reads.
9. **Can a 401 or 403 touch a newer login?** No: T08, and `release-login` A01, A03, A04 and its test of the evaluation 403.
10. **Can the start of the app show old details?** No: the three `release-login` tests of the start of the app.
11. **Can ordinary sign-in or Sign Out stop working?** None found: L01, T01, D10, and the whole browser suite in G.
12. **Can waiting lesson steps get lost?** Not by this: the queue is not touched, and `release-recovery` and `release-login` pass.
13. **Can test answers get lost?** Not by this: no test page is changed. A refused hand-in keeps the answers (O4); `second-device` and `lost-reply` pass.
14. **Does sign-in work after a cold start?** Yes: "L01, a sleeping server", with answers 502 made by the test.
15. **Without Web Locks?** Yes: L11; the order does not use them.
16. **Can a late device id or cookie lock somebody out?** Not by two first sign-ins at once: tested. The cookie cannot be stopped by the page, so both now hold one id.
17. **Is an old test weaker?** No: no earlier test is changed; the only changes are new tests, the file list for WebKit and the higher number of unit tests.
18. **Is scoring, mastery, reward or eligibility code changed?** No: the only server file changed is `authController.js`.
19. **Is migration 32 still safe?** Yes: it, `deploy.ps1` and `deploy_db.mjs` are the same as in `d494009`; its tests run in G.
20. **Another blocking fault from these corrections?** None known after both reviews.

## Deployment and rollback, unchanged

Backup, migration 32, code, then the 11 content files. Back: undo the content, code to `2182e98`; column and index stay. No new migration.

## Not tested

- The full suite on the laptop: G runs it.
- The live site, TiDB by hand, the deploy script and the content load tool.
- A real phone, real Safari, Firefox. WebKit here is Playwright's.
- A real sleeping server on Render: the lost answers are made by the test.
- Two tabs that write in exactly the same moment, in a real browser: only in the unit test, in all six orders.
- The limits listed in `PHASE6_AUTH_FINAL_FIX.md` stay.
