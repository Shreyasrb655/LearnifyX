"""Runs the ML service for the tests. Only difference from production: POST /atrisk/train does not retrain
(a real run takes ten minutes and would overwrite the committed models); it runs this stub instead."""
import os
import sys

sys.path.insert(0, os.getcwd())  # cwd = ml-service

from app.atrisk import train  # noqa: E402


def fake_main(*_args, **_kwargs):
    print("test run: training skipped")


train.main = fake_main

import uvicorn  # noqa: E402
from app.main import app  # noqa: E402

if __name__ == "__main__":
    uvicorn.run(app, host="127.0.0.1", port=int(sys.argv[1]), log_level="warning")
