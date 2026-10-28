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

## Endpoints

| Service path | Through Node | Who |
| --- | --- | --- |
| `GET /health` | `GET /api/ml/health` | ADMIN |

`GET /health` checks the database and returns student counts. Interactive API
docs are at http://127.0.0.1:8000/docs while the service runs.
