# Phase 6: final corrections

Branch `phase6-release`, from `b8d9e39`. Four findings: P6-01, P6-02, P6-03, P7-01. All four were reproduced on `b8d9e39` with new tests and are corrected. The 40 cases and the test results are in `PHASE7_FINAL_VERIFICATION.md`.

Unchanged: scoring, the 60% rule, XP, mastery, eligibility, lesson texts and looks. Nothing was deployed, and nothing was done on the live site or on TiDB.

## P6-01 and P6-02: one id for each finished step

| | P6-01 | P6-02 |
|---|---|---|
| Reproduced on `b8d9e39` | The same step played twice for more than 15 minutes; the second one arrives by a second try: 1 row instead of 2 | The second try is saved first, the first request arrives after it: 2 rows instead of 1. Eight at once: 8 rows |
| Cause | The server recognised a second try by its values, and the time is cut at 15 minutes, so two plays looked the same | Only the second try looked for the step. The first request was always added |
| Now | 2 rows | 1 row, also with eight at once |

- **Page**, `frontend/src/services/stepQueue.js`: a step gets its id (`event_id`) when it is played, before it is stored or sent. Every try carries the same id. An entry stored without an id gets one from its key.
- **Server**, `recordMission` in `backend/src/services/personalise/personaliseService.js`: one plain INSERT in a transaction. The unique index decides. If the id is there, the stored values are compared: all the same gives the usual answer, any difference gives 409 and changes nothing. Every other database error stays an error. `resend` is gone.
- **Waiting steps:** 408 and 429 now keep the step. While steps wait and the page is open, it tries again after 30 s, 1, 2 and then every 5 minutes.
- **Tests:** `tests/api/mission-events` (10 of 10 failed before), `tests/db/mission-events` (5 of 6 failed before), `tests/unit/step-queue` (13 of 18 failed before), `release-recovery`.

### Migration 32

`32_mission_event_id.sql` and `tidb_32_mission_event_id.sql`: a column `mission_events.event_id`, empty for all old rows, and the unique index `uq_me_user_event (user_id, event_id)`. Two statements, no backfill, safe to run again, also after a stop between the two. Empty ids never collide, so the live version `2182e98` works on this table unchanged. `deploy.ps1` step 3d counts the column and the index, each as added or already there, and stops before any push if one is missing. Tests: `tests/db/migrations`.

## P6-03: a reply belongs to the login it was asked with

- **Reproduced:** a step of A is on its way, A signs out, B signs in in a second tab, A's request is refused with 401. B was signed out.
- **Cause:** the page looked at the login in the browser when the reply came, not at the one the request went out with.
- **Now:** B stays signed in, and A's step waits for A.

| File in `frontend/src` | What changed |
|---|---|
| `services/session.js` (new) | The login is read in one place |
| `services/api.js` | A 401, or a 403 "evaluation first", counts only if its login is still the one in the browser. A read is not sent again with another login |
| `context/AuthContext.jsx` | A late answer to "who is signed in" is ignored if the login changed. Sign Out ends the session of this tab's student only |
| `services/personaliseService.js`, `stepQueue.js` | The login is read once, checked, and sent with exactly that request |
| `services/socket.js` | A broken live connection comes back as the same student or not at all |
| `pages/student/TopicDetailPage.jsx` | A study session starts and ends with the login of the student who opened the page |

**Test:** `tests/e2e/release-login` (new). On `b8d9e39` 14 of its first 17 tests failed. The three that passed there keep what already worked: a real 401 signs out, Sign Out while a step is on its way, and Sign Out after the same student has signed in again. The wrong-password test was added later and not run on `b8d9e39`.

**More faults of the same kind, found with these tests and corrected:** Sign Out in an old tab of A signed B out; a late refusal or late data at the start of the app; the 403 redirect; the repeated read; the live connection coming back as B; a step dropped after 429.

## P7-01: every topic of a class test is compared

- **Reproduced:** with a wrong score put in for one topic on purpose, the old `one-fact` test passes.
- **Cause:** when the score was taken out of the early reply, the test kept only the sums.
- **Now:** `one-fact` compares each topic with the saved answers and the known answers, with one partial mark among them. With the same wrong score it fails. The comparison is `tests/lib/topic-scores.mjs`, with its own unit test: the right list passes, each of ten wrong ones fails.
- **Put back too:** in `class-tests`, `monitor`, `load`, `ml` and `fair-start` the student's own score is compared again, after the results open. `grading-scores` and `lost-reply` did that already.

## Deploy and rollback

1. Backup.
2. Migration 32 (`deploy.ps1`, step 3d).
3. Code.
4. The 11 content files with the load tool.

Rollback: first the content (the load tool with `--undo`), then the code to `2182e98`. The column and the index stay.

## Known limits

- A step that arrives late gets the time it arrived.
- Mistakes (misconception events) and abandoned steps are sent once and can be lost without a connection.
- A step from a page that was opened before this release has no id. It is saved as it was before, so a second try can add a second row. The live version never sends a step twice.
- After a rollback, a page that is still open on this version may send a step twice to the old server, which does not know the id.
- In an old tab of A, reading pages, answers to videos, Steve's chat and tests still use the login that is in the browser now. A reload makes it B's tab.
- Sign Out in an old tab, after the same student has signed in again, signs that student out. This was chosen as the safer way.
- A live connection that was refused stays closed until the page is loaded again.
