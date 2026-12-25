# Phase 1C: "I don't know this yet" and beginner access

24 December 2026 (IST). Branch `phase1c-beginner-access`, on top of `1f87f0d` (`master`, checked before the branch was made).
Final code commit: `a22e2eb`, and after it the video fix of section 15, the old page of section 16, the one page rule of section 17 and the hand-in of section 18. Sections 1 to 14 are as they were written for `a22e2eb`, except the migration in section 5.

Nothing was deployed or merged. `master`, TiDB and the live site were not touched. No scoring rule was changed, there is one migration, no new
dependency, and no existing test was removed, skipped or loosened. No test retries by itself.

## 1. What a student sees now

- Every evaluation question has a button **"I don't know this yet"**. It is a fourth state next to untouched, in progress and attempted. Work already
  done on the question comes back when it is pressed again. Only the choice is sent, never that work.
- It does not count toward the 60% of an accepted evaluation, and it is never right or wrong.
- An evaluation that is not accepted says why and what to do next. If at least 60% of its questions were dealt with (attempted, or "I don't know"), it
  counts toward starting from the basics.
- After **two** of those the lessons open: "beginner access". The first lesson of a topic starts with the full worked example. The evaluation stays open and
  can be taken any time.
- The teacher sees "Beginner access · Evaluation pending" on the student list and on the student's page, and "I don't know" counted apart
  from answers on the live page.

## 2. Commits

| Commit | What |
|---|---|
| `6b13e5f` | Display fix 1 (A8): teacher pages readable in light and dark |
| `e1aef1f` | Display fix 2 (A8): the moon button works, and only on teacher pages |
| `9c4c932` | The brief |
| `a3ffdd7` | 1: migration 30, answer states, validation, shared rules |
| `d3ca809` | 2: hand-in, "End test", qualification, gate |
| `4dc4201` | 3: student page, drafts, live connection, recovery |
| `cc7fa32` | 4: dashboard, beginner teaching, teacher label |
| `6bd4576` | 5: deploy script step 3b, beginner journey in the live check |
| `1e64ec2` | Fault of my own display fix, found by the end-of-run check (section 11) |
| `0f772e4`, `b958d6f` | 5: the last tests of B14 and A9 |
| `a22e2eb` | The beginner's journey test in two halves (section 14) |

## 3. The gate

Read from top to bottom; the first line that fits is the answer.

| State | Lessons | When |
|---|---|---|
| `admin` | open | a teacher |
| `done` | open | an accepted evaluation. Written to the user, remembered by the server |
| `exempt` | open | let in by migration 23 because of earlier history |
| `profile_incomplete` | closed | no branch or semester yet |
| `no_content` | open | the branch and semester have no evaluation questions |
| `beginner` (new) | open, for now | two qualifying evaluations. **Nothing** is written to the user and nothing is remembered; it is read from the attempts each time |
| `required` | closed | everybody else. New: it says how many of the two evaluations are there |

A pass always comes before beginner access, so beginner access can never take one away. After a restart or on a second server the answer is the same.

## 4. When an evaluation qualifies

All of these, and two such evaluations:

1. It was not accepted, and it is finished.
2. The student or the student's own timer handed it in. A teacher's "End test" never qualifies. Who ended it is saved in the same step as the result.
3. It had at least one question.
4. `addressed_count` is there and reaches the number of attempts an accepted evaluation of that size needs (7 of 11).

`addressed_count` is written once, at the hand-in, only for an evaluation that was not accepted and holds at least one "I don't know". So blank, fragment-only and
all older evaluations never qualify, and removing a topic later locks nobody out.

| Real attempts | "I don't know" | Fragments | Result (11 questions) |
|---|---|---|---|
| 7 | 0 | 0 | accepted |
| 6 | 0 | 0 | not accepted, does not qualify |
| 6 | 1 | 0 | not accepted, qualifies |
| 0 | 7 | 0 | not accepted, qualifies |
| 0 | 6 | 0 | not accepted, does not qualify |
| 3 | 3 | 5 | not accepted, does not qualify |
| 7 | 4 | 0 | accepted |

## 5. Migration and rollback

`database/migrations/30_beginner_access.sql`, and `tidb_30_beginner_access.sql` for TiDB:

| Table | New column |
|---|---|
| `assessment_answers` | `self_report VARCHAR(20) NULL` |
| `test_live_answers` | `self_report VARCHAR(20) NULL` |
| `assessment_attempts` | `addressed_count SMALLINT NULL` |
| `assessment_attempts` | `active_page VARCHAR(20) NULL`, `current_pages VARCHAR(255) NULL` (section 17) |
| `test_live_answers` | `page VARCHAR(20) NULL` (section 17) |

No backfill. It can be run again. On a filled database, every old value of six tables is the same afterwards.

**Deploy.** `deploy.ps1` runs it as step 3b, after the backup and before the push. It stops if it does not see all six columns added or already there.

**Rollback.** Go back to `1f87f0d`; the database stays as it is. I ran the old code on the new tables: its own live check passes. A beginner is then asked for the
evaluation again, their work is kept, and an accepted evaluation from that time counts when the new code comes back.

## 6. Files

| Where | Why |
|---|---|
| `backend/src/tasks/logic/selfReport.js` (copied to the page) | one rule for what an answer is: counted, unsure or nothing, and what may replace what |
| `beginnerAccess.js`, `evaluationGate.js` | qualification and the gate |
| `assessmentService.js`, `assessmentValidators.js` | stores "unsure" and `addressed_count`, the reason for a rejection, the neutral review |
| `liveTestService.js` | "unsure" over the live connection, "End test", second device |
| `profileRules.js`, `personaliseService.js` | rule `beginner`: the full worked example |
| `monitorService.js`, `userService.js` | the teacher's label |
| `EvaluationRunner`, `EvaluationNotAccepted`, `EvaluationReview`, `attemptState.js`, `useLiveTest.js`, `AssessmentPage` | the evaluation and its results |
| `PathDashboard`, `TodayDashboard`, `gameBits`, `useDashboardData.js`, `SteveProvider`, `coachLines.js` | dashboard and Steve for a beginner |
| `BeginnerLabel`, `AdminStudentsPage`, `StudentDetailPage`, `LiveTestsPage`, `liveEvents.js` | teacher pages |
| `index.html`, `index.css`, `gameTheme.css`, `ThemeContext`, `AdminLayout`, `SettingsPage`, five monitor pages, `AdminVideosPage` | the two display fixes |
| `deploy.ps1`, `smoke_live.mjs`, `smoke_live_ui.mjs`, `page_contrast.mjs` | step 3b; the live checks cover the beginner journey and unreadable text |

## 7. Evidence for each test group

