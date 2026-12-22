# Phase 1 polish: report

23 December 2026 (IST). Branch `phase1-polish`, from `4b6caa7`. `phase1-fair-start` is unchanged at `4b6caa7`.
Nothing was deployed or merged. `master`, TiDB, the live site and Phase 1C were not touched.

| # | Item | Commit | Before | After |
|---|---|---|---|---|
| 1 | Dashboard when the ML service hangs | `131ff32` | lesson after 16.7 to 17.0 s | 8.7 s |
| 2 | Civil lessons on phones | `24205e7` | all 10 cut off, Send off screen | all 10 fit at 360 and 390 px |
| 3 | White square beside Steve's bubble | `5acac16` | loose square | gone; scene bubbles the same |
| 4 | Steve's sentence twice on phones | `f6c2902` | bubble and bar both show it | bar says "Hide message" |
| 5 | Steve names old topics | `eab7c68` | named DBMS topics after a move to Civil | names current topics only |
| 6 | Averages on the teacher's pages | `83e9703` | 0 and 2.53 gave 1.26 | 1.27; four more averages fixed |
| 7 | Seed scripts | `bb06fae` | demo.student: 7 real answers of 11 | 11 of 11 |

Each commit holds its own test, and each test failed on the old code first. The bubble tests of items 3 and 4 were corrected
afterwards in a separate `test(steve)` commit (see Tests).

## 1. Dashboard

**Cause.** Confirmed: knowledge (up to 8 s), then recommendations (up to 8 s again).

**Fix.** Mastery, knowledge and recommendations start together. When knowledge is stale, the page shows its own ranking at
once. A late answer may change the reasons and the rest of the list, never the lesson already on screen. The API
shares one ML call between overlapping requests for the same student. It never shares between students, or a
call started before a hand-in with a request made after it. Mastery loads once per visit instead of twice.

Milliseconds until "Start lesson" is visible, three visits each:

| ML service | Before | After |
|---|---|---|
| Just restarted | 1975, 1418, 1385 | 2095, 2676, 2197 |
| Warm | 1386, 1943, 1405 | 2025, 2041, 2024 |
| 3 s slow | 8006, 8073, 7557 | 4565, 5073, 5100 |
| **Hanging** | **16731, 16787, 16960** | **8714, 8727, 8700** |
| Off | 1010, 986, 990 | 997, 966, 992 |
| Off, nothing saved | 1010, 983, 970 | 1000, 975, 1007 |
| Wakes after 20 s (one visit) | 16805 | 8680 |

**The warm rows look slower, but the computer had slowed down between the two runs** (the same API call took about 0.7 s
in the first and 1.0 s in the second). So the warm case was timed again, old code and then new code, one straight after the
other, 8 visits each:

| Warm, back to back | Middle value | Range |
|---|---|---|
| Old code | 2537 | 2514 to 2635 |
| New code | 2015 | 2007 to 2075 |

The "just restarted" case was not repeated this way.

Knowledge requests to the ML service per visit: usually 2 instead of 3.

## 2. Civil lessons

**Cause.** Confirmed. For example, the text of topic 56 ended at 593 px on a 390 px screen, and Send at 580.

**Fix.** The column and its children may shrink to the screen. The new test opens all 10 civil and 11 ISE lessons at 360 and
390 px and looks inside the scrolling area. The shared page test has the same check. It allows a box
that scrolls by itself and a line that ends in "...".

The stricter page test also found the old quiz result page 2 px too wide at 360 px. That is fixed in the same commit.

## 3 and 4. Steve's bubble

**Causes.** Confirmed as written.

**Fixes.** The pointer is drawn only with `steve-bubble-down` or `steve-bubble-left`. The test checks that scene pointers,
vibrant and nudge colours included, are the same. On phones the bar shows "Hide message" while the bubble is open. The line is
announced once, when it arrives. `aria-expanded`, the keyboard and the bar's height are kept.
This was checked through the page's announcement area, not with a real screen reader.

## 5. Steve's topics

