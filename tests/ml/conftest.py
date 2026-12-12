"""In-process client for the ML service, on the test database the runner built."""
import os
import re

import pytest

assert re.fullmatch(r"learnifyx_test(_[a-z0-9]+)?", os.environ.get("DB_NAME", "")), "run this with: npm run test:ml"

from fastapi.testclient import TestClient  # noqa: E402

from app import config, db  # noqa: E402
from app.atrisk import api as atrisk_api  # noqa: E402
from app.main import app  # noqa: E402
from app.reco import api as reco_api  # noqa: E402


def clear_caches():
    atrisk_api._cache.clear()
    reco_api._ref.update(key=None, built=0.0, ref=None)


@pytest.fixture(scope="session")
def client():
    # Without "with": the startup hook (a background warm-up) is not needed here.
    return TestClient(app, raise_server_exceptions=False)


@pytest.fixture(scope="session")
def sim():
    """The seeded simulated students, oldest first (tests/fixtures/seed.mjs: even positions are strong)."""
    return [int(r["id"]) for r in db.query("SELECT id FROM users WHERE is_synthetic = 1 ORDER BY id")]


@pytest.fixture()
def empty_db(monkeypatch):
    """The same tables without a single row."""
    name = "learnifyx_test_empty"
    with db.connect() as conn, conn.cursor() as cur:
        cur.execute(f"DROP DATABASE IF EXISTS {name}")
        cur.execute(f"CREATE DATABASE {name} CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci")
        cur.execute("SHOW FULL TABLES WHERE Table_type = 'BASE TABLE'")
        for row in cur.fetchall():
            table = next(iter(row.values()))
            cur.execute(f"CREATE TABLE {name}.`{table}` LIKE {config.DB_NAME}.`{table}`")
    monkeypatch.setattr(config, "DB_NAME", name)
    clear_caches()
    yield
    monkeypatch.undo()
    clear_caches()
    with db.connect() as conn, conn.cursor() as cur:
        cur.execute(f"DROP DATABASE {name}")
