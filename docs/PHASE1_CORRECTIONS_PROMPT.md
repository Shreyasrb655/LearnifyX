# LearnifyX Phase 1 corrections: instructions for Claude Code

Approved by Shreyas, 22 Dec 2026. Read `docs/ASTRA_PHASE1_CORRECTIONS.pdf` in full: it is the
specification. This file adds what was found when its two defects were reproduced on the current branch.
Where the two differ, follow this file. It replaces the earlier request to fix only the overlap test.

## Working rules

- Stay on `phase1-fair-start` (HEAD was `d9786eb`, which adds only CLAUDE.md after `67355e8`). Preserve
  `docs/` and `.claude/`, and keep them out of commits.
- **Pushing:** CLAUDE.md applies. Push this feature branch after a commit's relevant tests pass, so the reviewer
  can see it. Never push master, force-push, merge, deploy, or run `test:live` or `smoke_live.mjs`.
- Failing test first for each defect. Only the disposable `learnifyx_test` databases and synthetic accounts.
- No schema change, no rubric, threshold or model change, no Phase 1C.

## 1. SQL sources (commit 1)

Reproduced. All of these are graded correct but not counted:

```sql
SELECT usn, name FROM (students) WHERE cgpa >= 8.0
SELECT usn, name FROM ((students)) WHERE cgpa >= 8.0
SELECT usn, name FROM (students) AS s WHERE cgpa >= 8.0
SELECT usn, name FROM (SELECT * FROM (students)) WHERE cgpa >= 8.0
SELECT usn, name FROM 'students' WHERE cgpa >= 8.0
WITH students AS (SELECT * FROM main.students) SELECT usn, name FROM students WHERE cgpa >= 8
```

- The last two are extra to the brief. SQLite accepts a single-quoted name directly in the source position, so it is a
  real source there and only there: `SELECT 'students'` or `WHERE name = 'students'` must never count. A
  name qualified with `main.` always means the real table, even when a WITH name hides it.
- `FROM (students s), (marks m) WHERE ...` must count as an attempt whatever its result.
- `WITH RECURSIVE` stays rejected: `checkQuery` blocks it on purpose.
- **Guard against the next gap.** Add a corpus of at least 30 differently written correct queries for the SQL
  evaluation items. For each, the real grader must say correct and both classifier copies must count it.
  A second corpus of non-attempts must all be rejected. Correctness is used only in the test, never in the
  classifier.

## 2. Roadmap catalogue (commit 2)

Reproduced: the API and the dashboard both return `[99]` instead of `[42]`.

- **Likely real cause.** `student_topics()` in `ml-service/app/kt/data.py` returns the student's current
  branch and semester topics plus every topic they ever answered. A student whose branch or semester
  changed can therefore be recommended an old topic. Prove or disprove this with a test student that
  answers a topic, then changes semester. Fix it in Node and the dashboard as the brief says. Leave the
  Python function alone, because the knowledge history needs those topics.
- **Unavailable is not empty.** On a failed catalogue lookup return a recoverable unavailable state, let the
  dashboard rank its own topics, and show the teacher "unavailable", not "no recommendations".
- Drop out-of-catalogue rows before the limit, on the server and again in `buildUpNext`.
- Check that a class test, a direct lesson link and the progress page still work for such a student. Report
  anything else that shows out-of-catalogue topics, without changing it.

## 3. Phone overlap (commit 3 for test isolation; a separate commit for any layout fix)

- Do the investigation in the brief. Isolation alone is not enough: a real student can get a class-test
  notice while reading on a phone.
- A notice that can be dismissed or disappears by itself may float over the page. It must not cover
  Steve's bar, its own close button, or the last control when the page is scrolled to the end.
- If it does, make the smallest layout fix using the measured `--fixed-bottom` approach already in the app.
  No redesign.

## 4. Load test and dashboard latency (measure first)

- Put the `4dd262d` worktree outside OneDrive, for example `C:\dev\learnifyx-baseline`, so syncing does not
  distort the times. Never run both copies together: they share the test database and the CPU. Remove the
  worktree when done.
- Run both on the same Node version. Use Node 24 if it is available without a system-wide install, since Node 25.6.1
  has crashed this suite before. State the version.
- Fix something only if a measurement shows one clear cause and the fix is small and safe. Hand-in locking was
  tuned earlier for TiDB, so do not restructure `submitAttempt()`. Otherwise report the timings and stop.
- For latency, count the ML calls in one dashboard load. The roadmap request now also fetches the
  knowledge state, which the page already fetches itself. Report the cost. Propose any change, but do not
  build it.

## Report

Save `docs/PHASE1_CORRECTIONS_REPORT.md` with everything on page 5 of the brief, plus:
the two SQL corpora with their results, the semester-change test, the commit ids pushed, and the
GitHub Actions result if you can see it. If you cannot see it, say so. Then stop.