Files: **DB** `tests/db/beginner-access`, **L** `tests/db/beginner-learning`, **API** `tests/api/beginner-access`, **E2E** `tests/e2e/beginner-access`,
**J** `tests/e2e/beginner-journey`, **U** `tests/unit/attempt-state` and `self-report`, **P** `test_personalise.mjs`.

| Ids | Where | Note |
|---|---|---|
| A01 to A07 | DB | one table of 11 cases, section 4 |
| A08 to A20 | DB | sizes from 1 question up, removed questions, invented ids, a pass first |
| B01 to B08 | E2E, DB, U | every format, in a real browser |
| B09, B10 | API, DB | anything but "unsure" gets 400; topic and class tests are marked as before |
| C01 to C12 | DB, E2E, U, API | includes server clock and student at once (6 rounds), student and teacher at once |
| D01 to D11 | L, API, J, P | D07 with the ML service really switched off |
| E01 to E05 | DB; E04 also `tests/api/assessment` and `fair-start` | no points, badge or streak for a beginner; 50 points once |
| E06, E07 | API | the ML service is asked and knows nothing of it |
| E08, E09 | DB, E2E | student's result, its reload and the teacher's card count alike |
| E10, F06, F07 | DB | |
| F01 to F05 | `tests/db/migrations` | here on MariaDB, on GitHub on TiDB |
| F08, F09, F10 | the existing suites, unchanged | |
| G01 to G09 | DB, L, E2E, U | |
| G10 | DB, and measured, section 9 | |
| G11 | J | 390 and 1366 px, and 390 px without the ML service |

## 8. Before and after

| | `1f87f0d` | Now |
|---|---|---|
| A student who honestly knows nothing yet | locked out of every lesson for good | in after two honest evaluations |
| "End test" of a teacher | who ended it was saved in a second step | saved together with the result |
| An evaluation whose questions were all removed | accepted, with 50 points (0 of 0) | not accepted, no points, student not stuck |
| Teacher pages with a light computer setting | near-white text on white | readable |
| Moon button | did nothing | switches teacher pages, remembered |

**The new tests on the old code.** I ran `tests/db/beginner-access` (28 tests) with the services of `1f87f0d` on a database with the new columns: 23 fail. The 5 that pass are
the ones that say "as before": a pass comes first and pays once, topic and class tests, "End test" of other tests, exempt accounts and branches without content, queries of
the gate.

## 9. SQL and transactions

- The retry rule of `b72ff99` was not touched. An "I don't know" on an SQL question starts no SQL.
- When SQL cannot be checked, nothing is saved: no attempt counted, no access. Every answer and every "I don't know" is kept, and the retry gives one result.
- An error inside the hand-in's transaction leaves nothing behind.
- The SQL audit for TiDB: 299 files, 0 errors, 0 warnings.

Queries for each request, same small database:

| | `1f87f0d` | Now |
|---|---|---|
| Gate: student who is through | 0 | 0 |
| Gate: student who is not | 4 | 4 |
| Gate: beginner | | 4 |
| Open the evaluation | 16 | 16 |
| One live answer | 17 | 18 |
| Accepted hand-in | 40 | 40 |
| Hand-in that is not accepted | 27 | 28 |
| Start a lesson | 15 | 15, beginner 19 |
| Teacher's live page | 8 | 8 |
| Student list, whole page | 2 | 3 |
| One student's page | 1 | 2 |

## 10. Teaching a beginner

- A topic with no evidence starts with the **full worked example**, not the shorter "guided" form. A topic without one uses the fallback that was there already.
- No level or score is made up. Topics stay "Not assessed", which is not the same as a known 0.
- A topic test on a topic ends the beginner rule for that topic only. An accepted evaluation ends it everywhere and keeps lessons, topic tests and points.
- The student's own choice and exam-revision mode win.
- The order is the one everybody has: weak, developing, not assessed. Only topics of the student's own semester.

## 11. End-of-run check (A10)

| Check | Result |
|---|---|
| Server trouble as a student's mistake | none found |
| Work lost | none found; reload, second device, lost connection, lost reply, restart and 503 are tests |
| One student hurting all | 1 MB texts, a list of a million entries and 40,000 nested levels in the new fields are refused or ignored; now a test |
| Two numbers for one fact | counts agree on the student's result, its reload and the teacher's card; now a test |
| Two things at once | one result each time |
| **Can anyone get in without two honest attempts?** | No way found. But the server cannot know whether an "I don't know" is honest: two evaluations with it on 7 of 11 questions open the lessons. That is the rule of the brief |
| **Can an honest beginner still be stuck?** | Not by the gate. If a teacher ends both evaluations, those do not count and the student takes two more |
| **Can "I don't know" be read as wrong or right?** | Never as a wrong or right answer, in no reader of the answer tables. For the overall percentage see "Listed", 1 |
| **Can beginner access look like a pass, or take one away?** | No |

**Found and fixed:** the "Dark Mode" switch on the student's Settings page changed next to nothing before. My moon button fix gave that switch the
teacher pages' dark colours on student pages. It is back to what it was (`1e64ec2`), with a test that failed first.

## 12. Remaining

**Release blockers: none known.** No wrong score, wrong eligibility, lockout, lost work, double reward, corrupted knowledge or security risk is open. The one crash that is
known is described below; it was there before and has only been seen on this computer.

**Listed, not changed**

1. In an **accepted** evaluation an "I don't know" counts in the overall percentage like a question left empty: as 0 of its points. Knowledge for each topic uses only
   answered questions, so it is not affected. Leaving it out would be a scoring rule change.
2. The teacher's live card shows a "Final score" for an evaluation that was not accepted. The student sees none, and nothing uses it. Same at `1f87f0d`.
3. With the ML service off and nothing saved yet, Progress says the knowledge report is unavailable. Same at `1f87f0d`. Lessons and dashboard work.
4. Days with an evaluation that was not accepted count as active days on the teacher's page and for the learner profile, as before. The student's streak does not count them.
5. The teacher's label could stay for a beginner whose branch later loses all its evaluation questions. Rare, and only a label.
6. Some small teacher texts have a contrast between 3:1 and 4.5:1: "0/500" on announcements, the empty lists on the dashboard, "Not assessed" and some
   percentages in the monitor, "On", "since ...", and "Verify and add" on videos. Readable, below the usual 4.5:1.
7. GitHub's test database can still stop the notifications list with error 8133, and with it a whole run (section 14, run 36). Phase 1 listed about 30 such reads. Lasting ways out:
   read each of them oldest first, as was done for `approach_choices`, or let GitHub test on the storage the live database uses. Neither is in this brief.
8. The other open points of `PHASE1_FINAL_REPORT.md` still stand.

### The rare crash of Node: what is new

