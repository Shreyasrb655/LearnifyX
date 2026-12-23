"""HTTP endpoints for knowledge tracing. Mounted under /kt; reached through the Node proxy."""
from __future__ import annotations

import dataclasses
import json
from datetime import timedelta

from fastapi import APIRouter, HTTPException

from .. import config
from . import data
from .starts import starts_for
from .events import ANSWER, STUDY, answers
from .logit import Params, State, knowledge_at, knowledge_now, overall_level, step
from .train import MODEL_PATH

router = APIRouter(prefix="/kt", tags=["knowledge tracing"])

# Knowledge bands on 0-100. STRONG_FROM matches the app's topic mastery (assessmentService). WEAK_BELOW
# is tuned on held-out data (eval/REPORT.md, check 4): with the mastery cut-off of 50 the model missed
# 30% of truly weak topics; 62 finds 89% of them, and "weak" is what feeds "Topics to strengthen".
WEAK_BELOW = 62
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
        if model.get("family") != "logit":
            raise HTTPException(503, "The saved knowledge-tracing model is out of date. "
                                     "Retrain: cd ml-service; .venv\\Scripts\\python -m app.kt.train")
        model["_params"] = Params.from_dict(model["params"], model["topic_ids"])
        _cache.update(mtime=mtime, model=model)
    return _cache["model"]


def _params_for(model: dict, topic_ids: list[int]) -> Params:
    """Fitted params over `topic_ids`. A topic the model never saw gets the mean topic offset."""
    p: Params = model["_params"]
    trained = {t: i for i, t in enumerate(model["topic_ids"])}
    mean_mu = sum(p.mu) / len(p.mu)
    return dataclasses.replace(p, mu=[p.mu[trained[t]] if t in trained else mean_mu for t in topic_ids])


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


def _student_label(info: dict) -> dict:
    return {"id": info["id"], "name": info["name"], "is_synthetic": bool(info["is_synthetic"])}


@router.get("/metrics")
def metrics():
    m = load_model()
    return {k: v for k, v in m.items() if not k.startswith("_")} | {
        "bands": {"weak_below": WEAK_BELOW, "strong_from": STRONG_FROM},
    }


def _knowledge(seq, params: Params, topic_ids: list[int], catalog: dict, starts: dict | None = None):
    """Run a student's history; return (state, per-topic rows weakest first, summary, overall).
    `starts` {topic_id: knowledge}: topics whose only evidence is the evaluation show its starting level
    (final pass A2, see starts.py) instead of KT's estimate from those one or two answers."""
    starts = starts or {}
    st = State.fresh(params)
    correct = [0] * len(topic_ids)
    for x in seq:
        step(st, x, params)
        if x.kind == ANSWER:
            correct[x.topic] += x.correct

    now = data.to_days(config.db_now())
    topics = []
    for k, tid in enumerate(topic_ids):
        score = _pct(knowledge_at(st, params, k, now))
        last = st.last_t[k]
        topics.append({
            **_topic_label(catalog[tid]),
            "knowledge": score,
            "level": _band(score, st.seen[k]),
            "answers": st.seen[k],
            "study_sessions": st.studied[k],
            "correct_rate": round(correct[k] / st.seen[k], 3) if st.seen[k] else None,
            "last_practiced": data.from_days(last).isoformat(timespec="seconds") if last is not None else None,
            "days_since_practice": round(now - last, 1) if last is not None else None,
            # points lost to forgetting since the last practice
            "forgotten": round(_pct(knowledge_now(st, params, k)) - score, 1) if last is not None else 0.0,
            "source": "kt" if st.seen[k] else None,
        })
        if tid in starts:
            topics[-1].update({"knowledge": starts[tid], "level": _band(starts[tid], 1), "source": "evaluation",
                               "forgotten": 0.0})

    # Weakest first; untouched topics after every assessed one (we know least about them).
    ranked = sorted(topics, key=lambda t: (t["level"] == "unassessed", t["knowledge"]))
    summary = {lvl: sum(t["level"] == lvl for t in topics) for lvl in ("strong", "developing", "weak", "unassessed")}
    has_answers = any(st.seen)
    assessed = [t for t in topics if t["level"] != "unassessed"]
    overall = {
        # mean knowledge over the topics the student has started: the same measure as the app's
        # "overall knowledge" (frontend knowledgeUtils.overallKnowledge), so every screen agrees. Four decimals:
        # the page rounds down once and takes the level from this value (58.95 must not arrive as 59.0)
        "knowledge": round(sum(t["knowledge"] for t in assessed) / len(assessed), 4) if assessed else None,
        # the shared part only: what moves every topic together
        "level": _pct(overall_level(st, params)) if topics and has_answers else None,
    }
    return st, ranked, summary, overall