**Cause.** Confirmed. A student moved to Civil was told about SQL and Normalization, with an overall of 60.

**Fix.** The lists and the overall use only `eligibleTopics()`. An old lesson opened by its link still uses its own level.
If the lookup fails, Steve answers without student context.

## 6. Averages

**Cause.** Confirmed: decimals were added before rounding. Each average was compared with whole-number arithmetic on 400,000
random lists.

| Average | Wrong before | Example |
|---|---|---|
| Class test average | 4,833 | 20.13 and 45.22 gave 32.67, not 32.68 |
| Cohort knowledge and engagement | 4,228 | one decimal place |
| A student's overall knowledge | 2,416 | 58 shown for 59 |
| Difficult topics and score chips | 1,209 | 60.15 shown as 60.1 |

All now add whole units and round once. No saved score changed.

## 7. Seed scripts

**Cause.** Confirmed. With one-click wrong answers, demo.student's evaluation had 7 real attempts. The minimum is 7, so one
fewer would have rejected it.

**Fix.** Wrong answers are now real attempts. The demo script stops if its evaluation would have too few. Both scripts ran only
on the disposable database, with test names.

Two results differ from the wording of the request:

- **"Same levels as before" means before Phase 1.** Every topic level of demo.student matches what the script gave then. At
  `4b6caa7` the old script gave three different levels (SQL developing instead of weak, for one), because
  its one-click answers no longer counted. The evaluation score is 72.73%; it was 73.64% before Phase 1 and 63.64% at `4b6caa7`.
- **The four personas take no evaluation, before or now.** They pass the gate through their earlier test history. Giving them one
  would change their levels. asha stays weak at 41.5; kiran and meera have no tests. rahul's SQL level is 79 to 80, right
  at the edge of Strong, and moves with the seconds between his tests, so he can be Developing or Strong.

## Tests

All run here on the final code, with no check loosened, skipped or retried.

| Suite | Passed |
|---|---|
| unit | 232 of 232 |
| db | 9 of 9 |
| api | 112 of 112 |
| content | 539 of 539 |
| ml | 25 of 25 |
| live-tests | 22 of 22 |
| e2e | 130 of 130 |

TiDB audit: 0 errors, 0 warnings. Load test, 30 students at once: join 0.5 s, answer 2.2 s, submit 2.6 s (limit 5 s).

- Two existing tests were touched. The notice test finds Steve's line by its new marker. The unit test
  count rose from 218 to 232.
- Coverage was off here, because Node 25 on this computer crashes with it. GitHub uses Node 24 with coverage on.
- **GitHub run 21 (commit `a45ca91`) was red:** 3 of the 4 new speech bubble tests failed; every other test passed. The cause was in
  the tests. Steve greets first, and his lesson line replaces the greeting when the server answers. The tests held on
  to the greeting, and on GitHub the swap came in the middle. Delaying that answer here gave the same failures. In 1,455
  readings the bubble on the page never had a pointer; only a greeting already removed gave a false alarm. The tests
  now wait for the lesson line, with every assertion kept. They fail on the old app code with "a loose square beside
  the bubble" and "the sentence is on screen twice". No app code changed.
- **The later run numbers** cannot be inside the commit they test. They are in the reply in the project thread.
- Screenshots are in that reply too, since only `.md` files may be committed from `docs/`.

## Still wrong, not changed

1. **Some knowledge figures can still show 1 too high.** The ML service rounds a student's overall and a topic's average to one
   decimal, and the page then rounds down. 58.95 shows as 59 in the Students list and 58 on the student's own page. About
   4.6% of random lists are affected. The fix is in the ML service's output, so it needs your decision.
2. The student's Subjects pages still add decimals for their average. They are not teacher pages, so they were left.
3. An opened Steve bubble closes by itself after 3 to 7 s, which is short for a slow reader.
4. The Profile and Progress pages and the evaluation card make their own mastery request.
5. The live load test has sometimes passed 5 s on this computer in earlier runs. It did not in this one.