Phase 1 left it open. Tonight it hit this computer three times: twice in full test rounds and once in between. Twice it was the test **server** that died, once during the
test with 30 students, so every test after it failed. It is not from Phase 1C: the SQL engine's code is unchanged, and `1f87f0d` does the same.

| The same test file, again and again (Windows, Node 25.6.1) | Runs | Crashes |
|---|---|---|
| `1f87f0d`, coverage recorded | 167 | 4 |
| This branch, coverage recorded | 168 | 1 |
| `1f87f0d`, no coverage | 850 | 2 |
| This branch, no coverage | 851 | 1 |

- Recording coverage, which the test runner does, makes it about eight times more likely. It also happens without.
- **GitHub has never had it**: 32 full rounds with coverage on Linux and Node 24.24.0, no test file and no server that died. Here it is about one crash for each full round. The live
  site runs on Linux and Node 24 too, so I expect it to be safe there. That is a conclusion from the numbers, not a proof: the cause inside Node is still unknown.
- For this computer, installing Node 24 would most likely end it.

## 13. Not checked

- **The live site and the real TiDB.** Not touched, as asked. TiDB runs only on GitHub.
- **A real run of `deploy.ps1`.** `-DryRun` ran twice on the local database, when the migration still had three columns (first "3 column(s) added", then "already applied") and `-CheckOnly` once in a copy
  that points at this computer.
- **Real phones and a real class.** Browsers on one computer.

## 14. Tests

| Suite | `1f87f0d` | Now | This computer |
|---|---|---|---|
| unit | 264 | 277 | round 1 green. Round 2: one file died with the Node crash |
| db | 53 | 88 | green twice (87 in round 1, before the last test was added) |
| api | 116 | 121 | green twice |
| live | 22 | 22 | round 1 lost its server to the Node crash. Round 2 green |
| content | 539 | 539 | the same |
| ml | 28 | 28 | green twice |
| e2e | 149 | 209 | round 1 lost its server. Round 2 green with 203; the journey tests ran again after they were split |
| gates | 7 | 7 | round 2 green: every route, page and SQL statement is used by a test; services 98.1% of lines |
| **all** | **1,178** | **1,291** | |

The numbers of `1f87f0d` are from its own GitHub run 27. The 113 new ones: 13 unit, 35 db, 5 api, 60 in the browser. Two full rounds on this computer, on `0f772e4` and
`b958d6f`; after them only one test file changed. No round was free of the Node crash, so each red suite was green in the other round. That is a repeat, not a fix.

Load with 30 students at once, slowest 5%, here: join 0.2 s, answer 0.8 s, hand-in 1.5 s (at `da116ce`: 0.2, 0.7 and 1.3 s). On GitHub the hand-in took 3.4 to 4.9 s in the three
runs of `1f87f0d` and 3.7 to 4.7 s in the four with Phase 1C, so no slowdown can be seen.

Also run by hand against the test services: `smoke_live.mjs` (29 steps) and `smoke_live_ui.mjs` (24 checks), both all passed.

**Run 35 on `b958d6f` was red**, 3 of 1,285: my new journey test ran out of its 150 seconds in WebKit, the iPhone browser. I measured the evaluation page in WebKit before and
after: 215 and 226 ms for a click, the same frames per second, so the page did not get slower. The test did the longest way of a student in one go, and drew a 1366 px screen with an iPhone's
pixel density. It is now two halves with the same steps, checks and limit.

**Run 36 on `a22e2eb`, attempt 1, was red** although all 1,284 tests before the gates passed. The gate "the API logged no unexpected server error" found error 8133 three times, on
`GET /api/notifications`. It is the fault of GitHub's test database described in `PHASE1_GITHUB_DATABASE_ERROR.md`: reading an index newest first, it sees rows saved after the read began.
The database's own log shows it: the three reads have the numbers 471352834778202112, 471352834865496064 and 471352834895380481, and the insert of the row they saw began later,
at 471352835366191104. Phase 1C does not touch this query. It had never been hit before; about 50 more browser tests at the same time as class tests make it more likely. The live database
uses other storage. I changed nothing for it and ran the same commit again.

GitHub on `a22e2eb`:

| Run | Result | Tests |
|---|---|---|
| [36, attempt 1](https://github.com/Shreyasrb655/Major-project/actions/runs/51460815526/attempts/1) | red: error 8133 in GitHub's test database, see above | 1,290 of 1,291 |
| [36, attempt 2](https://github.com/Shreyasrb655/Major-project/actions/runs/51460815526/attempts/2) | **green** | 1,291 of 1,291 |
| [36, attempt 3](https://github.com/Shreyasrb655/Major-project/actions/runs/51460815526/attempts/3) | **green** | 1,291 of 1,291 |

Earlier on this branch: [35](https://github.com/Shreyasrb655/Major-project/actions/runs/51454997006) on `b958d6f`, red as described. Runs 28 to 34 were cancelled by the next push. Baseline: [27](https://github.com/Shreyasrb655/Major-project/actions/runs/51438148752) on `1f87f0d`, green.

## 15. Afterwards: the video panel did not know about beginners

Brief: `PHASE1C_VIDEO_FIX.md`. `learnerFor()` in `videoService.js` chose the approach for the videos without asking for beginner access. A beginner's lesson said "Worked examples" and the video
panel under it "Discovery", until the lesson had been opened once. After an accepted evaluation it was the other way round. I had missed this caller in Phase 1C.

**Fix:** it now asks the same question as the lesson (`onBeginnerAccess`), and a stored beginner choice ends with the beginner access. No score, level or access changes. A student who is through
the gate gets no extra query.

**Tests, all but the "as before" one failed first:** three through the API (all 11 topics before and after the lesson was opened, and the approach saved with the first watched video; topic 44 after an accepted
evaluation; everybody else as before), one on the database (the queries), one in the browser, which GitHub also runs in WebKit.

### Every place that uses the approach or the gate's reason

| Place | What a beginner gets there |
|---|---|
| `startLesson` (lesson) | The full worked example on a topic without evidence. An own choice and exam revision win |
| `switchApproach`, `getProfile` | Their own choice; "recommended" is the worked example |
| `learnerFor`: video panel, "Video for you", videos after a test, approach saved with a watched video | **Fixed here:** the same as the lesson |
| `ruleFor`, `selectApproach` | The rules themselves; `beginner` comes from the callers above, and there are no others |
| `lastChoice`, `logChoice` | The stored choice, with the rule `beginner` |
| `gatherSignals`, `episodesFrom` (what worked for the student) | Like everybody: a choice followed by a topic test counts as experience with that approach |
| `studentOverview` (teacher's "Learning approach") | The choice and its reason, as stored |
| `currentApproach`: order of a topic test's questions | See below |
| `requireEvaluation`, `evaluationGateStatus` | The lessons are open |
| `beginnerStudents` (student list, student page) | The label "Beginner access" |
| `useDashboardData` | The beginner's dashboard, the evaluation as an offer |
| `AssessmentPage`, `EvaluationNotAccepted` | "Start learning", and the evaluation stays open |
| `SteveProvider` | Steve speaks to a beginner, not to a student who still has to take the evaluation |

`backend/scripts` and the ML service use neither for a decision. `ruleFor` in `AgentWorldScene.jsx` only has the same name.

**Listed, not changed:** `currentApproach()` reads only what is stored. A beginner who takes a topic test without ever opening its lesson gets the questions in the usual order, not easy to hard; every other student without
a stored choice does too. After an accepted evaluation, a stored beginner choice keeps the order easy to hard until the lesson is opened again. Only the order is affected: the questions, marks and
results are the same.

On this computer: unit 277, db 89, api 124 and the 26 beginner browser tests (Chromium and WebKit), all green. In all there are now 1,297 tests, 6 more. The two GitHub runs are named in the final message, because adding them here would need another push.

## 16. Afterwards: an old page took the place of newer work

Brief: `PHASE1C_STALE_PAGE_FIX.md` (GPT's findings 1C-01 and 1C-02). A student uses two devices, and the page left open on the first one (A) put its old state over what the second one (B) had saved since.

| A comes back by | A's old state | Before (`bbd0e83`) | Now |
|---|---|---|---|
| Reconnecting | "I don't know" taken back, or an unfinished answer | B's newer answer lost | B's answer stays |
| Reconnecting | An older real answer | B's newer answer, or "I don't know", lost | B's stays |
| The timer running out, A open and online | Untouched | All 7 of B's answers lost, evaluation rejected | 7 handed in, accepted |
| Being loaded again | Anything the server had confirmed | B's newer answer lost | B's stays, and A shows it |
| Class test: reconnecting, or the timer | Cleared, or untouched | B's answer lost | B's stays |
| Retake of "I don't know" with lessons already open (1C-02) | | "Let's start from the basics", "Start learning" | "Your lessons are open", "Continue learning" |

**Rule:** when the page shows exactly what the server last confirmed for a question, it has nothing new, and what the server holds counts. The page remembers what was confirmed (`saved`, also in the draft), marks what it
sends again as `replay`, and its timer names the questions with nothing new (`use_saved`). The student's own hand-in is unchanged. No migration, no scoring change, no change to the SQL retry rule.

GPT's case with numbers: 7 right of 11 are 63.64%, accepted, with the same mastery and points, paid once. It is the same after A came back 0, 1, 2 and 3 times, by "End test" and by the timer.

### What I corrected in the patch

Each one has a test that failed on the patch as it was given.

| Fault in the patch | What happened | Now |
|---|---|---|
| **One device could lose its own answer.** A change reached the server, its confirmation was lost, and the student went back to the earlier answer | The page took the earlier answer for confirmed and sent it as a replay, so the server kept the change the student had taken back. `bbd0e83` did this right | While a change is on its way, the page counts the question as not confirmed (`ON_ITS_WAY`) |
| An answer entered and emptied at once on a new test, before it was sent | After a reload the empty answer took the place of B's answer | On a new test the page knows that the server holds nothing |
| A replay for a question without a saved row, at the moment B's answer arrives | The replay could overwrite it | A replay only adds a row, never updates one |
| `use_saved` was checked entry by entry before its length | A made-up list gave a reply of 1.2 MB, and `[[5]]` was accepted | At most 100 entries, whole numbers only |

### Tests

- On the old code, 10 of the 11 tests of the patch failed, and "one device alone" passed, as it should. The new "its own draft wins" in `second-device.spec.mjs` passed on the old code too.
- New: 5 unit, 7 on the database, 5 through the API and 19 in the browser, 5 of which run in WebKit too. In all there are now 1,338 tests, 41 more.
- In WebKit, here and on GitHub: one test for each way an old page comes back (reconnecting, loaded again, the timer, a class test) and the one about a lost confirmation.
- The patch's timer test had to change. It gave the old page 65 real seconds, and WebKit on GitHub needs longer for the seven answers of the other device, so the time ran out in the middle of them and the first push (`e495cda`)
  was red there. The page's clock now runs out after the seven answers are saved. The test still fails on the old code, with 0 of 7. All other tests
  of that run were green, except the last check of the server's log: one error 8133 of GitHub's test database, on the notifications list. 17 of these tests ran in WebKit there, and the run took 37 of its 40 minutes, so now it is 5.

### Listed, not changed

- The two limits listed here at first are gone since section 17: a class test answer emptied without a connection, and what an old page may still do.

On this computer everything is green: unit 282, db 96, api 129, live 22, content 539, ml 28, browser 247 (235 since), gates 7. In the full run the setup of one database file (`sql-hand-in.test.mjs`) ended without any message, so its 17 tests did
not start. That looks like the rare Node 25 crash described earlier, but I could not prove it for this one. The file then passed twice on its own, and the whole database suite passed 96 of 96. The two GitHub runs are named in the final
message, because adding them here would need another push.

## 17. Afterwards: a running test is used on one page at a time

Brief: `PHASE1C_ONE_PAGE.md` (GPT's findings 1C-03, 1C-04 and 1C-05 in `a0adedb`). Shreyas agreed to the new rule.

### Before and after

I ran the four cases in two real browsers. "Before" is `a0adedb`, "Now" is this branch.

| Case | Before | Now |
|---|---|---|
| 1C-03 A: a 7th answer taken back on the second device, then the old page's timer runs out | 7 of 11, 63.64%, accepted | 6 of 11, 54.55%, not accepted |
| 1C-03 B: the same with "I don't know this yet" | 6 attempts and 1 "I don't know", counts toward beginner access | 6 and 0, does not count |
| 1C-04: emptied without a connection, answered on the other device, opened again | 6 of 11, 54.55% | 7 of 11, 63.64% |
| 1C-05: the same in a class test | 2 of 3, 66.67% | 3 of 3, 100% |

### Causes, and why the earlier tests missed them

- **1C-03:** an answer that was emptied was treated like one that was never saved, so the old page's copy filled the gap.
- **1C-04:** a page that had fetched the newer answer was then allowed to replace it with its own old draft.
- **1C-05:** the check that stops this existed only for the evaluation.

The earlier tests had the second device give a newer *answer*. None let it *empty* one, or let the first device empty one without a connection, and none tried orders nobody had thought of.

### The rule

- The page that opened a test last is the only one that works. Any other page pauses and shows "This test is open somewhere else", the time left and "Continue here".
- The server refuses answers, position, focus, idle, leaving the window and the hand-in of a paused page. It decides this under a lock on the attempt.
- When the time is up, a paused page waits 20 seconds and asks the server to hand in what is saved. It sends no answers.
- **Emptied is not never saved.** An emptied answer keeps its row, so nobody's old copy fills it. Only where nothing was ever saved does the page's own answer stay.
- **Old drafts.** Each opening has a name, and each saved answer keeps the name of the page that saved it. A draft counts for a question only when nobody else saved that question since.

### What I corrected

Each one has a test that failed first.

| Fault | What happened | Now |
|---|---|---|
| An old draft compared answers, not who gave them | The student answered and emptied a question on the other device, or changed it and changed it back. The old offline answer came back. A change that arrived without its confirmation was lost too | The server says who saved each question last. This is the sixth column, `test_live_answers.page` |
| A paused page still sent all its answers when the time ran out | The server refused them, but the brief says it sends none | It only asks for what is saved |
| A page from before the update, without a name, was saved without the lock | It could write after a new page had read the saved answers | The same lock for every page |
| "I don't know this yet" taken back without a connection, then loaded twice (older than the patch) | The second load showed it again and hid the unfinished answer | It stays taken back |

The model test found the first and the last. For the first I had to correct its own expectation: it compared answers in the same way as the code did.

### Tests

- New in the patch: 41. Added by me: 4 (1 unit, 2 on the database, 1 in the browser). In all there are now 1,383, 45 more than before.
- **Model test:** 1,000 random sequences of two tabs and a second device, with lost connections, confirmations and replies. It passes with the seeds 20261224, 1, 500000 and 7000000.
- **The first push was red on GitHub** (`c6be593`, run 41): 1,382 of 1,383 passed, the model test did not. It was the test, not the app. The answers handed in are a JSON column, and TiDB sorts the field names in it
  (`tables` before `task`), while the test compared text. It now ignores the order of field names and nothing else: with one wrong value it still fails. The app never compares those answers as text, and the
  answers of a running test are plain text that keeps its order.
- Tests that had to change, besides those named in the brief: two that hook into the exact database call of a saved answer, the migration test (six columns), and four expectations that now say `false` where nothing was said.
- The timer test of section 16 now gives five of its seven answers without clicking. It was close to its limit in WebKit on GitHub. Its limit and its checks are the same.
- One older test of the second device closed the first page as soon as seven answers were saved, although the seventh could still be half finished on a slow computer. It now waits for seven finished answers.
- **Run 43 on GitHub (`80d5c9c`) was red**, 1,382 of 1,383. The paused page is measured at 360 px, and at that moment another test sent a class test notice to every student. The close button of that pop-up is 40 px, and the check asks for 44. The measured page now gets no notices from other tests; the check is the same. The button itself belongs to the whole app and was not changed.
- **Run 44 (`1ed6a35`) was green, and red when repeated**, 1,382 of 1,383. A test of section 16 presses "Step" and "Reset" at once and expects that nothing is saved. Here the page's connection was confirmed between the two, so the step was saved and then emptied. The app keeps that as emptied, as it should. The test now waits for the connection first. With the confirmation held back to exactly that moment I got the same result here.
- GitHub's limit for a whole run went from 40 to 60 minutes. The last runs took up to 37.

**On this computer**, on the final code: unit 287, db 114, api 129, live 27, content 539, ml 28, browser 252, gates 7, all green in one run. The new, stale page and second device
tests then passed three times in a row: 46 in the browser each time (39 in Chromium, 7 in WebKit), 24 on the database and 5 on the live connection. The GitHub runs are named in the final message, because
adding them here would need another push.

### Speed of one saved answer

Same computer, old and new code in turn, three times each. Median in milliseconds.

| | `a0adedb` | Now |
|---|---|---|
| 30 students at once | 19 to 23 | 29 to 36 |
| 30 students at once, slowest 5% | 128 to 158 | 139 to 144 |
| One student alone | 22 to 24 | 22 to 28 |

So an answer costs about 10 ms more when a class saves at once. The student does not wait for it.

### Files

`assessmentService`, `liveTestService`, `socket`, `classTestService`, the two routes and the validators on the server; `movedTest`, `TestMoved`, `useLiveTest`, `assessmentUtils`, `attemptState`,
the two runners and the two test pages; migration 30 and `deploy.ps1`. The migration was never on TiDB: `master` does not have it, and only two dry runs on this computer used it.

### What is left

- Work done without a connection on a question that somebody else changed since is replaced by the newer one. The student sees that at once.
- If the page in use has no connection when the time runs out and another page is open, what was saved until then is handed in.
- A page that was open during the deploy itself sends no name. The old rules hold for it until it is loaded again.
- From reading the code, not reproduced: two tabs of one browser opened at the same moment can both pause. "Continue here" on either goes on, and nothing is lost.
- A paused page that has no connection for more than 10 minutes after the time ran out stops asking. "Continue here" still hands in.
- Class tests: leaving the window is counted when the student comes back to that page. If they continue on another page instead, it is not counted. From reading the code; it was so before.

**Not checked:** the live site, the real TiDB, a real run of `deploy.ps1`, and real phones.

## 18. Afterwards: two things at the same moment

Brief: `PHASE1C_HAND_IN.md` (GPT's findings 1C-06 and 1C-07, and seven more faults of the same kind). On top of `31be399`.

### Cause, and why the tests missed it

The server read something first, locked the attempt later, and used what it had read. In between, a student could save an answer, or a teacher could add time. Checking SQL makes that gap up to 20 seconds long.

The earlier tests did one thing after the other. The one that did two things at once accepted an answer as "counted or ignored" and did not look whether the student had been told it was saved.

### Before and after

On `31be399` all 29 new database tests of the patch failed, each on its own check. All pass now on my computer (MariaDB); for TiDB see run 46 below.

| At the same moment | Before | Now |
|---|---|---|
| "End test", and the 7th right answer is saved and confirmed | 6 of 11, 54.55%, not accepted | 7 of 11, 63.64%, accepted |
| The time runs out, or the last warning is used, and an answer is confirmed | The answer is missing | It counts |
| An answer arrives just after the hand-in | Confirmed, not counted | Refused |
| A teacher adds time or sets warnings back while the test is handed in for that reason | "Done", but the test is over | The test goes on |
| The same, just after the hand-in | "Done", though nothing happened | "This test has already finished" |
| The page's time runs out and it has not heard of the added time | The test ends | The page takes the new time and goes on |
| 1C-07: page A reports that it was left, page B takes over first | A third warning, handed in | Still 2 warnings, the test goes on |
| 1C-06: an older answer of a page reaches the database after a newer one | The older one stays | The newer one stays |

### The rule

Whatever ends or extends a running test decides from what is true while the attempt is locked. A page numbers its answers, so an older one never replaces a newer one. There is no migration.

### What I corrected in the patch

Each one has a test that failed on the patch as given.

| Fault | Now |
|---|---|
| When SQL could not be checked at the timer's hand-in, the answers to keep were still read before the lock. An answer confirmed in between was put back to the older one. I placed it there by hand; the student's page itself sends nothing at that moment, as far as I can see from the code | Read under the lock |
| When the device's clock had jumped past the time a teacher added, the page stood at 0:00 and never handed in by itself. An evaluation has no clock on the server, so it stayed open | The timer runs out once for each time limit |

### Run 46: the patch did not work on TiDB

GitHub run 46 (`7191604`) was red: 1,417 of 1,420. Three database tests with two actions at once found a confirmed answer that was missing from the hand-in. This was a fault of the app, not of the tests.

- **Cause.** The hand-in's transaction is meant to see what others saved while it waited for the lock ("READ COMMITTED"). On TiDB that setting holds for the next statement only. The hand-in sent one more statement, "foreign key checks off", between the setting and the start. So on TiDB it ran at the default level. After it had waited for the lock it still read the answers as they were when it began. I confirmed the rule in the source code of TiDB 8.5.3, the version GitHub tests with.
- **Since when.** The order of the two statements is older than this patch. The patch is the first thing that depends on it. The live site also runs on TiDB, so there an answer confirmed at that moment would still have been lost.
- **Why it was green here.** MariaDB keeps the setting until the transaction starts, and takes its snapshot later.
- **Proof.** I made the hand-in on my computer behave as on TiDB. Two of the three tests then failed here with the same message.
- **Correction.** The setting is now the last statement before the start (`backend/src/utils/transaction.js`). Only the hand-in had the wrong order.
- **New tests.** One unit test for the order, and three database tests in which the hand-in has begun and waits for the lock while the seventh answer is saved. The first failed before the correction, the three failed with TiDB's behaviour.

### Pairs I checked

"Test" means a test holds the two at the same moment. "Tried" means I placed them there once with a script that is not kept. "Read" means from the code.

| Pair | Result | How |
|---|---|---|
| Saving an answer, and each way to end a test | Counted when confirmed, else refused | Test |
| Adding time or setting warnings back, and each way to end a test for that reason | In order | Test |
| Leaving the window, and taking over or handing in | In order | Test |
| Two answers of one page over two connections | The newer one stays | Test |
| "End test" twice, the student's hand-in and the server's clock, all at once | Handed in once | Tried |
| Opening the test on another page, and handing in | Whichever is first; the other is refused | Tried |
| Opening the test, and adding time | The page has the new time | Tried |
| The last warning, and the student's own hand-in that had already begun | The student's hand-in counts | Tried |
| Starting two tests at once; checking an answer while it changes | Locked, or compared again before writing | Read |
| A teacher's message, and handing in | "Sent to 1", but the student does not see it any more | Tried, **open** |
| Setting warnings back just after one was counted | The student can see "warning 0" for that one. The count is right | Tried, **open** |
| Two reports of leaving the window at once | Both say 2 instead of 1 and 2. The count is right | Tried, **open** |
| Moving to a question, and handing in | A leftover line in the log of the test. No effect on the result | Tried, **open** |

The four open ones change no answer, score, time or warning count, so I left them. Planning of class tests was not touched, as asked.

I also checked that a hand-in takes at most two rounds and cannot run twice, that nothing waits for a second database connection while it holds the lock, and that the seed scripts do not use `submitAttempt`.

### Also changed

The close button of pop-up notifications is 44 px instead of 40.

### Tests

Full run on my computer at `7191604`: **1,420 of 1,420**. Before it was 1,383.

The TiDB correction adds 4 tests, so a full run is now **1,425**: unit 289 (one more for the ports, see below), database 148, API 129, live 27, content 539, ML 28, browser 258, gates 7. With it, the unit tests and the file with the new database tests passed here. The full run on my computer and two rounds on GitHub were still going when this was pushed, as asked. Their results are in my final answer.

New in all: 34 database tests, 6 browser tests and 2 unit tests, of which 5, 1 and 2 are mine. From now on one push runs both GitHub rounds side by side.

**Run 47 (`64b3189`), round 2, stopped before any test ran.** The test runner picks a free port for each of its servers before any of them starts. GitHub's computer offered the port 44597 twice, so the API and the web server got the same one and the web server could not start. This is a fault of the test runner, not of the app. It now never gives out a port twice, with a unit test that failed first. I stopped round 1 with the next push. The app's code is the same as in `64b3189`.

Before that, the new database tests, the two related database files, the live tests and four browser files ran three times under load, and the random sequences with three different seeds. The new tests passed every time.

**Five older browser tests of section 16 failed in two of those three rounds.** They clicked, waited a fixed 1.5 seconds, and then looked in the database. On the busy computer the click was not saved yet. To prove it I held back every message of the page by 0.9 seconds: exactly these five fail, on the same checks. They now wait until the server has answered everything the page sent. With the same delay all five pass, and the file passed with 6 tests at a time. What they check is unchanged, and the app was not changed for it.

### What is left

- The four small ones in the table.
- If the last SQL answer changes twice while the test is handed in, it is checked under the lock. That student's other actions wait for it, at most 20 seconds. Other students do not.
- The numbers of the messages are kept in the server's memory. That is right as long as Render runs one server.

**Not checked:** the live site, the real TiDB, and real phones.

## 19. Afterwards: the order of answers and hand-ins

Brief: `PHASE1C_ORDER.md` (GPT's findings 1C-08 and 1C-09, and three more faults of the same kind). On top of `970d982`.

### Reproduction

I ran the new database test file alone on `970d982`, before the patch: **60 of its 63 tests failed**, as the brief says. The other three describe what was right before and must stay so.

### Before and after

All of it is about a hand-in whose SQL takes a moment or cannot be checked. In the second case the server keeps the answers of the hand-in.

| | What happens | Before | Now |
|---|---|---|---|
| 1C-08 | An answer sent before the hand-in arrives after the hand-in was kept | The older answer replaces the newer one | The newer one stays. The page is told `superseded` and does not take the older one for saved |
| 1C-09 | An answer is changed and confirmed while the SQL of the hand-in runs | Keeping the hand-in puts the older answer back | The confirmed one stays |
| 3 | The same, but the hand-in works | The confirmed answer is missing in the result | It counts |
| 4 | The live connection is lost at the hand-in that is kept, and the student goes back to the answer before, or marks "I don't know this yet" | The server can hold something else than the page shows | The server gets what the page shows |
| 5 | An older hand-in arrives after a newer one was kept | Its older answers replace the newer ones | What the newer one kept counts |

### Cause

A page numbered its answers, but not its hand-in. The server guessed the hand-in's place from what had arrived until it was kept. An older message that had not arrived yet looked newer, and a newer one that had arrived looked older.

### The rule

A page numbers everything it sends about its answers, also its hand-in, from one count. For each question the highest number counts. The server reads and changes the numbers while the attempt is locked, before the commit, and takes them back when the transaction fails.

While the hand-in is on its way the question cannot be changed. After a failure everything can be used again, and the page sends every answer once more. The rule on the server does not depend on this.

### What I corrected in the patch

Each one has a test that failed on the patch as given.

| Fault | Now |
|---|---|
| **When the database undid the saving of an answer to try it again, the answer still looked saved during the pause.** A hand-in at that moment used the older saved answer instead of the one the student handed in. TiDB undoes a transaction like this more often than MariaDB: write conflicts, a changed schema, a lock tried too often | The number is taken back at once, before the lock is given up and before the pause (`undone` in `backend/src/utils/transaction.js`). The same for a hand-in that is being kept |
| **Several answers to one question wait, and some fail.** The server remembered only the highest number and the one before it. An answer that had failed could keep out a good older one, and an older one could replace a newer one that was saved | The server remembers every number that arrived, and forgets one that was not saved |

### Reviewed without a finding

- **TiDB.** What is saved is read after the attempt is locked, in a transaction at "READ COMMITTED", so it is the state of that moment (the rule from run 46). The patch adds no SQL statement of a new kind. The hand-in reads the saved answers under the lock only if there is a newer one or the timer handed in.
- **A valid answer taken for an older one.** Every opening of a test has a new random name, also "Continue here" and a second tab, and its numbers begin from nothing. After a restart the server knows no numbers, so nothing is refused.
- **The timer's hand-in.** The list of settled questions is made before the hand-in gets its number, so it is still the right one.
- **All callers** of the two functions: the answer message, the hand-in, and the page that was paused. The last one sends no number and uses only what is saved.

### Files

Server: `liveTestService.js`, `transaction.js`, `assessmentController.js`, `assessmentValidators.js`. Page: `useLiveTest.js`, `AssessmentRunner.jsx`, `EvaluationRunner.jsx`, `assessmentService.js`.

**Migration:** none. No new column and no new dependency. **Going back:** the version before. A page from before this version sends no number with its hand-in and is still served.

Not changed: scoring, the 60% rule, SQL grading and its retry.

### Tests

New: 65 database tests in `tests/db/hand-in-order.test.mjs` (2 are mine) and 5 browser tests in `tests/e2e/hand-in-editing.spec.mjs`. A full run is now **1,495**: unit 289, database 213, API 129, live 27, content 539, ML 28, browser 263, gates 7.

Two older tests changed with the patch: the exact list of fields of a hand-in in `stale-page.spec.mjs` has `no` in it, and `tests/live/one-page.test.mjs` tries wrong values for `no` too. Nothing was loosened, skipped or retried.

Before the push, on my computer (MariaDB), all passed: the new database tests 65 of 65, with 300 random pages instead of 40; `under-the-lock` 34, `two-at-once` 12, `one-page` 17 and `one-page-model` 1; the live `one-page` file 5; the browser files `hand-in-editing`, `one-page`, `stale-page` and `time-added` 52 of 52, in Chromium and iPhone WebKit; the frontend build and `git diff --check`.

After the push, on `d91a1b8`:

- **GitHub run 49, on TiDB: both rounds green, 1,495 of 1,495 each.**
- **My computer (MariaDB):** every suite passed except the unit tests, where the file `sql-grading.test.mjs` stopped after half a second without a message from any test. Repeated alone three times it passed, and all unit tests passed on a second run, 289 of 289. It looks like the known rare crash of Node 25 on this computer, but I did not catch its exit code this time, so that is not proven. GitHub uses Node 24.

### What is left

- The four small ones of section 18.
- If the commit of an answer itself fails while a hand-in waits for the lock, there is a very short moment, until the server hears of the failure, in which that hand-in can use the answer saved before. The student was not told that the new one is saved.
- The numbers are kept in the server's memory. That is right as long as Render runs one server.

**Not checked:** the live site, the real TiDB, and real phones.

## 20. Afterwards: the order survives a restart

Brief: `PHASE1C_LAST.md` and `PHASE1C_DEFINITIVE.md` (GPT's findings 1C-10, 1C-11 and 1C-12). On top of `1a44468`. Not deployed, not merged.

### The three findings, reproduced on `1a44468`

I put the server and page of `1a44468` back and ran the new tests on them. All three findings are real.

| | Steps | On `1a44468` | Now |
|---|---|---|---|
| 1C-10, A | Hand-in 15 is kept because SQL cannot be checked. The server process is killed and started again. Answer 13, sent before, arrives. The teacher ends the test | The older answer replaces the kept one and is graded | It is refused as `superseded`; the kept one is graded |
| 1C-10, B | The same with an older hand-in, 14, while SQL works again | The older hand-in is graded | What hand-in 15 kept is graded |
| 1C-11 | Answer 2 waits for the database, answer 3 arrives. 2 gets its turn, then 3 fails for good | Neither is saved: 2 gave way to an answer that never was | 2 is saved |
| 1C-12 | A question never answered is marked "I don't know this yet" and handed in without a live connection. The hand-in is kept, and the mark is taken back within 0.7 s | The server keeps "I don't know this yet" after the connection is back | The server has it cleared |

Restart tests on `1a44468`: 23 of 32 fail. Now: 32 of 32 pass, in the evaluation and in class tests.

### Causes

- **1C-10:** the numbers were kept in the server's memory. After a restart it knew none.
- **1C-11:** a number counted from the moment its message arrived, not from the moment it was saved.
- **1C-12:** the page did not know that a hand-in may have saved something for a question it had never sent by itself, so it had nothing to clear.

### The rule now

The numbers are kept in the database, next to what they belong to:

- `test_live_answers.answer_no`: the number of the message this row holds, also for an emptied answer.
- `assessment_attempts.hand_in_no`: the number of the last hand-in that was kept. It counts for every question, also one without a row.

An answer is older when its number is not higher than either of the two. Both are read and written in the same transaction as the answer, while the attempt is locked.

- **A failed save cannot stand in the way of a good one:** the database undoes the number together with the answer.
- **A restart cannot bring old work back:** nothing the order depends on is in memory.
- **The same answer again with a higher number** keeps the higher number, so a different one in between still counts as older.
- **The same number with another answer** is refused, and the page is not told that it is saved.
- **Another page takes over:** both numbers are emptied in the same transaction, so the new page begins from 1. The old page is refused by name, whatever its number is. The answers stay.
- **The same page connects again:** the numbers stay.

On the page: after a hand-in, every question counts as "the server may hold something", so a mark that is taken back is sent as a clear. Nothing is queued in a lost connection; when it is back, the page first says that it is there and then sends what it shows.

### Pages from before

| Page | What happens |
|---|---|
| Sends no page name and no numbers (the live version `1f87f0d`) | Served as before, without an order |
| Numbers its answers but not its hand-in | The hand-in comes after everything that had arrived or was saved when it came in |
| Sends an answer without a number where a numbered one is saved | Changes nothing |
| A test that runs while the columns are added | Both are empty: nothing is refused, and the order counts from the next message |

### Migration 31

`31_answer_order.sql` and `tidb_31_answer_order.sql`: the two columns above, `BIGINT NULL`, no default, nothing filled in, safe to run again. **Migrations 30 and 31 are both not on the live database yet.** `deploy.ps1` runs 31 in a new step 3c, after 30 and before anything is pushed, and stops unless exactly two columns were added or are already there.

### What else I found

- **A fault of my own, taken back.** `9f2eda5` also refused every message without a number once a hand-in had been kept. The full run showed that this broke how older pages are served: one existing database test failed. `dc0efc3` takes the rule out, so the server is that of `a1671cb` again. I had run only the new tests of that file before the push, not the whole file.
- **GitHub run 50** (on `1a44468`, a commit with only the report) was red because of two tests, not the app. One sent three answers at once and expected them in order; it stopped the same way on my computer. The other measured the dashboard while it still said "Loading". Both now wait for the exact moment. No check was loosened.

### Tests

New tests are in `tests/live/restart.test.mjs` (32, with a real server process that is killed), `tests/db/hand-in-order.test.mjs`, `tests/db/migrations.test.mjs` and `tests/e2e/hand-in-editing.spec.mjs`.

| Group of the brief | Where it is tested |
|---|---|
| A, restart | `restart.test.mjs`: A01 to A14, also killed during the SQL and just after a hand-in was kept |
| B, failed and waiting saves | `hand-in-order`: 1C-11, "several messages wait", "the database undoes", "different questions", "two connections", "a number that is none" |
| C, kept hand-ins | `hand-in-order`: 1C-08, 1C-09, older, newer, three times, twice at once, "not kept", ended or taken over meanwhile |
| D, "I don't know" and offline | `hand-in-editing` (1C-12 and lost connection), `one-page` (1C-03 to 1C-05), `beginner-access` (G01, G02), `stale-page` |
| E, pages | `one-page` (database, live and browser), `one-page-model`, `restart` (new page), "undoes a takeover" |
| F, results | Every `hand-in-order` test ends in one of six ways in turn and compares the saved answer, the graded answer, the marks, the status, the knowledge and double rows |
| Section 15, beginner access | `beginner-access` A01 to A20 and G05, G06; `beginner-learning` for the worked example |

**Random tests.** A new one plays two questions, three pages in turn, failed and repeated saves, repeated messages and servers that are replaced. It works out the expected answers from what was confirmed, not with the server's rule, and prints the seed and every step when it fails. I put four faults into the server on purpose: the random test found two, and the exact tests found the other two.

**Results on `dc0efc3`, the final app commit.** 44 tests more than in section 19: 10 database, 32 live, 2 browser.

| Suite | GitHub run 54 on TiDB, round 1 | Round 2 | My computer (MariaDB) |
|---|---|---|---|
| Unit | 289 | 289 | 289 |
| Database | 223 | 223 | 223 |
| API | 129 | 129 | 129 |
| Live | 59 | 59 | 59 |
| Content | 539 | 539 | 539 |
| ML | 28 | 28 | 28 |
| Browser | 265 | 265 | 265 |
| Gates | 7 | 7 | 7 |
| **Total** | **1,539 of 1,539** | **1,539 of 1,539** | **1,539 of 1,539** |

Earlier runs: 50 on `1a44468` was red (two tests, see above). 51 on `b655d49`, 52 on `a1671cb` and 53 on `9f2eda5` were stopped by the next push, so they prove nothing. The full run on my computer on `9f2eda5` was red with one database test, for the fault of my own above.

### Speed

30 students at once, 540 answers a round, three rounds each on my computer, middle value in each round:

| | `1a44468` | Now |
|---|---|---|
| Saving an answer | 130 to 135 ms | 112 to 127 ms |
| Handing in | 229 to 289 ms | 244 to 305 ms |

The difference is within what the rounds differ by themselves. Each hand-in makes one more small query. All new queries look up one attempt by its key.

On GitHub, with TiDB, the load test (30 students at once, slowest 5% begin here) was slower than before:

| | Run 49, both rounds | Run 54, both rounds |
|---|---|---|
| Joining | 836 and 783 ms | 1,238 and 1,264 ms |
| Saving an answer | 2,419 and 1,864 ms | 2,700 and 2,882 ms |
| Handing in | 3,971 and 3,511 ms | 4,507 and 4,650 ms |

Joining rose the most, and this change adds nothing to a first join, so at least a part is GitHub's computer. Two runs on different days cannot say how much is the change. The limit of the test is 10 seconds.

### What is left

- **Going back to `1f87f0d` during a running test:** that version does not write numbers, so the order does not count until the student opens the test again.
- **A hand-in without a number** uses the highest number that this server process has seen. After a restart only what was saved counts. Only pages from before section 19 send one, and those were never live.
- **An answer without a number to a question that has no saved answer** is accepted, also after a hand-in that was kept. No version of the page mixes messages with and without numbers in this way.
- A change made without a connection is lost if the page is closed and its draft is gone too, as before.
- The four small ones of section 18.
- Two limits of section 19 are gone: the short moment after a failed commit, and the need for a single server.

**Not checked:** the live site, the real TiDB, real phones, and `deploy.ps1` as a whole. I tested only its new step, on a throwaway database.

**A mistake of mine:** the first time I tested that step, the file's own `USE learnifyx_db` line sent it to the local development database. It added the two empty columns there and changed no row. They are still there.

### Deploy and going back

1. Deploy with `deploy.ps1` as usual. It makes a backup, runs 29 (already there), 30 and 31, and only then pushes. The old version keeps working in between: I ran the load test with the server code of `1f87f0d` on a database with 30 and 31, and it passed.
2. Pages that are open during the deploy are served as in the table above.
3. To go back, use Render's rollback to `1f87f0d`. No database change is needed; leave the columns.

### Commits

| Commit | What |
|---|---|
| `0b138ee` | The tested first step: only a saved answer is in the way of an older one (1C-11), 1C-12, and nothing waits in a lost connection |
| `a1671cb` | The order in the database, migration 31, step 3c, restart tests (1C-10) |
| `9f2eda5` | The rest of the tests, and a rule that was wrong |
| `dc0efc3` | Takes that rule out: **the final app commit** |
