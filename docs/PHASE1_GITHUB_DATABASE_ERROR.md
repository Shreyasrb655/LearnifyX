# GitHub run 23: the database error

Written 23 December 2026 (IST). Not committed yet: it goes in with the next round.

## The red run

Run 23, attempt 1, `phase1-polish` at `da116ce`:
https://github.com/Shreyasrb655/Major-project/actions/runs/51330078577/attempts/1

All 1,082 tests passed. The gate "the API logged no unexpected server error" failed on this one error:

| | |
|---|---|
| Error number | 8133 (SQL state HY000) |
| Message | `data inconsistency in table: approach_choices, index: idx_ac_user_topic, index-count:1 != record-count:0` |
| Route | `GET /api/students/me/videos`, answered 500 |
| Place | `backend/src/services/videoService.js:100:26` |
| Query | `SELECT approach, rule FROM approach_choices WHERE user_id = ? AND topic_id = ? ORDER BY created_at DESC, id DESC LIMIT 1` |
| Values | test user 398, topic 50 |
| Time | 23 December 2026, 12:29:06.811 UTC (5:59:06 PM IST) |

Lines in the full log of the run (`gh run view 51330078577 --attempt 1 --log`):

- Line 2935, step "Test": the message, as the gate printed it.
- Line 2953, step "Test": the whole error with the route, number and query.
- Line 36247, step "Stop containers" (TiDB's own log):
  `[2026/12/23 12:29:06.811 +00:00] [ERROR] [reporter.go:213] ["indexLookup found data inconsistency"] [conn=2097636] [table_name=approach_choices] [index_name=idx_ac_user_topic] [index_cnt=1] [table_cnt=0] [missing_handles="[113]"]`
- Line 36248: the failed query with its values.

## The same error earlier

Run 8, attempt 1, `master` at `4dd262d`, before Phase 1:
https://github.com/Shreyasrb655/Major-project/actions/runs/50874903905

Same error number, message, route, place and query. Test user 325, topic 42. Time: 21 December 2026, 19:12:42.160 UTC, which is
22 December, 12:42:42 AM IST.

Lines in its full log (`gh run view 50874903905 --log`):

- Line 2804: the message. Line 2822: the whole error.
- Line 17630 (TiDB's own log):
  `[2026/12/21 19:12:42.160 +00:00] [ERROR] [reporter.go:213] ["indexLookup found data inconsistency"] [conn=2097326] [table_name=approach_choices] [index_name=idx_ac_user_topic] [index_cnt=1] [table_cnt=0] [missing_handles="[78]"]`
- Line 17631: the failed query with its values.

No other run from 1 to 22 has the message in its log. All were read in full (run 14 was cancelled before its tests).

## The rerun

Run 23, attempt 2, same commit `da116ce`, no code change: https://github.com/Shreyasrb655/Major-project/actions/runs/51330078577/attempts/2

Red again, 6:15 PM to 6:28 PM IST. All 1,082 tests passed, and the same gate failed on the same error number, message, route, place and query. Test user 395,
topic 45. Time: 12:55:38.323 UTC (6:25:38 PM IST). Log (`gh run view 51330078577 --attempt 2 --log`): lines 2940 and 2958 (the gate), 29279 and 29280 (TiDB's own log).

## The cause

It is a fault in the storage that TiDB uses for local testing, called unistore. The GitHub log says `"store":"unistore"`.

A read should see only rows committed before it began. When unistore reads an index from newest to oldest, it does not keep to that:

- `ReverseScan` builds its iterator first and sets the read time after that:
  https://github.com/pingcap/tidb/blob/v8.5.3/pkg/store/mockstore/unistore/tikv/dbreader/db_reader.go
- The iterator copies the read time when it is built (`readTs: txn.readTs` in `NewIterator`), and a new reader starts with the highest possible time:
  https://github.com/pingcap/badger/blob/38533b6cbf8d/iterator.go and `transaction.go` beside it
- So the index part sees rows saved after the read began. The table part uses the right time and does not. TiDB compares the two and stops with error 8133.
- `Scan`, which reads from oldest to newest, sets the time first, so it does not have the fault.

TiDB's `master` branch has the same code today, so a newer test image would not help.

TiDB numbers every read and write. The three errors fit: the read's number is always below the commit's, so it should not have seen the row.

| | Read | Insert began | Insert committed |
|---|---|---|---|
| Run 23, attempt 1 | 471342500231512064 | 471342500230987776 | 471342500231774208 |
| Run 23, attempt 2 | 471342917437620224 | 471342917437620225 | 471342917437620226 |
| Run 8 | 471303549657546753 | 471303549657546752 | 471303549657808896 |

In our app the two meet when a lesson opens for the first time: the page saves the chosen approach and asks for the videos at the same moment.

Not reproduced on this computer, which has MariaDB and no TiDB. The cause comes from the source code and the three logs.

### Why now

Both errors in run 23 fell while `tests/e2e/phone-lessons.spec.mjs` was opening the ISE lessons. That test came with the earlier polish work (`24205e7`) and opens 42 lessons for the first time
in each run. It passed without the error in runs 21 and 22. Nothing in the last round touches this read or that test.

### The live site

TiDB's documentation says TiDB Cloud keeps rows in TiKV, not unistore, so this fault should not exist there. The live database was not checked.

## Proposed smallest fix (not built)

`backend/src/services/videoService.js`, line 101: read the student's choices for that topic from oldest to newest and use the last one, instead of
newest first with `LIMIT 1`. It returns the same row, and there are only a few rows for each student and topic. No schema, score or page changes.

One new database test: begin a read, save a choice from a second connection, then run the query inside the first. On GitHub's TiDB the old query should give
error 8133 every time and the new one should not. On this computer both pass, so only GitHub can show the old query failing.

What it does not cover: the backend has about 30 other places that sort newest first, and some of them could meet the same fault on GitHub. None has in 23 runs.
Running GitHub's tests on TiKV would remove the fault for all of them, but that is a larger change to the workflow.
