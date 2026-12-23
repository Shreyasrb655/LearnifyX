# Phase 1: the last SQL marking fix

24 Dec 2026, base `3f11f5c`. Release-blocking. Two small changes in one commit, nothing else.
Both were built in a throwaway copy and measured on Node 24.24.0 before this was written.

## 1. One slow moment must not give a right answer zero

`gradeSql()` in `backend/src/tasks/sqlRunner.js`. If the student's query times out and the task's own query then succeeds, the
student is blamed at once. A crash is tried again; a timeout is not. Reproduced on all 5 SQL tasks with
`fault({ runDelayMs: 2100, only: [0] })`: a right answer gets 0.

| Student's query | Task's own query | Second try | Result |
|---|---|---|---|
| finishes | not run | not run | graded as now |
| times out or crashes | fails | not run | `SQL_GRADING_UNAVAILABLE` |
| times out or crashes | finishes | finishes | graded from the second try |
| times out | finishes | times out | 0, as now: the query is too expensive |
| crashes | finishes | crashes | 0, as now |
| times out | finishes | crashes, or the other way round | `SQL_GRADING_UNAVAILABLE` |

One second try only. No limit changes. Everything still counts against the 20-second deadline.

## 2. The second try must not lock a student out

Each expensive answer now takes about 2 + 2 s plus three engine starts. `gradeSqlAnswers()` in `assessmentService.js` checks the answers one
after another, so a test with three of them can pass 20 s every time, and that student can never hand in:

| Engine start | Today, one by one | With change 1, one by one | With change 1, together |
|---|---|---|---|
| normal | 6.5 s | 12.7 s | 4.3 s |
| 0.8 s slower | 11.4 s | 20.0 s | 6.7 s |
| 1.5 s slower | 15.6 s | **unavailable every time** | 8.8 s |

- Check the SQL answers of one hand-in together. `SQL_WORKERS` still limits how many run at once for the whole server.
- Keep one check per question, the same ownership and status checks, and one shared deadline.
- Wait until all have ended before replying (`Promise.allSettled`), then throw the unavailable error if any had it. No worker may
  still be running for a hand-in that was already answered.

## Tests, each failing first where the behaviour changes

1. Every row of the table in part 1. The first case for all 5 SQL tasks.
2. A slow engine start, a wrong query, an invalid query and an expensive query: same result as at `3f11f5c`.
3. Three expensive answers with the engine starting 1.5 s late: handed in within the deadline, marked 0.
4. One answer unavailable among several: no score, no mastery, no points, the answers kept, and handing in again gives one result.
5. The deadline runs out during the second try: unavailable, never 0.
6. 30 students with three SQL answers each: every right answer gets full marks. Compare the time with `3f11f5c`.
7. After every case: no worker, slot or timer is left.
8. `list_sql_timeouts.mjs` still finds the right rows.

Change an old expectation only where it counts workers and the second try adds one. Explain each such change.

## Rules

- No change to limits, scoring rules, models, saved data or design. No migration, no dependency, no test switch in the app.
- Do not loosen, skip or retry any test. Run the SQL tests three times in a row without changing code, then every suite.
- Read your own diff once more and ask of each branch: can a server fault still become 0? Can a query run without end?
- The baseline is 1,161 tests. Account for every added one.
- Push once. Run GitHub twice on the same commit; both must be green.
- Do not deploy, merge, touch master, TiDB or the live site, or start Phase 1C.
- Final message under 400 words: cause, change, before and after, test counts, both runs, commit, anything still wrong.
