"""Settings for the ML service.

DB credentials are never stored here. They come from environment variables,
loaded from (first match wins per key):
  1. the process environment
  2. ml-service/.env        (optional, gitignored, for ML-only overrides)
  3. backend/.env           (gitignored, the same file the Node backend uses)
"""
import os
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

# Optional shared secret. When set, every request except /health must carry it
# in the X-Internal-Token header (the Node proxy sends it automatically).
ML_SERVICE_TOKEN = os.environ.get("ML_SERVICE_TOKEN", "")

# Where trained model files are written.
MODEL_DIR = SERVICE_DIR / "models"
