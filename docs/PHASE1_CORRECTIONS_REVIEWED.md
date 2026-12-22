# LearnifyX — Phase 1A and 1B corrective instructions for Claude Code

Prepared for Shreyas R B • 22 December 2026 • Shreyasrb655/Major-project

Use this as the complete replacement for PHASE1_CORRECTIONS_PROMPT.md. The earlier corrective PDF is background if available. Implement the scoped fixes and tests below. Stop before Phase 1C, merging or deployment.

## 0. Confirm the checkout and protect work

- Record branch, HEAD, working tree and origin. GitHub showed `phase1-fair-start` at `67355e8e473c05612610a266491b14e650b9c3a6`. The local prompt mentions `d9786eb`. Verify that commit and inspect its diff and CLAUDE.md locally. Do not assume it is published, reset the branch, or discard newer work.
- Use the existing feature branch. Preserve unrelated edits, docs/ and .claude/. Stage only intended code and test changes. Write the report locally under docs/ and keep it out of commits. No schema, grading rubric, model or threshold changes. No production data, real accounts, secrets, deploys, live-site smoke scripts, master writes, force pushes or merges.
- The original prompt allows feature-branch pushes after relevant tests pass. Follow Shreyas’s current authorization and applicable local CLAUDE.md. If they permit it, push only the tested feature branch after checking the outgoing diff, including any unpublished ancestor commits. If permission is unclear or instructions conflict, finish local work and leave the push pending. Never invent a remote commit or CI result.
- First reproduce defects with failing tests. Use a disposable learnifyx_test database and synthetic accounts. Fix, run targeted and related suites, inspect the diff, then commit each logical fix separately. Continue independent work if one environment-dependent check is blocked.

## 1. Fix SQL participation in both clients and server

At the reviewed revision 595 existing unit and scene tests passed. An additional 33-query probe found 32 correct results. Both participation classifiers excluded eight correct queries. One other query is a legitimate incorrect attempt. Appendix A contains the exact inputs. The core defect is that the tableRef helper accepts a name where SQLite can also accept a grouped source. Globally removing common table expression (CTE) names also hides qualified physical tables.

### Implementation

1. Update backend/src/tasks/logic/sqlTask.js. Keep meaningful() pure and spec-aware. Use the existing tokenizer, balanced depth and source positions. Read FROM, JOIN and comma-separated sources, including nested parenthesized sources, grouped joins, aliases, derived SELECTs and WITH clauses. Advance over an entire nested group and alias before continuing. Never strip parentheses indiscriminately. Preserve quoted identifiers and escaped quotes. Bound scanning by input length and guarantee forward progress on incomplete text.
2. Preserve the text of single-quoted tokens for source-position identifiers. Count FROM 'students' in this bank. Strings in projections and predicates cannot establish a source. A genuine source elsewhere still counts. For example SELECT name FROM students WHERE name = 'students' is a meaningful wrong attempt. SELECT 'students' alone is not.
3. Resolve unqualified CTE names within scope. A CTE named students must not itself count as a physical table. A physical main.students read inside that CTE still counts. Do not accept arbitrary schema prefixes merely because the final token matches. Keep existing restrictions on recursive queries, statement count and execution. Do not execute SQL or use an answer key in the participation classifier.
4. Keep separate assertions for participation and grading. A wrong result or a syntax error after a genuine source may count. Preserve the existing comment policy and worker limits. Document the existing difference where a commented query may count but the execution guard rejects comments. Do not relax the guard or silently redefine the existing participation fixtures.
5. Regenerate copies with `node backend/scripts/sync_task_logic.mjs`. Inspect generated changes. Check both meaningfulAnswer dispatchers using the real task presentation, as well as the direct helpers. Preserve topic and class-test grading.

### Acceptance

- Turn Appendix A into table-driven tests. Load TASKS by ID, compute each key once, then call gradeTask with toPresentation and the actual SQL response. For the 32 positive cases assert correctness and participation on both sides. Add a valid grouped comma join using aliases outside parentheses if verified by the grader. Preserve the separate wrong-attempt case.
- Keep tests/fixtures/meaningful.json negatives. Add bare SELECT, missing projection, unknown grouped table, a quoted table name appearing only in an expression, a comment-only table name, a CTE named students reading only constants, unsupported recursive SQL, and repeated or unbalanced parentheses without a real source. Include aliases, schema qualification and multi-table comma cases. Never execute disallowed negative inputs in the test.
- In tests/api/fair-start.test.mjs choose sql-e1 by its served identity or prompt. Use six other meaningful items outside SQL plus the correct grouped query. Leave the second SQL item blank. Expect 7/11 accepted, full credit for that item, starting knowledge 70, and matching persisted and reloaded counts. In a separate fresh attempt replace the seventh response with SELECT. Expect 6/11, no access change, no rewards and no knowledge evidence. Check the browser counter, persisted row and teacher-ended path too.