@router.get("/student/{user_id}/state")
def state(user_id: int):
    """Current knowledge per topic (0-100, chance of a medium question right now), weakest first.
    `to_strengthen` is every weak topic (knowledge < WEAK_BELOW), weakest first."""
    info, model, topic_ids, catalog, params, seq = _student(user_id)
    _, ranked, summary, overall = _knowledge(seq, params, topic_ids, catalog, starts_for([user_id]).get(user_id))
    return {
        "student": _student_label(info),
        "as_of": config.db_now().isoformat(timespec="seconds"),
        "answers": len(answers(seq)),
        "overall": overall,
        "summary": summary,
        "topics": ranked,
        "to_strengthen": [t for t in ranked if t["level"] == "weak"],
        "bands": {"weak_below": WEAK_BELOW, "strong_from": STRONG_FROM},
        "model": {"trained_at": model["trained_at"], "auc": model["evaluation"]["metrics"]["auc"],
                  "accuracy": model["evaluation"]["metrics"]["accuracy"]},
    }


@router.get("/student/{user_id}/trajectory")
def trajectory(user_id: int, days: int = 42, points_per_day: int = 4):
    """Per-topic knowledge (0-100) over time, plus every answer and study session as an event.

    Time runs from the student's first interaction (at most `days` back) to now, sampled
    `points_per_day` times a day (1-24). A topic's series is null until it is first practised;
    between practices the practice boost fades, so gaps show as dips."""
    info, model, topic_ids, catalog, params, seq = _student(user_id)
    starts = starts_for([user_id]).get(user_id, {})
    per_day = max(1, min(points_per_day, 24))
    now = config.db_now()
    today = now.replace(hour=0, minute=0, second=0, microsecond=0)
    start = today - timedelta(days=max(1, min(days, 365)) - 1)
    if seq:
        start = max(start, data.from_days(seq[0].t).replace(hour=0, minute=0, second=0, microsecond=0))
    step_h = 24 / per_day
    times = []
    t = start + timedelta(hours=step_h)
    while t < now:
        times.append(t)
        t += timedelta(hours=step_h)
    times.append(now)

    st = State.fresh(params)
    series = [[None] * len(times) for _ in topic_ids]
    overall = [None] * len(times)
    events = [[] for _ in topic_ids]
    i = 0
    for j, when in enumerate(times):
        until = data.to_days(when)
        while i < len(seq) and seq[i].t <= until:
            x = seq[i]
            pred = step(st, x, params)
            at = data.from_days(x.t).isoformat(timespec="seconds")
            if x.kind == ANSWER:
                events[x.topic].append({"at": at, "kind": "answer", "correct": bool(x.correct), "fast": x.fast,
                                        "predicted": _pct(pred), "knowledge": _pct(knowledge_now(st, params, x.topic))})
            elif x.kind == STUDY:
                events[x.topic].append({"at": at, "kind": "study", "knowledge": _pct(knowledge_now(st, params, x.topic))})
            i += 1
        for k in range(len(topic_ids)):
            if st.practised(k):
                series[k][j] = _pct(knowledge_at(st, params, k, until))
        if any(st.seen):
            overall[j] = _pct(overall_level(st, params))

    # Final pass A2: a topic still on the evaluation reads its starting level, as on every other screen.
    for k, tid in enumerate(topic_ids):
        start_k = starts.get(tid)
        if start_k is not None:
            series[k] = [start_k if v is not None else None for v in series[k]]
    return {
        "student": _student_label(info),
        "times": [t.isoformat(timespec="minutes") for t in times],
        # "overall": the student-wide level, which moves every topic together; each topic's line adds
        # its own ability and the recent-practice boost, which fades after practice.
        "overall": overall,
        "topics": [{**_topic_label(catalog[tid]), "values": series[k], "events": events[k]}
                   for k, tid in enumerate(topic_ids)],
        "answers": len(answers(seq)),
        "bands": {"weak_below": WEAK_BELOW, "strong_from": STRONG_FROM},
        "forget_half_life_days": (round(params.half_life_days(), 2) if params.half_life_days() else None),
        "retain": round(params.retain, 3),
    }


