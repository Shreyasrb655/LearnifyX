# Phase 3 test report

Branch `phase3-adaptive-teaching`, 26 December 2026. The numbers below are from this laptop. The full suite on the final commit is
GitHub's run, which starts with its push. It had no result when this file was written.

## Commits

| What | Commit |
|---|---|
| Base: the corrected Phase 2 head | `9e2e429` |
| Phase 2 fixes P2-01, P2-02 | `4d60125`, `a9e521c` |
| Phase 2 fixes P2-03 to P2-05 (merged as `93af738`) | `44cc319` |
| Phase 2 fixes P2-06, P2-07 (merged as `5b298df` and `579ef09`) | `249e4c0`, `3b93d45` |
| Phase 3, help stays on the same idea (P3-01) | `d5edf59` |
| Phase 3 application, last commit (the empty page after help in a recap) | the `fix:` commit just before the one that adds this version of the file |
| Final documentation | the commit that adds this file |

Phase 3 application commits, oldest first: `d7eab9b` (rules), `20c8ea6` (content), `bb349c3` (lesson page), `381221a`
(changed examples, 11 AI chapters), `cd25549` (predictions), `16ee876` (two more changed examples),
`d5edf59` (P3-01) and the recap fix.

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

One browser test file, and the build:

```powershell
node tests/run.mjs e2e --only=concept-help
npm run build
```

## Tests by suite

**Full run on `93af738`** (before P2-06, P2-07 and P3-01), Node 24:

| Suite | Passed | Failed |
|---|---|---|
| unit | 328 | 0 |
| db | 236 | 0 |
| api | 129 | 0 |
| live | 59 | 0 |
| content | 607 | 0 |
| ml | 28 | 0 |
| e2e | 282 | 4 |
| gates | 6 | 1 |

The failures: two tests in the new `phase3-teaching.spec.mjs` read the wrong Steve bubble (the test was wrong, corrected in `bc7be04`). One 1C
hand-in timing check (991 ms, limit 690) and one ML service timeout on the roadmap page failed under the load of the full run; the gate failed on
the same ML timeouts. Those two files passed when run alone (7 of 7 and 6 of 6). They were not changed.

**Full run on `d7d1e73`** (all of Phase 2 and P3-01), stopped on request before its browser suite: unit 331, db 236, api 129, live 59, content 608,
0 failed. The ML, browser and gate suites have no result from it.

**Browser files run one by one** on the P3-01 code: phase3-teaching 4, next-idea 22, journey 18, phone-lessons 4, all passed.

**The final code** (with the recap fix): `concept-help.spec.mjs` 8 passed, build OK. Two runs before that gave
7 of 8, each time another older test in the file and never the new recap test. Both had the same cause in the test: it dropped a card before Steve
had opened the step. A step sets up its scene and speaks its first line 350 ms after it starts, so a move before that is set back and its answer is
spoken over. The tests now wait for Steve's first line before the first drop of a step; what they check is unchanged. The page has worked this way
since before Phase 3 and was not changed. Nothing else was run on it on this laptop. No full laptop run
with every suite green exists for Phase 3, so the GitHub run on the final commit decides.

Earlier runs were also stopped early to free the test database: `16ee876` (325, 235, 129, 59 and 607 passed, 0 failed) and `bc7be04`
(328, 236, 129 and 59 passed, 0 failed), both before the browser suite.

## Browser journeys

The journeys through all topics were done by Claude chat, the outside reviewer, as Shreyas arranged, not by the session that wrote this report. The planned driver
(11 topics x knowledge 30, 55 and 85) was written but not run. No numbers from Claude chat's journeys were handed over, so none are given here. Its
break test on `d7d1e73` found one fault, the empty page after help in a recap, which is fixed.

## Regression findings

- P3-01: help after the third mistake opened the wrong chapter. Fixed in `d5edf59`, see `PHASE3_FINAL_FIX_REPORT.md`.
- The empty page on the way back from help in a recap. Fixed in the last application commit, with a browser test.
- No failure of an older test was traced to Phase 3.

## Infrastructure failures

- GitHub Actions refused to run over billing until the repository became public on 26 December. The first Phase 3 run that really started is 51934121054 on `d7d1e73`; the push of the final commit replaces it.
- Two older browser checks failed under the load of the full laptop run on `93af738`, see above.
- The first try of the full run stopped while starting: the worktree had no ML Python environment. A link to the project's `ml-service/.venv` fixed it. No test was changed.

## Remaining release blockers

- A green GitHub run on the final commit. It had not finished when this file was written.
- The independent review.
- The content has to be loaded into the live database after the deploy (step 3 below).

For after the demonstration: a move made in the first 350 ms of a step that sets up its scene is lost (two taps that fast are unlikely for a student);
11 chapters without a changed example and 3 SQL chapters without a recognised misconception (`PHASE3_COVERAGE_MATRIX.md`).

## Deployment and rollback

Not deployed, and not to be deployed without Shreyas's word and a green GitHub run. When it is:

1. Merge the reviewed branch into `master` (Shreyas).
2. Deploy as usual with `deploy.ps1`, which waits for the GitHub check.
3. Load the changed content into the live database, from `backend/` with the live database settings, one call per file: `node scripts/load_content.mjs scripts/content/<file>.json` for each of the 11 `ise4_*_approaches.json` files. The tests load every content file the same way (`tests/fixtures/seed.mjs`). Phase 3's content (objectives, misconceptions, changed examples, predictions) is in the content files, so without this step the live lessons stay as before. The new page still works with the old content: it shows no objective and has fewer recognised mistakes.

Rollback: deploy the previous commit, and load the previous commit's content with the same script. Nothing in the database schema changes.

## Migration requirements

None. Phase 3 adds no table, column or migration.
