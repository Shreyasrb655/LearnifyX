"""Read access to the shared LearnifyX MySQL/MariaDB database."""
import ssl
from contextlib import contextmanager

import pymysql
import pymysql.cursors

from . import config


def _ssl_context():
    if not config.DB_SSL:
        return None
    ctx = ssl.create_default_context(cafile=config.DB_SSL_CA or None)
    ctx.minimum_version = ssl.TLSVersion.TLSv1_2
    return ctx


_SSL = _ssl_context()
_INIT = f"SET time_zone = '{config.DB_TIMEZONE}'" if config.DB_TIMEZONE else None


@contextmanager
def connect():
    conn = pymysql.connect(
        host=config.DB_HOST,
        port=config.DB_PORT,
        user=config.DB_USER,
        password=config.DB_PASSWORD,
        database=config.DB_NAME,
        charset="utf8mb4",
        cursorclass=pymysql.cursors.DictCursor,
        connect_timeout=10,
        ssl=_SSL,
        init_command=_INIT,
        autocommit=True,
    )
    try:
        yield conn
    finally:
        conn.close()


def query(sql: str, params=None) -> list[dict]:
    with connect() as conn, conn.cursor() as cur:
        cur.execute(sql, params)
        return list(cur.fetchall())
