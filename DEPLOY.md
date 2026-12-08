# Deploying LearnifyX (Render free plan + TiDB Cloud Starter)

Three Render services come from `render.yaml` (a Blueprint):

| Service | What | Folder | Health check |
|---|---|---|---|
| `learnifyx-web` | Static site (Vite build, SPA rewrite to `/index.html`) | `frontend/` | – |
| `learnifyx-api` | Node API + Socket.IO | `backend/` | `/api/health/live` |
| `learnifyx-ml` | FastAPI ML service (models committed in `ml-service/models/`) | `ml-service/` | `/health/live` |

`GET /api/health` on the API reports the database and the ML service (`status: ok | degraded | down`).

## 1. Database: TiDB Cloud Starter

1. Create a Starter cluster. Under **Connect**, pick "General" and note host, port (4000), user and password.
2. Copy the local database into it (from `backend/`, with local MariaDB running):

   ```powershell
   node scripts/import_to_cloud.mjs
   ```

   It asks for the cloud host, port, user and password (hidden) in the terminal and never saves them.
   It converts MariaDB-only syntax, copies every table, and prints a row-count comparison.
   Re-running into a database that already has tables needs `I_UNDERSTAND_THIS_DELETES_DATA=yes`
   (it drops and recreates them). `--verify` only compares row counts; `--ddl-only` writes the converted schema to a file.

## 2. Render

1. Push the branch to GitHub, then in Render: **New > Blueprint**, pick the repo. Render reads `render.yaml`.
2. Fill in the values it prompts for (the `sync: false` ones). `JWT_SECRET` and `ML_SERVICE_TOKEN` are generated.
3. After the first deploy, each service has its `https://<name>.onrender.com` URL. Set:
   - `learnifyx-web` `VITE_API_URL` = the API URL, then redeploy the static site (Vite bakes it in at build time).
   - `learnifyx-api` `CORS_ORIGIN` = the static site URL, `ML_SERVICE_URL` = the ML service URL.

## Free-plan limits to know

- Free web services sleep after 15 minutes without traffic; the first request then takes about a minute.
  The API waits up to `ML_SERVICE_TIMEOUT_MS` (30 s in `render.yaml`) for the ML service.
- Free web services can't receive private-network traffic, so the API calls the ML service on its
  public URL; every ML route except `/health` and `/health/live` requires `ML_SERVICE_TOKEN`.
- Free web services block outbound SMTP (ports 25/465/587), so password-reset email won't send on the free plan.
- At-risk model retraining is disabled on the hosted ML service; train locally and commit the model files.
