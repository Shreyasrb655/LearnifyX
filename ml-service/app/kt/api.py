"""HTTP endpoints for knowledge tracing. Mounted under /kt; reached through the Node proxy."""
from __future__ import annotations

import json
import math
from datetime import datetime, timedelta

from fastapi import APIRouter, HTTPException

from . import data
from .model import Params, State, at_time, step
from .train import MODEL_PATH

router = APIRouter(prefix="/kt", tags=["knowledge tracing"])

# Same bands as the app's topic mastery (assessmentService WEAK_BELOW / STRONG_FROM), on 0-100.
WEAK_BELOW = 50
STRONG_FROM = 80

_cache: dict = {"mtime": None, "model": None}


def load_model() -> dict:
    """The trained model, re-read when the file changes (so retraining needs no restart)."""
    try:
        mtime = MODEL_PATH.stat().st_mtime
    except FileNotFoundError:
        raise HTTPException(503, "The knowledge-tracing model is not trained yet. "
                                 "Run: cd ml-service; .venv\\Scripts\\python -m app.kt.train")
    if _cache["mtime"] != mtime:
        model = json.loads(MODEL_PATH.read_text())
        ids = model["topic_ids"]
        model["_params"] = Params.from_dict(model["params"], ids)
        _cache.update(mtime=mtime, model=model)
    return _cache["model"]


def _params_for(model: dict, topic_ids: list[int]) -> Params:
    """Fitted params over `topic_ids`. A topic the model never saw starts at the mean prior."""
    p: Params = model["_params"]
    trained = {t: i for i, t in enumerate(model["topic_ids"])}
    mean_l0 = sum(p.l0) / len(p.l0)
    l0 = [p.l0[trained[t]] if t in trained else mean_l0 for t in topic_ids]
    return Params(l0=l0, learn=p.learn, slip=p.slip, guess=p.guess,
                  forget_rate=p.forget_rate, fast_weight=p.fast_weight)


def _band(score: float, seen: int) -> str:
    if not seen:
        return "unassessed"
    return "strong" if score >= STRONG_FROM else "developing" if score >= WEAK_BELOW else "weak"


def _student(user_id: int):
    info = data.student_info(user_id)
    if info is None:
        raise HTTPException(404, "Student not found")
    if info["role"] != "STUDENT":
        raise HTTPException(400, "Knowledge tracing is only available for students")
    model = load_model()
    topic_ids = data.student_topics(user_id)
    catalog = {int(t["id"]): t for t in data.topic_catalog(topic_ids)}
    topic_ids = [t for t in topic_ids if t in catalog]
    index = {t: i for i, t in enumerate(topic_ids)}
    params = _params_for(model, topic_ids)
    seq = data.load_student(user_id, index)
    return info, model, topic_ids, catalog, params, seq


def _topic_label(t: dict) -> dict:
    return {"topic_id": int(t["id"]), "topic_name": t["name"], "subject_id": int(t["subject_id"]),
            "subject_name": t["subject_name"]}


def _pct(p: float) -> float:
    return round(100 * p, 1)


@router.get("/metrics")
def metrics():
    m = load_model()
    return {k: v for k, v in m.items() if not k.startswith("_")} | {
        "bands": {"weak_below": WEAK_BELOW, "strong_from": STRONG_FROM},
    }


@router.get("/student/{user_id}/state")
def state(user_id: int):
    info, model, topic_ids, catalog, params, seq = _student(user_id)
    st = State.fresh(params)
    correct = [0] * len(topic_ids)
    for x in seq:
        step(st, x, params)
        correct[x.topic] += x.correct

    now = data.to_days(datetime.now())
    topics = []
    for k, tid in enumerate(topic_ids):
        score = _pct(at_time(st, params, k, now))
        last = st.last_t[k]
        topics.append({
            **_topic_label(catalog[tid]),
            "knowledge": score,
            "level": _band(score, st.seen[k]),
            "answers": st.seen[k],
            "correct_rate": round(correct[k] / st.seen[k], 3) if st.seen[k] else None,
            "last_practiced": data.from_days(last).isoformat(timespec="seconds") if last is not None else None,
            "days_since_practice": round(now - last, 1) if last is not None else None,
            # what forgetting has cost since the last practice, in points
            "forgotten": round(_pct(st.p[k]) - score, 1) if last is not None else 0.0,
        })

    # Weakest first; untouched topics after every practised one (we know least about them).
    ranked = sorted(topics, key=lambda t: (t["level"] == "unassessed", t["knowledge"]))
    summary = {lvl: sum(t["level"] == lvl for t in topics) for lvl in ("strong", "developing", "weak", "unassessed")}
    return {
        "student": {"id": info["id"], "name": info["name"], "is_synthetic": bool(info["is_synthetic"])},
        "as_of": datetime.now().isoformat(timespec="seconds"),
        "answers": len(seq),
        "summary": summary,
        "topics": ranked,
        "to_strengthen": [t for t in ranked if t["level"] in ("weak", "developing")],
        "bands": {"weak_below": WEAK_BELOW, "strong_from": STRONG_FROM},
        "model": {"trained_at": model["trained_at"], "auc": model["evaluation"]["metrics"]["auc"]},
    }


@router.get("/student/{user_id}/trajectory")
def trajectory(user_id: int, days: int = 42):
    """Per-topic knowledge (0-100) at the end of each day, plus every answer as an event.

    Days run from the student's first answer (at most `days` back) to today. A topic's series is null
    until it is first practised; between practices it decays, so gaps show as dips."""
    info, model, topic_ids, catalog, params, seq = _student(user_id)
    today = datetime.now().replace(hour=0, minute=0, second=0, microsecond=0)
    start = today - timedelta(days=max(1, min(days, 365)) - 1)
    if seq:
        start = max(start, data.from_days(seq[0].t).replace(hour=0, minute=0, second=0, microsecond=0))
    n_days = (today - start).days + 1
    dates = [start + timedelta(days=i) for i in range(n_days)]

    st = State.fresh(params)
    series = [[None] * n_days for _ in topic_ids]
    events = [[] for _ in topic_ids]
    i = 0
    for d, day in enumerate(dates):
        end_of_day = data.to_days(day + timedelta(days=1)) - 1e-6
        while i < len(seq) and seq[i].t <= end_of_day:
            x = seq[i]
            pred = step(st, x, params)
            events[x.topic].append({
                "at": data.from_days(x.t).isoformat(timespec="seconds"),
                "correct": bool(x.correct), "fast": x.fast,
                "predicted": _pct(pred), "knowledge": _pct(st.p[x.topic]),
            })
            i += 1
        now_t = min(end_of_day, data.to_days(datetime.now()))
        for k in range(len(topic_ids)):
            if st.seen[k]:
                series[k][d] = _pct(at_time(st, params, k, now_t))

    topics = []
    for k, tid in enumerate(topic_ids):
        topics.append({
            **_topic_label(catalog[tid]),
            "start": _pct(params.l0[k]),
            "values": series[k],
            "events": events[k],
        })
    return {
        "student": {"id": info["id"], "name": info["name"], "is_synthetic": bool(info["is_synthetic"])},
        "dates": [d.date().isoformat() for d in dates],
        "topics": topics,
        "answers": len(seq),
        "forget_half_life_days": (round(math.log(2) / params.forget_rate, 1) if params.forget_rate > 1e-9 else None),
    }
