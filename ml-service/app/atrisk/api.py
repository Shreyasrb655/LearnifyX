"""HTTP endpoints for the at-risk model (#4) and its feature selection (#8). Mounted under /atrisk.

Predictions are live: every student's features are computed as of now from the shipped model's
selected features. Synthetic students also carry their ground-truth label; real students have none.
"""
from __future__ import annotations

import json
import threading
import time
import traceback
from datetime import datetime

import joblib
import numpy as np
from fastapi import APIRouter, HTTPException

from .. import config
from . import features as F
from .train import MODEL_PATH, REPORT_PATH

router = APIRouter(prefix="/atrisk", tags=["at-risk"])

HIGH_FROM = 0.75  # probability bands for the badge; at risk = probability >= the model's threshold
CACHE_SECONDS = 60

_model: dict = {"mtime": None, "bundle": None}
_cache: dict = {}
_job: dict = {"state": "idle", "started_at": None, "finished_at": None, "error": None, "log": []}
_job_lock = threading.Lock()


def load_bundle() -> dict:
    try:
        mtime = MODEL_PATH.stat().st_mtime
    except FileNotFoundError:
        raise HTTPException(503, "The at-risk model is not trained yet. "
                                 "Run: cd ml-service; .venv\\Scripts\\python -m app.atrisk.train")
    if _model["mtime"] != mtime:
        _model.update(mtime=mtime, bundle=joblib.load(MODEL_PATH))
        _cache.clear()
    return _model["bundle"]


def _level(p: float, threshold: float) -> str:
    return "high" if p >= HIGH_FROM else "elevated" if p >= threshold else "low"


def _predict(raws: list[F.Raw]) -> list[dict]:
    """Probability, band and per-feature contributions for each student, as of now."""
    bundle = load_bundle()
    keys, ref, model, thr = bundle["features"], bundle["reference"], bundle["model"], bundle["threshold"]
    now = datetime.now()
    ids, rows = F.build(raws, lambda r: now)
    if not ids:
        return []
    cols = [F.KEYS.index(k) for k in keys]
    X = np.array([[np.nan if row[j] is None else float(row[j]) for j in cols] for row in rows])
    p = model.predict_proba(X)[:, 1]
    # Occlusion: how much the probability drops when one feature is set to the not-at-risk median.
    contrib = np.zeros_like(X)
    for c, k in enumerate(keys):
        Xr = X.copy()
        Xr[:, c] = ref[k]
        contrib[:, c] = p - model.predict_proba(Xr)[:, 1]
    labels = F.labels()
    out = []
    for i, uid in enumerate(ids):
        info = raws[i].info
        factors = []
        for c, k in enumerate(keys):
            v = X[i, c]
            factors.append({"feature": k, **F.META[k], "value": None if np.isnan(v) else round(float(v), 2),
                            "typical": round(ref[k], 2), "contribution": round(float(contrib[i, c]), 4)})
        factors.sort(key=lambda f: -f["contribution"])
        lab = labels.get(uid) if info["is_synthetic"] else None
        out.append({
            "id": uid, "name": info["name"], "is_synthetic": bool(info["is_synthetic"]),
            "probability": round(float(p[i]), 4), "at_risk": bool(p[i] >= thr), "level": _level(float(p[i]), thr),
            "factors": factors,
            # ground truth exists only for synthetic students
            "label": None if lab is None else {"at_risk": bool(lab["at_risk"]), "reason": lab["reason"]},
        })
    return out


def _cohort(include_synthetic: bool) -> list[dict]:
    load_bundle()  # clears the cache when the model file changes
    hit = _cache.get(include_synthetic)
    if hit and time.time() - hit[0] < CACHE_SECONDS:
        return hit[1]
    rows = _predict(F.load(include_synthetic))
    _cache[include_synthetic] = (time.time(), rows)
    return rows


def _report() -> dict:
    try:
        return json.loads(REPORT_PATH.read_text())
    except FileNotFoundError:
        raise HTTPException(503, "The at-risk model is not trained yet. "
                                 "Run: cd ml-service; .venv\\Scripts\\python -m app.atrisk.train")


