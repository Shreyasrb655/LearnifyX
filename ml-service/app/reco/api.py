"""HTTP endpoints for the KNN path recommender (#14). Mounted under /reco; reached through the Node proxy.

The reference set (every student's past snapshots and what they did next) takes a few seconds to
build, so it is cached for REFERENCE_SECONDS and rebuilt when the KT model or the tuned report changes.
"""
from __future__ import annotations

import json
import threading
import time

import numpy as np
from fastapi import APIRouter, HTTPException

from .. import config
from ..kt import data as kt_data
from ..kt.api import STRONG_FROM, WEAK_BELOW, load_model
from ..kt.train import MODEL_PATH as KT_MODEL_PATH
from . import knn, profiles
from .evaluate import REPORT_PATH

router = APIRouter(prefix="/reco", tags=["recommendations"])

REFERENCE_SECONDS = 600
MAX_LIMIT = 11

_ref: dict = {"key": None, "built": 0.0, "ref": None}
_lock = threading.Lock()


def _report() -> dict | None:
    try:
        return json.loads(REPORT_PATH.read_text())
    except FileNotFoundError:
        return None


def _config() -> knn.Config:
    rep = _report()
    return knn.Config(**rep["config"]) if rep else knn.Config()


def _mtime(p) -> float | None:
    try:
        return p.stat().st_mtime
    except FileNotFoundError:
        return None


def reference() -> knn.Reference:
    load_model()  # 503 if KT is not trained
    key = (_mtime(KT_MODEL_PATH), _mtime(REPORT_PATH))
    with _lock:
        if _ref["ref"] is None or _ref["key"] != key or time.time() - _ref["built"] > REFERENCE_SECONDS:
            _ref.update(ref=knn.Reference(profiles.reference(include_synthetic=True)), key=key, built=time.time())
        return _ref["ref"]


def warm():
    """Build the reference set in the background at startup, so the first request is quick."""
    def run():
        try:
            reference()
        except Exception:  # the first request will report it
            pass
    threading.Thread(target=run, daemon=True).start()


def _model_summary() -> dict:
    rep = _report()
    if not rep:
        return {"evaluated": False, "config": knn.Config().to_dict()}
    r = rep["results"]["knn_adaptive"]
    return {"evaluated": True, "trained_at": rep["trained_at"], "config": rep["config"],
            "hit_at_1": r["hit_at_1"], "hit_at_3": r["hit_at_3"], "precision_at_3": r["precision_at_3"],
            "weakest_first_hit_at_1": rep["results"]["weakest_first"]["hit_at_1"]}


@router.get("/metrics")
def metrics():
    rep = _report()
    if rep is None:
        raise HTTPException(503, "The recommender has not been evaluated yet. "
                                 "Run: cd ml-service; .venv\\Scripts\\python -m app.reco.evaluate")
    return rep


@router.get("/student/{user_id}")
def student(user_id: int, limit: int = 5):
    """Ranked next topics for one student, each with a short reason.

    status "ok": KNN recommendations. status "no_profile": too little KT evidence yet (fewer than
    MIN_ANSWERS answers), so the app should fall back to the diagnostic roadmap."""
    info, snap = profiles.current(user_id)
    if info is None:
        info = kt_data.student_info(user_id)
        if info is None:
            raise HTTPException(404, "Student not found")
        if info["role"] != "STUDENT":
            raise HTTPException(400, "Recommendations are only available for students")
    label = {"id": int(info["id"]), "name": info["name"], "is_synthetic": bool(info["is_synthetic"])}
    base = {"student": label, "as_of": config.db_now().isoformat(timespec="seconds"),
            "bands": {"weak_below": WEAK_BELOW, "strong_from": STRONG_FROM}, "model": _model_summary()}
    if snap is None:
        return base | {"status": "no_profile", "min_answers": profiles.MIN_ANSWERS, "recommendations": [],
                       "message": f"Not enough practice yet for learner-based recommendations "
                                  f"(needs {profiles.MIN_ANSWERS} answered questions)."}

    ref = reference()
    cfg = _config()
    d = ref.distances(snap)
    order = knn.nearest_per_learner(ref, d)
    cands = knn.candidates(snap)
    ranked = knn.score(ref, snap, d, order, cfg, cands)
    catalog = {int(t["id"]): t for t in kt_data.topic_catalog(snap.topics)}
    nb = knn.neighbours(d, order, cfg)
    fallback = not ranked or all(r.score <= 0 for r in ranked)
    if fallback:  # no similar learner has data on any candidate: weakest first
        ranked = sorted(ranked, key=lambda r: (snap.level(r.topic_id) == "unassessed",
                                               snap.knowledge[snap.topics.index(r.topic_id)]))

    recs = []
    for i, r in enumerate(ranked[: max(1, min(limit, MAX_LIMIT))]):
        k = snap.topics.index(r.topic_id)
        t = catalog.get(r.topic_id, {})
        level = snap.level(r.topic_id)
        recs.append({
            "rank": i + 1, "topic_id": r.topic_id, "topic_name": t.get("name"), "subject_id": t.get("subject_id"),
            "subject_name": t.get("subject_name"), "knowledge": round(snap.knowledge[k], 1), "level": level,
            "score": round(r.score, 2), "expected_gain": round(r.expected_gain, 1),
            "mean_gain": knn.finite_or_none(r.mean_gain), "next_share": round(r.next_share, 3),
            "practised_by": r.practised_by, "improved_by": r.improved_by, "k": r.k,
            "reason": knn.reason(r, level) if not fallback else f"Similar learners have no data on it yet. {knn.level_sentence(level)}",
        })
    return base | {
        "status": "ok",
        "fallback": "weakest_first" if fallback else None,
        "profile": {"overall": round(snap.overall, 1), "engagement": round(snap.engagement, 1), "answers": snap.answers,
                    "candidates": len(cands), "strong": len(snap.topics) - len(cands)},
        "neighbours": {"k": int(len(nb)), "adaptive": cfg.adaptive, "nearest_distance": round(float(d[nb[0]]), 3) if len(nb) else None,
                       "students": int(len({int(ref.users[i]) for i in nb})),
                       # Phase 10: the neighbours' user ids (nearest first, unique), for the video KNN boost
                       "ids": list(dict.fromkeys(int(ref.users[i]) for i in nb)),
                       "slightly_stronger": int(sum(0 <= ref.overall[i] * 100 - snap.overall <= knn.STRONGER_BAND for i in nb))},
        "recommendations": recs,
    }
