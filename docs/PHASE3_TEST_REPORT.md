# Phase 3 test report

Branch `phase3-adaptive-teaching`. All runs are on this laptop. GitHub Actions does not run at the moment: GitHub refuses
every run on this account over billing ("recent account payments have failed or your spending limit needs to be increased").
As the start file says, the full local run with Node 24 stands in for it until that is fixed.

## Commits

| What | Commit |
|---|---|
| Base: the corrected Phase 2 head | `9e2e429` |
| Phase 2 fixes P2-01, P2-02 | `4d60125`, `a9e521c` |
| Phase 2, three more fixes (merged in) | PENDING |
| Phase 3 application, last commit | PENDING (`16ee876` before the merge) |
| Final documentation | the commit that adds this file |

Phase 3 application commits, oldest first: `d7eab9b` (rules), `20c8ea6` (content), `bb349c3` (lesson page), `381221a`
(changed examples, 11 AI chapters), `cd25549` (predictions), `16ee876` (two more changed examples).

## Environment

| | Version |
|---|---|
| Node | 24.24.0 (`C:\Users\Shreyas\lx-node24`), not the laptop's default 25.6.1 |
| Playwright | 1.66.0, Chromium |
| Database | MySQL Server 8.0 on this laptop, database `learnifyx_test`, built fresh by the runner |
| Python (ML service) | the project's `ml-service/.venv` |
| OS | Windows 11 |

No production or TiDB database was used. All students are made by the tests in `learnifyx_test`.

## Commands executed

```powershell
$env:PATH = "C:\Users\Shreyas\lx-node24\node_modules\node\bin;" + $env:PATH
node tests/run.mjs all
```

Per change, while writing it (Node 24):

```powershell
node --test frontend/src/components/scene/approach/approach.test.mjs
node --test frontend/src/components/scene/scene.test.mjs
node --test tests/unit/existing.test.mjs
```

Browser journeys: `node tests/run.mjs serve`, the Vite dev server on port 5191 with `VITE_PROXY_TARGET` set to the test API,
then the journeys driver at 1366 x 768 and at 390 px.

## Tests by suite

PENDING: the full run on the merged code.

First full run on `16ee876` (Node 24, 26 Dec, 13:30 IST), stopped on purpose before the browser suite so the Phase 2 thread
could use the test database: every suite that finished passed (325, 235, 129, 59 and 607 tests, 0 failed).

## Browser journeys

PENDING.

## Regression findings

PENDING.

## Infrastructure failures

- GitHub Actions refuses to run over billing (runs 51912654750 and 51913102510 ended in 7 to 10 seconds). No GitHub run exists for Phase 3.
- The first try of the full run stopped while starting: the worktree had no ML Python environment. A link to the project's `ml-service/.venv` fixed it. No test was changed.

## Remaining release blockers

PENDING.

## Deployment and rollback

Not deployed, and not to be deployed without Shreyas's word and a green GitHub run. When it is:

1. Merge the reviewed branch into `master` (Shreyas).
2. Deploy as usual with `deploy.ps1`, which waits for the GitHub check.
3. Load the changed content into the live database, from `backend/` with the live database settings, one call per file: `node scripts/load_content.mjs scripts/content/<file>.json` for each of the 11 `ise4_*_approaches.json` files. The tests load every content file the same way (`tests/fixtures/seed.mjs`). Phase 3's content (objectives, misconceptions, changed examples, predictions) is in the content files, so without this step the live lessons stay as before. The new page still works with the old content: it shows no objective and has fewer recognised mistakes.

Rollback: deploy the previous commit, and load the previous commit's content with the same script. Nothing in the database schema changes.

## Migration requirements

None. Phase 3 adds no table, column or migration.