@router.get("/metrics")
def metrics():
    """#4 evaluation (full timeline + early warning) and the #8 feature-selection report."""
    rep = _report()
    return rep | {"bands": {"threshold": rep["threshold"], "high_from": HIGH_FROM}, "train_job": _job_status()}


@router.get("/cohort")
def cohort(include_synthetic: bool = True):
    """Every student's risk, highest probability first, with their top three risk factors."""
    bundle = load_bundle()
    rows = _cohort(include_synthetic)
    students = [{k: v for k, v in r.items() if k != "factors"}
                | {"top_factors": [f for f in r["factors"] if f["contribution"] > 0][:3]} for r in rows]
    students.sort(key=lambda s: -s["probability"])
    labelled = [s for s in students if s["label"] is not None]
    return {
        "as_of": datetime.now().isoformat(timespec="seconds"),
        "students": students,
        "summary": {"students": len(students), "at_risk": sum(s["at_risk"] for s in students),
                    "high": sum(s["level"] == "high" for s in students),
                    "real_at_risk": sum(s["at_risk"] for s in students if not s["is_synthetic"]),
                    # live agreement with the ground truth (the held-out figures are in /atrisk/metrics)
                    "labelled": len(labelled),
                    "labelled_agree": sum(s["at_risk"] == s["label"]["at_risk"] for s in labelled)},
        "model": {"classifier": bundle["classifier"], "features": bundle["features"], "trained_at": bundle["trained_at"],
                  "threshold": bundle["threshold"], "high_from": HIGH_FROM},
    }


@router.get("/student/{user_id}")
def student(user_id: int):
    """One student's risk: probability, band, every selected feature's value vs typical and its contribution."""
    bundle = load_bundle()
    rows = F.load(include_synthetic=True, user_ids=[user_id])
    if not rows:
        raise HTTPException(404, "Student not found")
    r = _predict(rows)[0]
    return r | {
        "as_of": datetime.now().isoformat(timespec="seconds"),
        "model": {"classifier": bundle["classifier"], "trained_at": bundle["trained_at"],
                  "threshold": bundle["threshold"], "high_from": HIGH_FROM},
        "explanation": "contribution = drop in risk probability if this signal were at the typical "
                       "(not-at-risk median) value; positive pushes toward at risk",
    }


# ---- training job ----

def _job_status() -> dict:
    return {k: v for k, v in _job.items() if k != "log"} | {"log_tail": _job["log"][-12:]}


def _run_training():
    import contextlib
    import io

    from . import train

    class Tee(io.TextIOBase):
        def write(self, s):
            for line in s.splitlines():
                if line.strip():
                    _job["log"].append(line)
            return len(s)

    try:
        with contextlib.redirect_stdout(Tee()):
            train.main()
        _job.update(state="done", error=None)
    except Exception as exc:  # report through the status endpoint
        _job.update(state="failed", error=f"{type(exc).__name__}: {exc}")
        _job["log"].extend(traceback.format_exc().splitlines()[-5:])
    finally:
        _job["finished_at"] = datetime.now().isoformat(timespec="seconds")
        _cache.clear()


@router.post("/train", status_code=202)
def start_training():
    """Retrain #8 + #4 in the background (about 10 minutes). Poll GET /atrisk/train for progress."""
    if config.PRODUCTION:
        # Phase 14: a free 512 MB host can't train (and its disk is wiped on restart).
        raise HTTPException(403, "Training is disabled on the hosted service. Train locally and commit the model files.")
    with _job_lock:
        if _job["state"] == "running":
            raise HTTPException(409, "Training is already running")
        _job.update(state="running", started_at=datetime.now().isoformat(timespec="seconds"),
                    finished_at=None, error=None, log=[])
        threading.Thread(target=_run_training, daemon=True).start()
    return _job_status()


@router.get("/train")
def training_status():
    return _job_status()