## 2. Make current eligibility authoritative throughout the roadmap

Reproduced with two controlled rows. Only topic 42 is eligible. Current knowledge is 40 for 42 and 30 for old topic 99. Give the model only topic 99 at rank 1 and request limit 1. resolveRoadmap and buildUpNext both returned [99]. The answer must be [42].

### Two distinct ways old topics return

- The recommendation path goes through ml-service/app/reco/api.py, profiles.current(), atrisk/features.py load(), and kt/data.py load_cohort(). Historical answer IDs join the current topic set. student_topics() illustrates a related rule but is not the direct call here. Preserve Python history. Prove the outward recommendation behavior with a fixture.
- backend/src/services/assessmentService.js getMasteryOverview() loads all prior topic_mastery rows, then adds missing current topics. frontend/src/components/dashboard/useDashboardData.js flattens that union. upNext.js appends these rows even without KNN. I reproduced [99] with the model unavailable and both rows in the frontend topics array. Filtering only the model list leaves this second path open.

### Implementation

1. Use a single current-catalogue rule covering branch, semester, early-semester cycle and existing visibility rules. Reuse an existing authoritative lookup where possible. In roadmapService.js build output from canonical eligible IDs and metadata. Attach matching current levels and KNN details by normalized numeric ID. Drop foreign rows first. Include eligible unranked topics. Keep fresh knowledge over stale model values, distinguish zero from null, exclude strong topics, deduplicate, group, then limit and renumber.
2. Give the dashboard an explicit authoritative list independent of the historical mastery union. One low-impact option is a current-eligibility flag on mastery rows derived from the own-subject query already performed, or an explicit current topic ID list in that response. Keep historical results intact for progress and other consumers. Ensure loading, missing and empty lists remain distinguishable. Verify the upstream metadata is actually available offline when ML is down.
3. In useDashboardData.js and buildUpNext filter BOTH incoming recommendations and the locally appended topics. Use the same current set for today’s lesson, Up next, dashboard subject paths, allStrong and empty-state logic. Use canonical subject IDs, topic links and names. Never substitute an old topic when all current ones are strong. Do not delete records or change unrelated history views.
4. In backend/src/controllers/mlController.js stop collapsing lookup errors into []. Successful empty lookup means zero eligible candidates. Failed lookup means a recoverable unavailable status. Use the existing error conventions. With a verified independent current catalogue, the dashboard may rank locally. Without one, show a retry state. Make the teacher view distinguish unavailable, empty, all strong and insufficient evidence. Review consumers of both recommendation endpoints before changing response fields.
5. Update tests/unit/rank-topics.test.mjs where stale-level tests pass eligible: [] or omit the catalogue. Supply the actual catalogue there. Keep a separate assertion for legitimate empty results. Do not erase coverage to make tests pass.

### Required regressions

- Run the 42/99 test independently against raw model data in each layer. Then test the complete API-to-UI chain. Repeat with a clean API response but mixed historical mastery, ML offline, an empty current catalogue, a failed lookup, duplicate IDs, string/number IDs, stale metadata, and all current topics strong. Assert topic 99 never appears on the current roadmap.
- Create sufficient graded history before changing semester. profiles.py currently requires 10 eligible answers for a KNN profile. Seven evaluation attempts alone may exercise only the no-profile fallback. Verify the profile actually exists, choose a weak old topic, change to a different seeded semester with known current topics, reload and record raw ML IDs, eligibility, mastery rows, API IDs and rendered links. Test the no-profile branch separately. If ML never emits the old topic in that run, retain the deterministic injected fixture and report what was observed.
- Check both student and teacher endpoints at limit 1 and normal limit. Keep existing fixture orders [13,15,12,11] online and [15,13,12,11] offline. Check progress, direct lesson entry and classroom participation for the changed student. Report other inconsistencies separately. Preserve historical access rules.

## 3. Mobile overlap and test isolation

Run tests/e2e/pages.spec.mjs and overlap.spec.mjs separately and in parallel. pages.spec.mjs schedules a class test for ISE semester 4. A different test student can share that audience. Capture route, viewport, screenshot, element bounds and notice visibility before inferring a cause.

- Isolate fixtures using a valid separate seeded audience or independent test databases. A unique login is insufficient. Do not remove tested pages, disable parallelism as the fix, skip assertions, add arbitrary waits or relax overlap detection.
- Add an intentional same-audience case. Assert the notice is actually visible before measuring. At 360 and 390 px check Steve’s bar, speech, close button and the last control at maximum scroll. Verify clickability and keyboard focus before and after dismissal, including resize. Test the normal layout without a notice too. Keep the original strict baseline. A transient notice may cover nonessential background while visible.
- If a real overlap exists, make a separate minimal UI commit using measured --fixed-bottom spacing and the actual notice height. Check that space is released after dismissal. Repeat the parallel run three times. Save traces or screenshots and report each result.

