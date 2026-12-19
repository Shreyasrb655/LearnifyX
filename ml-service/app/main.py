"""LearnifyX ML service.

Internal only: locally bind it to 127.0.0.1; reach it through the Node backend,
which handles user auth and proxies /api/ml/* here. When hosted (Render), it is
public, so ML_SERVICE_TOKEN is required and every route but /health checks it.
"""
import hmac
import os
import platform
import time

from fastapi import FastAPI, Request
from fastapi.responses import JSONResponse

from . import config, db
from .atrisk.api import router as atrisk_router
from .kt.api import router as kt_router
from .reco.api import router as reco_router, warm as warm_reco

app = FastAPI(
    title="LearnifyX ML service",
    version="0.1.0",
    docs_url=None if config.PRODUCTION else "/docs",
    redoc_url=None,
    openapi_url=None if config.PRODUCTION else "/openapi.json",
)
app.include_router(kt_router)
app.include_router(atrisk_router)
app.include_router(reco_router)

STARTED_AT = time.time()


@app.on_event("startup")
def _warm():
    warm_reco()


@app.middleware("http")
async def internal_token(request: Request, call_next):
    if config.ML_SERVICE_TOKEN and request.url.path not in ("/health", "/health/live"):
        sent = request.headers.get("x-internal-token", "")
        if not hmac.compare_digest(sent, config.ML_SERVICE_TOKEN):
            return JSONResponse({"detail": "Forbidden"}, status_code=403)
    return await call_next(request)


@app.get("/health/live")
def health_live():
    """Process is up. Render's health check uses this, so it never touches the database."""
    # commit: the git commit this build runs (Render sets RENDER_GIT_COMMIT); deploy.ps1 waits for it.
    return {
        "status": "ok",
        "service": "learnifyx-ml",
        "commit": os.environ.get("RENDER_GIT_COMMIT") or None,
        "python": platform.python_version(),
    }


@app.get("/health")
def health():
    try:
        row = db.query(
            "SELECT COUNT(*) AS students, COALESCE(SUM(is_synthetic), 0) AS synthetic "
            "FROM users WHERE role = 'STUDENT'"
        )[0]
        database = {"ok": True, "students": int(row["students"]), "synthetic_students": int(row["synthetic"])}
        if config.PRODUCTION:  # /health is public when hosted: report status only
            database = {"ok": True}
    except Exception as exc:  # report, don't crash, so the proxy can show why
        database = {"ok": False, "error": type(exc).__name__}
    return {
        "status": "ok" if database["ok"] else "degraded",
        "service": "learnifyx-ml",
        "version": app.version,
        "uptime_s": round(time.time() - STARTED_AT, 1),
        "database": database,
    }
