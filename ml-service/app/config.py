"""Settings for the ML service.

DB credentials are never stored here. They come from environment variables,
loaded from (first match wins per key):
  1. the process environment
  2. ml-service/.env        (optional, gitignored, for ML-only overrides)
  3. backend/.env           (gitignored, the same file the Node backend uses)
"""
import os
import re
from pathlib import Path

from dotenv import load_dotenv

SERVICE_DIR = Path(__file__).resolve().parent.parent
REPO_DIR = SERVICE_DIR.parent

# load_dotenv never overrides keys that are already set, so the order above holds.
load_dotenv(SERVICE_DIR / ".env")
load_dotenv(REPO_DIR / "backend" / ".env")


def _require(name: str) -> str:
    value = os.environ.get(name)
    if value is None:
        raise RuntimeError(
            f"Missing required environment variable {name}. "
            "Set it in backend/.env (shared with the Node backend) or ml-service/.env."
        )
    return value


DB_HOST = os.environ.get("DB_HOST", "localhost")
DB_PORT = int(os.environ.get("DB_PORT", "3306"))
DB_USER = os.environ.get("DB_USER", "root")
DB_PASSWORD = _require("DB_PASSWORD")
DB_NAME = os.environ.get("DB_NAME", "learnifyx_db")

def _bool(name: str, default: bool = False) -> bool:
    value = os.environ.get(name, "").strip().lower()
    return default if value == "" else value in ("1", "true", "yes", "on")


# Phase 14: TLS to the database (TiDB Cloud requires it). The certificate is always verified,
# against DB_SSL_CA if set, otherwise the system CA store.
DB_SSL = _bool("DB_SSL")
DB_SSL_CA = os.environ.get("DB_SSL_CA", "").strip()
# Session time zone such as +05:30, so dates match the Node backend. Empty = server default.
DB_TIMEZONE = os.environ.get("DB_TIMEZONE", "").strip()
if DB_TIMEZONE and not re.fullmatch(r"[+-](0\d|1[0-4]):[0-5]\d", DB_TIMEZONE):
    raise RuntimeError("DB_TIMEZONE must look like +05:30 or -04:00 (or be empty).")


def db_now():
    """Now as a naive datetime on the database's clock (DB_TIMEZONE), the clock every date read from
    the database is in. datetime.now() is the process's own zone: UTC on Render and in CI, so it was
    5.5 hours behind the dates read back and the last 5.5 hours of answers counted as "in the future"
    (a new student had no profile; recent work was left out of knowledge, recommendations and at-risk)."""
    from datetime import datetime, timedelta, timezone
    if not DB_TIMEZONE:
        return datetime.now()
    sign = -1 if DB_TIMEZONE[0] == "-" else 1
    tz = timezone(sign * timedelta(hours=int(DB_TIMEZONE[1:3]), minutes=int(DB_TIMEZONE[4:6])))
    return datetime.now(tz).replace(tzinfo=None)

# Hosted (Render sets RENDER=true) or NODE_ENV=production: the service is on the public internet.
PRODUCTION = _bool("RENDER") or os.environ.get("NODE_ENV", "") == "production"

# Optional shared secret. When set, every request except /health must carry it
# in the X-Internal-Token header (the Node proxy sends it automatically).
ML_SERVICE_TOKEN = os.environ.get("ML_SERVICE_TOKEN", "").strip()
if PRODUCTION and len(ML_SERVICE_TOKEN) < 32:
    raise RuntimeError(
        "ML_SERVICE_TOKEN must be set (32+ characters, same value as the backend) in production, "
        "because the hosted service is reachable from the internet."
    )

# Where trained model files are written.
MODEL_DIR = SERVICE_DIR / "models"