## 4. Measure performance without conflating workloads

- Compare 4dd262d with the corrected feature HEAD on the same machine, Node runtime, database engine, seed, dependencies and resource settings. Prefer Node 24 if already available. Put both comparison worktrees outside OneDrive and run serially. Keep the working checkout intact. Remove only clean temporary worktrees created for this task. Record the actual commit IDs.
- Classroom load uses tests/live/load.test.mjs with 30 concurrent students and a teacher. Warm up each checkout, then run at least three measured trials each. Copy load.json to a unique location after each run, including failures. Report join, answer and submit p95 separately per trial. Keep the existing strict limits below 5,000 ms locally and below 10,000 ms on CI. Preserve zero errors, 30 final cards, four answers each and matching scores. Do not set CI locally to change the limit.
- Investigate the slow stage with timings for connection wait, queries, grading, transaction retries and sockets as applicable. Only implement a small evidenced correction in a separate commit and repeat the benchmark. Preserve submitAttempt locking. If inconclusive, report the remaining failure and continue other checks.
- Dashboard measurement only. Compare cold, warm, slow and unavailable ML. Count actual requests to knowledge and recommendation endpoints at browser and server layers, including duplicate state requests. Measure wall time to visible lesson, error or fallback. Calls in Promise.all overlap, so do not sum them as page time. Propose any optimization without implementing it.

## 5. Deliver evidence

Check tests/run.mjs, target databases and scripts first. Run relevant focused tests, then npm run test:unit, test:db, test:api, test:content, test:ml, test:live-tests and test:e2e using the npm run prefix for each. Never run test:live or smoke_live.mjs. Keep local, CI and unverified outcomes separate. Do not double count nested suites.

Save docs/PHASE1_CORRECTIONS_REPORT.md locally. Include initial and final revisions, files, root causes, failing and passing evidence, both SQL corpora, semester-change results, notice screenshots, per-run timings, commands, counts, unresolved risks and rollback order. Identify local versus pushed commits. Report GitHub Actions for the exact pushed SHA if visible. A missing, pending or cancelled run is not a pass. Check whether a later push cancelled an earlier run. Keep the report and private data out of commits. Stop for independent review.

## Appendix A — reviewer’s SQL fixture

Use the task ID and SQL below. All entries under each task returned correct in the real result grader on the reviewed code. The marker MISS means both classifier copies rejected it before correction. PASS means both counted it. Both groups must count after correction.

### sql-e1

~~~text
PASS SELECT usn, name FROM students WHERE cgpa >= 8.0
MISS SELECT usn, name FROM (students) WHERE cgpa >= 8.0
MISS SELECT usn, name FROM ((students)) WHERE cgpa >= 8.0
MISS SELECT usn, name FROM 'students' WHERE cgpa >= 8.0
PASS SELECT usn, name FROM main.students WHERE cgpa >= 8.0
PASS SELECT usn, name FROM "students" WHERE cgpa >= 8.0
PASS SELECT usn, name FROM [students] WHERE cgpa >= 8.0
MISS SELECT usn, name FROM (SELECT * FROM (students)) WHERE cgpa >= 8.0
PASS SELECT usn, name FROM (SELECT * FROM students) WHERE cgpa >= 8.0
MISS SELECT usn, name FROM (main.students) WHERE cgpa >= 8.0
MISS SELECT usn, name FROM ("students") WHERE cgpa >= 8.0
PASS SELECT usn, name FROM main."students" WHERE cgpa >= 8.0
MISS SELECT usn, name FROM (students) AS s WHERE cgpa >= 8.0
MISS WITH students AS (SELECT * FROM main.students) SELECT usn, name FROM students WHERE cgpa >= 8
PASS SELECT usn, name FROM students WHERE cgpa>=8 AND name <> 'students'
PASS SELECT usn, name FROM students WHERE cgpa>=8 AND name <> 'O''Brien'
PASS SELECT usn, name FROM students WHERE cgpa>=8 AND name <> 'A''B''C'
~~~

### sql-e2

