# Bugs found by the automated test suite

Branch `test-suite`. Every bug has a test that failed before the fix. Severity: **high** = data loss, security, or a whole class blocked; **medium** = a student or teacher sees an error or a wrong value; **low** = wrong answer code or message, no harm done.

| # | Area | How to reproduce | Severity | Status |
|---|---|---|---|---|
| 1 | Sign-up | 10 or more students sign up at the same moment: each holds a database connection while waiting for another one, so the whole API hangs until it is restarted | high | fixed `de2d1b3`, tests/api/auth |
| 2 | Security | `PUT /admin/quizzes/:id` or `/admin/questions/:id` with a crafted field name runs SQL (needs a teacher account) | high | fixed `c735ef1`, tests/api/admin |
| 3 | Ids in URLs | `DELETE /admin/subjects/1abc` deleted subject 1 (the database cut the text to a number) | high | fixed `ca41178`, tests/api/probes |
| 4 | Class tests | A class of 30 presses Join together: some get an error page (database deadlock) | high | fixed `9c5c5fe`, tests/live/load |
| 5 | Teacher: students | A student added or edited by a teacher with a dotted or capitalised Gmail address can never sign in (the address was not normalised) | high | fixed `1d160fa`, tests/api/admin |
| 6 | Security | The role was read from the token, so a demoted teacher stayed a teacher until it expired | high | fixed `9e39145`, tests/api/access |
| 7 | Security | Resource links could be `javascript:` addresses | medium | fixed `1d160fa`, tests/api/admin |
| 8 | Tests | Starting a test in two tabs at once: one tab shows an error page (deadlock) | medium | fixed `38fdf5d`, tests/api/assessment |
| 9 | Old quizzes | Sending one right answer several times raised the score; two submits at once were both counted | medium | fixed `848f0d6`, tests/api/student |
| 10 | Recommendations | Opening the dashboard in several tabs at once showed the same topics several times | medium | fixed `662fac6`, tests/api/student |
| 11 | Topics | `GET /topics?subjectId=` always answered 500 (it read columns that do not exist) | medium | fixed `040c78e`, tests/api/student |
| 12 | Teacher: students | Adding a student with missing fields, or a resource without a difficulty, answered 500 | medium | fixed `1d160fa`, tests/api/admin |
| 13 | Live tests | Leaving the tab was counted out of order with the answers, so an automatic hand-in could miss the last answer | medium | fixed `f36e8cd`, tests/live/monitor |
| 14 | Errors | Broken JSON, a body over 10 MB, a broken URL, or a password that is not text answered 500 | low | fixed `48d0f74`, tests/api/probes |
| 15 | Unknown ids | Missing quizzes and questions "updated" with 200; videos, lesson profiles and test pools of unknown topics or students answered 200; a study session on an unknown topic 500 | low | fixed `c735ef1`, `d9bfa0e` |
| 16 | Lists | Negative or text page numbers went into the SQL | low | fixed `c735ef1`, tests/api/probes |
| 17 | Recommendations | `limit` was ignored for a student without an evaluation (asked 2, got 8) | low | fixed `d9bfa0e`, tests/api/ml |
| 18 | Class tests | A class test could be scheduled for a branch that does not exist | low | fixed `ae63a44`, tests/live/class-tests |
| 19 | Messages | A message or title that is not text was saved as "[object Object]" | low | fixed `ae63a44`, tests/live/monitor |
| 20 | Live tests | A malformed socket message answered with internal error text | low | fixed `f36e8cd`, tests/live/monitor |
| 21 | Migrations | The database could not be built from empty: the base tables had no migration | medium | fixed `7ead8e1`, tests/db |
| 22 | Starting levels | The ML service rounded 61.25 to 61.2 and the app to 61.3: two numbers for one student | low | fixed `05ba593`, tests/ml, tests/unit |
| 23 | Interactive tasks | One SQL-task answer such as `SELECT hex(zeroblob(400000000))` used over 1 GB: the hosted server (512 MB) would crash for everyone | high | fixed `5b2550a`, tests/api/security |
| 24 | CORS (local only) | `http://127.0.0.1.evil.example` was accepted as a local network address; production was not affected | low | fixed `a2c6988`, tests/api/security |
| 25 | Phones | Switches, icon buttons, pagers and several links were 13-40 px, under the 44 px tap size | medium | fixed `71cdaf5`, tests/e2e/pages |
| 26 | Accessibility | Labels on sign-up, sign-in, forgot and reset password were not tied to their fields | medium | fixed `827155a`, tests/e2e/journey |
| 27 | Evaluation page | Before the evaluation every page load asked a closed route (403 in the console) | low | fixed `71ac725`, tests/e2e/pages |
| 28 | Accessibility | Confirm dialogs were not announced as dialogs; close, menu and theme buttons had no name | medium | fixed `923381c`, tests/e2e/teacher |
| 29 | Accessibility | axe serious/critical on Profile, Login, Dashboard, lesson: unlabeled inputs, unnamed progress bars and buttons, low contrast red link and locked badges, names not matching visible text | medium | fixed `c61ac73`, tests/e2e/a11y |
| 30 | SQL tasks / performance | A class handing in at once started one sql.js engine per SQL answer: ~1 GB for 90 answers, the API crashed (0xC0000005) under the 30-student load test, hand-in p95 7.8 s | high | fixed `d18955a`, tests/unit/sql-runner, tests/live/load |
