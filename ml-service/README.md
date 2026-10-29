# LearnifyX ML service

A small FastAPI app that holds the Python ML features (knowledge tracing first,
later the shared models for the other ML work). It reads the same MySQL/MariaDB
database as the Node backend and runs fully offline on localhost.

The browser never talks to it directly. The Node backend proxies `/api/ml/*` to
it behind the normal JWT auth, so keep it bound to `127.0.0.1`.

## Setup (once)

Needs Python 3.11+ (developed on 3.14).

```powershell
cd ml-service
python -m venv .venv
.venv\Scripts\python -m pip install -r requirements.txt
```

## Configuration

No credentials live in this folder. On start the service reads, in order:

1. the process environment
2. `ml-service/.env` (optional, gitignored)
3. `backend/.env` (gitignored, the same file the Node backend uses)

So with a working `backend/.env` there is nothing to configure. Keys used:
`DB_HOST`, `DB_PORT`, `DB_USER`, `DB_PASSWORD`, `DB_NAME`, and the optional
`ML_SERVICE_TOKEN` (see below).

In `backend/.env`, point Node at the service:

```
ML_SERVICE_URL=http://localhost:8000
# Optional shared secret; set the same value for both sides.
# ML_SERVICE_TOKEN=some-long-random-string
```

When `ML_SERVICE_TOKEN` is set, every endpoint except `/health` requires the
`X-Internal-Token` header, which the Node proxy adds.

## Run

```powershell
cd ml-service
.venv\Scripts\python -m uvicorn app.main:app --host 127.0.0.1 --port 8000
```

Add `--reload` while developing.

## Train the knowledge-tracing model

```powershell
cd ml-service
.venv\Scripts\python -m app.kt.train
```

This fits on the synthetic students (`users.is_synthetic = 1`): their answers,
study sessions (5 min or longer) and attempt submissions. It runs 5-fold
cross-validation split by student and prints held-out next-step AUC/accuracy for
the shipped model, the same model without forgetting, two BKT baselines and two
non-tracing baselines. Then it writes `models/kt_model.json` (gitignored). It
takes about 20 minutes. The running service picks up a new model file without a
restart. Until a model exists, the `/kt/*` endpoints return 503.

The shipped model is described at the top of `app/kt/logit.py`; the BKT
baseline is in `app/kt/bkt.py`.

## At-risk features and adaptive feature selection (#8)

`app/atrisk/features.py` builds one vector per student (15 signals: KT knowledge
and weak topics, test scores, tests and abandoned tests, engagement, study time
and sessions, streak, consistency, pace, score trend, days inactive, evaluation
score), each from activity up to a cut-off only. The label is `sim_labels.at_risk`
(synthetic students only). It needs the KT model trained first.

```powershell
cd ml-service
.venv\Scripts\python -m app.atrisk.selection
```

This ranks the features by mutual information, chi-square, random-forest Gini
importance and RFE, averages the four scaled rankings, and keeps the smallest
top-k whose inner-CV F1 (mean of DT, KNN, LR) is within 0.01 of the best k. The
payoff (selected vs all features, same folds) is measured with nested CV: the
selection is redone inside every training fold. It takes about 3 minutes and
writes `models/atrisk_selection.json`.

## At-risk early warning (#4)

```powershell
cd ml-service
.venv\Scripts\python -m app.atrisk.train
```

This runs the #8 selection, then KNN, random forest and an RBF SVM on the
selected features against `sim_labels.at_risk`, with stratified 5-fold x 3
nested CV (selection redone inside every training fold). It scores two settings:
the full timeline, and an early warning that uses only each student's first 14
(and 21) days to predict their final status. The best full-timeline classifier
by F1 is refitted on every labelled student and saved to
`models/atrisk_model.joblib`, with the report in `models/atrisk_model.json`. It
takes about 14 minutes. `POST /atrisk/train` runs the same job in the background.

Predictions are live (features as of now). A student's factors come from
occlusion: the drop in risk probability if one signal were at the median of the
students who are not at risk. Real students get predictions without a label.

## Endpoints

| Service path | Through Node | Who |
| --- | --- | --- |
| `GET /health` | `GET /api/ml/health` | ADMIN |
| `GET /kt/metrics` | `GET /api/ml/kt/metrics` | ADMIN |
| `GET /kt/student/{id}/state` | `GET /api/ml/kt/students/:id/state` | ADMIN |
| `GET /kt/student/{id}/trajectory?days=42&points_per_day=4` | `GET /api/ml/kt/students/:id/trajectory` | ADMIN |
| (same, signed-in student) | `GET /api/ml/kt/me/state`, `/api/ml/kt/me/trajectory` | STUDENT (own data only) |
| `GET /kt/cohort?include_synthetic=true` | via `GET /api/admin/monitor/cohort` | ADMIN |
| `GET /atrisk/metrics` | `GET /api/ml/atrisk/metrics` | ADMIN |
| `GET /atrisk/cohort?include_synthetic=true` | `GET /api/ml/atrisk/cohort` (and merged into `/api/admin/monitor/cohort`) | ADMIN |
| `GET /atrisk/student/{id}` | `GET /api/ml/atrisk/students/:id` | ADMIN |
| `POST /atrisk/train`, `GET /atrisk/train` | `POST`/`GET /api/ml/atrisk/train` | ADMIN |

`GET /health` checks the database and returns student counts. Interactive API
docs are at http://127.0.0.1:8000/docs while the service runs.
