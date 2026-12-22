# Review of Phase 1 (commits 066e9f3 and 67355e8)

22 Dec 2026. Read-only review of branch `phase1-fair-start`. No project code was changed.

## Verdict

Both commits are correct and stay inside the approved scope. No code changes are requested.
One test must be isolated before the branch goes through the GitHub gate.

## What was checked independently

| Check | Result |
|---|---|
| Diff of the application code in both commits | Matches the brief and the addendum |
| 50+ extra cases for the attempt rule (SQL comments, strings, WITH, comma joins, quoted names, wrong tables, repeated start node, invented actions, missing or invented columns, slider edges) | No mismatches |
| Reference answer of every SQL task in the bank | All count as attempts |
| Brief's ranking fixture | Online 13, 15, 12, 11. Offline 15, 13, 12, 11 |
| Old ML level against the current profile | Current level wins; a topic now strong is dropped; a known 0 is Weak; a weak topic missing from KNN is added |
| Unit suite, rerun on Node 22 | 150 passed, 0 failed |
| Backend and frontend copies | Identical |

Not rerun by me: the db, api, live, content, ml and e2e suites. Those results are from the implementer's report.

## The two failing tests

1. **Load test.** Not a blocker for the GitHub gate. The limit is 5 s on a developer's machine and
   10 s in CI, and the laptop measured 5.4 to 6.5 s. It also fails on the starting commit.
2. **Page overlap.** A test-isolation problem. `pages.spec.mjs` schedules a class test for every ISE semester 4
   student, and `overlap.spec.mjs` uses one of those students at the same time. Isolate the audience;
   do not loosen the overlap check.

## Correction to the report

It says a true beginner who can't make seven real attempts is locked out. In practice the rule is easier to
meet than that sounds: 9 of the 11 questions need no SQL and a wrong answer counts. The need for 1C remains,
because a beginner should not have to guess to get in.

## Small notes, no action now

- The roadmap request now also asks the ML service for the knowledge state, so it makes two calls instead of
  one. Watch dashboard load time on the Render free tier after deployment.
- Two quick, thoughtless actions still count on the robot and search questions. This was accepted.

## 1C recommendations (Shreyas decides)

The proposal is sound: a separate `self_report` column, access derived from attempts, no invented scores.

1. All "I don't know" counts as a qualifying attempt: **yes**.
2. Timer expiry with fewer than 7 dealt with counts: **no**.
3. One or two attempts: **two**, as already agreed.
4. Beginners may join class tests: **yes**.
5. Teachers see a beginner label: **yes**.

Two additions:
- The rejection page must point to the "I don't know" button, since it is the only sure way in for a beginner.
- Write `ended_by` in the same transaction as the hand-in, as the proposal says, before the rule relies on it.

## Suggested order

1. Isolate the overlap test (tests only, third commit).
2. Reviewer checks this branch.
3. Deploy 1A and 1B. No database change, and rollback is two reverts.
4. Build 1C on its own branch, since it needs a migration.