~~~text
PASS SELECT s.name, SUM(m.score) FROM students s JOIN marks m ON m.usn = s.usn GROUP BY s.usn, s.name
PASS SELECT s.name, SUM(m.score) FROM (students) s JOIN marks m ON m.usn = s.usn GROUP BY s.usn, s.name
PASS SELECT s.name, SUM(m.score) FROM ((students)) s JOIN marks m ON m.usn = s.usn GROUP BY s.usn, s.name
PASS SELECT s.name, SUM(m.score) FROM 'students' s JOIN marks m ON m.usn = s.usn GROUP BY s.usn, s.name
PASS SELECT s.name, SUM(m.score) FROM main.students s JOIN marks m ON m.usn = s.usn GROUP BY s.usn, s.name
PASS SELECT s.name, SUM(m.score) FROM "students" s JOIN marks m ON m.usn = s.usn GROUP BY s.usn, s.name
PASS SELECT s.name, SUM(m.score) FROM [students] s JOIN marks m ON m.usn = s.usn GROUP BY s.usn, s.name
PASS SELECT s.name, SUM(m.score) FROM (SELECT * FROM (students)) s JOIN marks m ON m.usn = s.usn GROUP BY s.usn, s.name
PASS SELECT s.name, SUM(m.score) FROM (SELECT * FROM students) s JOIN marks m ON m.usn = s.usn GROUP BY s.usn, s.name
PASS SELECT s.name, SUM(m.score) FROM (main.students) s JOIN marks m ON m.usn = s.usn GROUP BY s.usn, s.name
PASS SELECT s.name, SUM(m.score) FROM ("students") s JOIN marks m ON m.usn = s.usn GROUP BY s.usn, s.name
PASS SELECT s.name, SUM(m.score) FROM main."students" s JOIN marks m ON m.usn = s.usn GROUP BY s.usn, s.name
PASS SELECT s.name, SUM(m.score) FROM (students s JOIN marks m ON m.usn=s.usn) GROUP BY s.usn, s.name
PASS SELECT name,(SELECT SUM(score) FROM marks WHERE marks.usn = students.usn) FROM students
PASS WITH totals AS (SELECT usn,SUM(score) AS total FROM marks GROUP BY usn) SELECT name,total FROM students JOIN totals USING(usn)
~~~

### Separate participation-only case for sql-e2

~~~sql
SELECT s.name, SUM(m.score) FROM (students s), (marks m) WHERE m.usn=s.usn GROUP BY s.usn, s.name
~~~

The current SQLite worker reported “no such column: m.score”. Count the attempt. Preserve the failed grade for this result. Do not include it in the 32 correct-query assertions.

## Appendix B — negative participation checks

Use the SQL fixture for students and marks. The first 19 inputs correspond to existing SQL negative fixtures. Retain their original response types. The remaining six extend the suite. Test these with the classifiers only. Never send them to the execution worker. The array below contains complete response payloads. Both copies must reject every case.

I also reproduced a false positive. The supplied task has no database called other, yet both classifiers count SELECT name FROM other.students. Inspect the qualifier before accepting a matching table name. Preserve valid main.students references.

~~~json
[
  null,
  {
    "task": "sql_query",
    "sql": ""
  },
  {
    "task": "sql_query",
    "sql": "SELECT"
  },
  {
    "task": "sql_query",
    "sql": "SELECT FROM students"
  },
  {
    "task": "sql_query",
    "sql": "SELECT DISTINCT FROM students"
  },
  {
    "task": "sql_query",
    "sql": "SELECT 1"
  },
  {
    "task": "sql_query",
    "sql": "SELECT 'students'"
  },
  {
    "task": "sql_query",
    "sql": "SELECT name FROM teachers"
  },
  {
    "task": "sql_query",
    "sql": "SELECT name FROM unrelated WHERE note = 'FROM students'"
  },
  {
    "task": "sql_query",
    "sql": "SELECT name FROM /* students */ teachers"
  },
  {
    "task": "sql_query",
    "sql": "-- SELECT name FROM students"
  },
  {
    "task": "sql_query",
    "sql": "WITH c AS (SELECT 1 AS x) SELECT x FROM c"
  },
  {
    "task": "sql_query",
    "sql": "WITH students AS (SELECT 1 AS name) SELECT name FROM students"
  },
  {
    "task": "sql_query",
    "sql": "DELETE FROM students"
  },
  {
    "task": "sql_query",
    "sql": "SELECT name FROM students; DROP TABLE students"
  },
  {
    "task": "sql_query",
    "sql": "students"
  },
  {
    "task": "sql_query",
    "sql": "FROM students SELECT name"
  },
  {
    "task": "sql_query",
    "sql": 5
  },
  {
    "task": "agent_run",
    "actions": [
      "Suck",
      "Forward"
    ]
  },
  {
    "task": "sql_query",
    "sql": "SELECT name FROM ('teachers')"
  },
  {
    "task": "sql_query",
    "sql": "SELECT 'FROM students' FROM teachers"
  },
  {
    "task": "sql_query",
    "sql": "SELECT name FROM other.students"
  },
  {
    "task": "sql_query",
    "sql": "SELECT name FROM (('teachers'))"
  },
  {
    "task": "sql_query",
    "sql": "SELECT name FROM teachers WHERE name = 'students'"
  },
  {
    "task": "sql_query",
    "sql": "WITH students AS (SELECT 1 AS name) SELECT name FROM (students)"
  }
]
~~~
