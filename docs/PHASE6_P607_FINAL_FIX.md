# Phase 6: P6-07, an older Sign Out over a newer one

Branch `phase6-release`, starting commit `ffa8718`. No migration, no server change, no new storage key, nothing deployed. It is one more correction of the order of sign-ins in `PHASE6_AUTH_FINAL_FIX.md`; everything there stays as it is.

## The fault, as reported

Three tabs of one browser. A is signed in in tabs 1 and 2, tab 3 shows the sign-in page.

1. Sign Out in tab 1. Its answer is slow (N1).
2. B signs in in tab 3. The answer is slow (N2).
3. Sign Out in tab 2, done at once (N3). Nobody is signed in.
4. Tab 1's answer arrives.
5. B's answer arrives. Expected: it is not used, because N3 was pressed later. On `ffa8718`: B is signed in.

## Cause

`endLogin()` took an empty browser as permission to write its own number. In step 4 it wrote N1 over N3, so in step 5 B's N2 looked like the newest change.

## Correction

Only `frontend/src/services/session.js`:

- **`write()` is the one place that changes who counts, and it only goes up now.** It compares with `counted()` and `after()`, as everything else does, and leaves a higher number alone. So this holds for all who use it: `takeLogin`, `leaveLogin`, `endLogin`, and the repair between two tabs.
- **An older Sign Out still removes the login it was pressed for**, without touching the newer number.

The second point is where this differs from the correction in the assignment, which returns at once when a newer number counts. With that version, two Sign Outs of A are on their way, the tab of the newer one is closed, and the older one is answered: A stays signed in although Sign Out was pressed twice. The two tests for it fail with that version.

## Who else could lower the number

| Caller | |
|---|---|
| `begin()` | gives a number out, changes nothing that counts |
| `stillCounts()` | reads only |
| `takeLogin()` | asks `stillCounts()` first; now also stopped by `write()` |
| `leaveLogin()` | runs with the number it has just been given; stopped by `write()` if another tab was faster |
| `endLogin()` | the fault above |
| `renewLogin()` | never writes a number; replaces the token of the same sign-in only |
| the repair (`storage`) | wrote its own change again when it heard of an older one, without looking whether a third, newer one was there; stopped by `write()` |

## Tests

New in `tests/unit/sign-in-order.test.mjs`:

- P6-07 as reported, with a login and without one at the start, and a sign-in afterwards that works (U01, U02, U06, U08, U12).
- Two Sign Outs, and the tab of the newer one is closed.
- **All orders.** Up to four of these at once, in four tabs: B signs in, A signs in again, a refused sign-in, Sign Out in a tab of A, Sign Out in an old tab of B, "Log out all other devices". Every order in which they can be pressed and answered, 142,776 in all. After every step the login and the number that count are compared with a plain rule of a few lines, and the number may never go down (U03 to U05, U07, U10, U11). Equal numbers with different ids are in the test "a clock that is set back" (U09).

New in `tests/e2e/release-auth.spec.mjs`:

| Test | Cases of the assignment |
|---|---|
| P6-07, tab 1 gets 200 @phone | B01, B02, B07, B08, B10, B12 |
| P6-07, tab 1 gets 401 | B03 |
| P6-07, tab 1 gets no answer | B04 |
| P6-07, without Web Locks | B09 |
| P6-07, tab 2 closed before tab 1's answer | B11 |
| Two Sign Outs of A, the tab of the newer one closed, no answer from the server | invariant 18 |

B05 is the test "B signs in in a second tab while A's Sign Out is still on its way" in `release-login`. B06 is in the unit test of all orders. The browser tests check the token, the number and id that count, the page, the message, the session on the server, and every tab after a refresh.

## Results

| What | On `ffa8718` | Corrected |
|---|---|---|
| The 3 new unit tests | 3 of 3 fail | 13 of 13 in the file pass |
| The 6 new browser tests, Chromium, Linux | 6 of 6 fail | 36 of 36 (each 6 times), and once with the whole file, 46 of 46 |

On the laptop (Windows, Node 24, MariaDB), with the code of this commit; 0 failed and 0 skipped everywhere:

| What | Result |
|---|---|
| The 3 new unit tests with `session.js` of `ffa8718` | 3 of 3 fail |
| Unit suite | 413 of 413 |
| `tests/api/auth` | 21 of 21 |
| Chromium: `release-auth`, `release-login`, `release-recovery`, `second-device` | 90 of 90 |
| Chromium: `stale-page`, `one-page` | 34 of 34 |
| WebKit, the `@phone` tests of `release-auth`, `release-login`, `release-recovery` | 26 of 26 |
| WebKit, P6-07 `@phone`, 10 times | 10 of 10 |
| Lint | 0 errors, 89 warnings, as before |
| Production build | no error |

The full suite was not run on the laptop; GitHub runs it for this commit, twice ([runs of the branch](https://github.com/Shreyasrb655/LEARNIFYX/actions?query=branch%3Aphase6-release)).

The commit before, `ffa8718`: GitHub run [52611357636](https://github.com/Shreyasrb655/LEARNIFYX/actions/runs/52611357636) ended green in both rounds, 1,999 of 1,999 in each. It says nothing about this commit.

## Limits

Unchanged, see `PHASE6_AUTH_FINAL_FIX.md`. The order of writes that arrive in the very same moment is tested in the unit tests only.
