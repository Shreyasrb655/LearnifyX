# Testing LearnifyX

One command runs everything, from the repo root:

```
npm run test:all
```

It builds a fresh database `learnifyx_test` from every migration plus a small fixed seed, starts the ML
service, the API and a production build of the web app on free ports, runs every suite, then prints a
summary table. Exit code 0 means every suite passed. Your own database (`learnifyx_db`), the demo
accounts and your `.env` values are never touched; the tests only read the database address and login
from `backend/.env`.

First time on a computer: `npm install` (root, `backend/`, `frontend/`), the ML venv
(`ml-service/.venv`, `pip install -r ml-service/requirements-test.txt`) and the browsers
(`npx playwright install chromium webkit`). MariaDB must be running for the local target.

## The suites

| Command | What it checks | Time (this PC) |
|---|---|---|
| `npm run test:unit` | Business rules with no server: grading of every task kind and old question types, evidence and evaluation starts, KT bands, approach for every learner type, XP, levels, late submits, paging | ~10 s |
| `npm run test:db` | Every migration from empty, twice; re-running is harmless; tidb_audit over all SQL; one page at a time on a running test, also as 1,000 random sequences (`MODEL_SEED`, `MODEL_RUNS`); two actions at the same moment on a running test | ~4 min |
| `npm run test:api` | Every API route: happy path, bad input, 401/403/EVALUATION_REQUIRED, other users' ids, paging edges, auth and device lock, rate limits, security probes, ML proxy | ~4 min |
| `npm run test:live-tests` | Class tests and the live monitor over Socket.IO: schedule in IST, join late, messages, warnings, +time, end, refresh, two tabs, double submit, 30 students at once (p95 printed) | ~2 min |
| `npm run test:content` | Every lesson x approach and misconception mini-lesson plays, every task key, evaluation items, prompts, videos, hidden topics | ~1 min |
| `npm run test:ml` | ML service (pytest): every endpoint, KT range and monotonic, evaluation starts equal Node's, at-risk/KNN shape and determinism, empty DB | ~30 s |
| `npm run test:e2e` | Browser (Playwright): every page per role at 360/390/768/1366 px, the new-student journey and two devices on one test (Chrome and iPhone WebKit), teacher class test, announcements and bell, Ask Steve, sleeping server, axe accessibility, built-app secrets | ~8 min |
| `npm run test:network` | Optional, needs the internet: every curated video still answers YouTube oEmbed. Not part of test:all | ~5 s |
| `node tests/run.mjs lessons` | Optional, long (about 40 min): all 55 lessons (11 topics, 5 ways of teaching) played to the end with wrong answers, jumps between chapters and help, on the dev server. `--width=390`, `--topics=42,43`. Not part of test:all, not on GitHub | ~40 min |
| (part of test:all) gates | Coverage gates, below | ~5 s |

Options for any of them: `--db=tidb` (a real TiDB in Docker, see CI), `--only=<text in a file name>`,
`--grep=<text in a test name>`. Example: `node tests/run.mjs api --only=auth --grep="device lock"`.

### While writing tests: serve + one file

```
node tests/run.mjs serve --web      (keeps DB, ML, API and web running; restarts the API on backend
                                     changes and rebuilds the web app on frontend changes)
node tests/one.mjs api/auth.test.mjs              (a node test file against the running stack)
node tests/one.mjs e2e/journey.spec.mjs --project=chromium   (a Playwright file)
```

Do not run another `tests/run.mjs` command while `serve` runs: each run starts by clearing test-results/.

## Live site

```
npm run test:live -- <API URL> <web URL>
```

Runs `backend/scripts/smoke_live.mjs`, `smoke_live_ui.mjs` and `check_device_reset_live.mjs` against a
deployed site, one after another, and prints PASS/FAIL per script. It asks once for a teacher login
(hidden; or set SMOKE_ADMIN_EMAIL / SMOKE_ADMIN_PASSWORD) so the scripts can delete their throwaway
accounts. The UI check takes about 12 minutes because its class test has to run its window.

## Coverage gates

`tests/gates/gates.test.mjs` runs last in `test:all` and fails when:

- an API route (generated from the routers) never got a 2xx from a test,
- a page (from the router) was not visited in the browser for its role at all four widths,
- a topic x approach, or a misconception mini-lesson, has no passing lesson test,
- a task has no passing key test,
- backend services have under 70% line coverage,
- a `.query(` / `.execute(` line in backend/src never ran (so every SQL statement ran against the test
  database, on TiDB in CI),
- the API logged a 5xx that is not expected.

Real exceptions go in `tests/gates/allow.json`, each with a `# reason`.

## CI

`.github/workflows/tests.yml` runs on every push and pull request: a TiDB `v8.5.3` service container
(what TiDB Cloud Starter reports), installs everything, runs `node tests/run.mjs all --db=tidb` and
uploads `test-results/` as an artifact (14 days). No secrets are needed: Gemini, YouTube and mail are
mocked. Budget: under 25 minutes.

## Reading the report

`test-results/` (gitignored):

- `index.html` – the summary table, with links.
- `junit/<suite>.xml` – JUnit per suite (CI and editors read these).
- `e2e/index.html` – the Playwright report; failed tests have a screenshot and the page as text in
  `e2e-output/`.
- `coverage/index.html` – backend line coverage by file.
- `a11y.jsonl` – every axe finding per page and width, of any impact.
- `.run/api.log`, `ml.log`, `web.log`, `external.log` (calls to the mocked services), `mail/` (mails the
  API sent) – what the servers printed.

## Adding a test

- A new API route: add a test in `tests/api/` (use `api()`/`ok()` from `tests/lib/client.mjs` and
  `student()`/`admin()` from `tests/lib/users.mjs`; each test makes its own users). The routes gate
  fails until a test gets a 2xx from it.
- A new page: add it to the router and it appears in `tests/e2e/pages.spec.mjs` automatically; give it
  what it needs in `fill()` if it has an id.
- A new lesson, approach or task: the content suite and the gates pick it up from the content files.
- Rules: tests never touch real data; each creates what it needs with a unique name; no sleeps longer
  than needed (move a time in the database instead, like `teacher.spec.mjs` does for a class test's
  start); a failing test is fixed in the app, not by weakening the test.

`TEST_PLAN.md` is the inventory (routes, events, pages, ML endpoints, migrations, content, scripts):
`npm run test:inventory` rewrites it.