@router.get("/cohort")
def cohort(include_synthetic: bool = True):
    """Every student's knowledge summary in one pass, plus per-topic cohort figures."""
    model = load_model()
    cohort_rows = data.load_cohort(include_synthetic)
    starts = starts_for([int(info["id"]) for info, _, _ in cohort_rows])
    all_topics = sorted({t for _, tids, _ in cohort_rows for t in tids})
    catalog = {int(t["id"]): t for t in data.topic_catalog(all_topics)}
    rows, per_topic, params_cache = [], {}, {}
    for info, tids, seq in cohort_rows:
        if not tids:
            rows.append({**_student_label(info), "answers": 0, "overall": {"knowledge": None, "level": None},
                         "summary": {"strong": 0, "developing": 0, "weak": 0, "unassessed": 0}, "weakest": []})
            continue
        key = tuple(tids)
        if key not in params_cache:
            params_cache[key] = _params_for(model, tids)
        _, ranked, summary, overall = _knowledge(seq, params_cache[key], tids, catalog, starts.get(int(info["id"])))
        rows.append({**_student_label(info), "answers": len(answers(seq)), "overall": overall, "summary": summary,
                     "weakest": [{"topic_id": t["topic_id"], "topic_name": t["topic_name"], "knowledge": t["knowledge"]}
                                 for t in ranked if t["level"] == "weak"][:3]})
        for t in ranked:
            agg = per_topic.setdefault(t["topic_id"], {
                **{k: t[k] for k in ("topic_id", "topic_name", "subject_id", "subject_name")},
                "assessed": 0, "weak": 0, "developing": 0, "strong": 0, "_sum": 0.0})
            if t["level"] != "unassessed":
                agg["assessed"] += 1
                agg[t["level"]] += 1
                agg["_sum"] += t["knowledge"]
    topics = []
    for agg in per_topic.values():
        total = agg.pop("_sum")
        agg["mean_knowledge"] = round(total / agg["assessed"], 4) if agg["assessed"] else None
        agg["weak_share"] = round(agg["weak"] / agg["assessed"], 3) if agg["assessed"] else None
        topics.append(agg)
    # Hardest first: the topics the largest share of assessed students are weak in.
    topics.sort(key=lambda a: (-(a["weak_share"] or 0), a["mean_knowledge"] if a["mean_knowledge"] is not None else 101))
    distribution = {lvl: sum(r["summary"][lvl] for r in rows) for lvl in ("strong", "developing", "weak", "unassessed")}
    return {
        "as_of": config.db_now().isoformat(timespec="seconds"),
        "students": rows,
        "topics": topics,
        "distribution": distribution,
        "bands": {"weak_below": WEAK_BELOW, "strong_from": STRONG_FROM},
        "model": {"trained_at": model["trained_at"], "auc": model["evaluation"]["metrics"]["auc"],
                  "accuracy": model["evaluation"]["metrics"]["accuracy"]},
    }
