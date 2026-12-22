"""Per-student feature vectors for the at-risk model (#4) and adaptive feature selection (#8).

Every feature is computed AS OF a cut-off time, from activity at or before it only, so the same code
gives the full-timeline vector (cut-off = the end of the data) and the early-warning vector
(cut-off = a student's first N days). Observed behaviour only: sim_labels is read for the label,
never for a feature.
"""
from __future__ import annotations

import statistics
from dataclasses import dataclass, field
from datetime import datetime, timedelta

from .. import config, db
from ..kt import data as kt_data
from ..kt.api import WEAK_BELOW, _params_for, load_model
from ..kt.logit import State, knowledge_at, step

ENGAGEMENT_DAYS = 14  # same window as the admin hub's engagement figure (monitorService.js)

# (key, label, unit, higher_is_riskier) in a fixed order: the columns of every feature matrix.
FEATURES = [
    ("kt_knowledge", "KT overall knowledge", "0-100", False),
    ("weak_topics", "Weak topics (KT)", "topics", True),
    ("avg_score", "Average test score", "%", False),
    ("last_score", "Last test score", "%", False),
    ("tests", "Topic tests taken", "tests", False),
    ("abandoned", "Tests abandoned", "tests", True),
    ("engagement", "Engagement (14-day share)", "%", False),
    ("study_minutes", "Study time", "min", False),
    ("sessions", "Study sessions", "sessions", False),
    ("streak", "Current streak", "days", False),
    ("consistency", "Consistency", "0-1", False),
    ("pace", "Pace (median s / question)", "s", None),
    ("trend", "Score trend", "pts/week", False),
    ("days_inactive", "Days since last active", "days", True),
    ("eval_score", "Evaluation diagnostic score", "%", False),
]
KEYS = [f[0] for f in FEATURES]
META = {k: {"label": lbl, "unit": unit, "higher_is_riskier": hr} for k, lbl, unit, hr in FEATURES}


@dataclass
class Raw:
    """One student's raw activity, timestamps as datetimes."""
    info: dict
    tests: list = field(default_factory=list)  # (completed_at, score_pct) topic tests
    evals: list = field(default_factory=list)  # (completed_at, score_pct)
    abandoned: list = field(default_factory=list)  # started_at
    sessions: list = field(default_factory=list)  # (started_at, seconds)
    answer_times: list = field(default_factory=list)  # (answered_at, seconds)
    kt_topics: list = field(default_factory=list)
    kt_seq: list = field(default_factory=list)


def load(include_synthetic: bool = True, user_ids: list[int] | None = None, answer_times: bool = True) -> list[Raw]:
    """Raw activity for every student (or the given ids), in one pass per table.
    answer_times=False skips the per-answer timings (only `pace` needs them, and it is the slow query)."""
    cohort = kt_data.load_cohort(include_synthetic)
    if user_ids is not None:
        wanted = set(user_ids)
        cohort = [c for c in cohort if int(c[0]["id"]) in wanted]
    if not cohort:
        return []
    raws = {int(info["id"]): Raw(info=info, kt_topics=tids, kt_seq=seq) for info, tids, seq in cohort}
    ids = (tuple(raws),)
    for r in db.query(
        """SELECT user_id, kind, status, score_pct, started_at, completed_at FROM assessment_attempts
           WHERE user_id IN %s AND status IN ('completed', 'abandoned') AND kind <> 'class_test'
             AND COALESCE(ended_reason, '') <> 'not_accepted'""", ids):
        # Phase 1A: an evaluation rejected for too few real attempts is not a test the student abandoned.
        raw = raws[int(r["user_id"])]
        if r["status"] == "abandoned":
            raw.abandoned.append(r["started_at"])
        elif r["completed_at"] is not None and r["score_pct"] is not None:
            (raw.tests if r["kind"] == "topic" else raw.evals).append((r["completed_at"], float(r["score_pct"])))
    for r in db.query("SELECT user_id, started_at, COALESCE(duration, 0) AS duration FROM learning_sessions "
                      "WHERE user_id IN %s", ids):
        raws[int(r["user_id"])].sessions.append((r["started_at"], int(r["duration"])))
    for r in [] if not answer_times else db.query(
        """SELECT at.user_id, COALESCE(a.answered_at, at.completed_at) AS t, a.time_taken
           FROM assessment_answers a JOIN assessment_attempts at ON at.id = a.attempt_id
           WHERE at.user_id IN %s AND at.status = 'completed' AND a.time_taken IS NOT NULL""", ids):
        raws[int(r["user_id"])].answer_times.append((r["t"], int(r["time_taken"])))
    for raw in raws.values():
        raw.tests.sort()
        raw.evals.sort()
    return list(raws.values())


def labels() -> dict[int, dict]:
    """Ground truth for the synthetic students: {user_id: {at_risk, reason, flags}}."""
    return {int(r["user_id"]): {"at_risk": int(r["at_risk"]), "reason": r["at_risk_reason"],
                                "low_performance": int(r["risk_low_performance"]),
                                "low_engagement": int(r["risk_low_engagement"]),
                                "declining": int(r["risk_declining"])}
            for r in db.query("SELECT user_id, at_risk, at_risk_reason, risk_low_performance, "
                              "risk_low_engagement, risk_declining FROM sim_labels")}


def data_end(raws: list[Raw]) -> datetime:
    """The end of the recorded timeline: the end of the day of the latest activity."""
    latest = max((t for r in raws for t in _activity(r, None)), default=config.db_now())
    return latest.replace(hour=23, minute=59, second=59, microsecond=0)


def _activity(raw: Raw, cut: datetime | None):
    times = [t for t, _ in raw.tests] + [t for t, _ in raw.evals] + [t for t, _ in raw.sessions]
    return [t for t in times if cut is None or t <= cut]


def _kt(raw: Raw, cut: datetime, model: dict, params_cache: dict):
    """(overall knowledge, weak topic count) from the KT model run on answers up to the cut-off."""
    if not raw.kt_topics:
        return None, None
    key = tuple(raw.kt_topics)
    if key not in params_cache:
        params_cache[key] = _params_for(model, raw.kt_topics)
    params = params_cache[key]
    until = kt_data.to_days(cut)
    st = State.fresh(params)
    for x in raw.kt_seq:
        if x.t > until:
            break
        step(st, x, params)
    if not any(st.seen):
        return None, None
    scores = [100 * knowledge_at(st, params, k, until) for k in range(len(raw.kt_topics))]
    weak = sum(1 for k, s in enumerate(scores) if st.seen[k] and s < WEAK_BELOW)
    return sum(scores) / len(scores), weak


def _slope_per_week(points: list[tuple[datetime, float]]) -> float | None:
    if len(points) < 3:
        return None
    xs = [(t - points[0][0]).total_seconds() / 86400 / 7 for t, _ in points]
    ys = [s for _, s in points]
    mx, my = statistics.fmean(xs), statistics.fmean(ys)
    sxx = sum((x - mx) ** 2 for x in xs)
    if sxx == 0:
        return None
    return sum((x - mx) * (y - my) for x, y in zip(xs, ys)) / sxx


def vector(raw: Raw, cut: datetime, model: dict, params_cache: dict) -> dict:
    """The feature dict for one student as of `cut`. None = no evidence yet (imputed downstream)."""
    tests = [(t, s) for t, s in raw.tests if t <= cut]
    evals = [s for t, s in raw.evals if t <= cut]
    sessions = [(t, d) for t, d in raw.sessions if t <= cut]
    times = [d for t, d in raw.answer_times if t is not None and t <= cut]
    activity = _activity(raw, cut)
    days = sorted({t.date() for t in activity})

    window = cut - timedelta(days=ENGAGEMENT_DAYS)
    recent_days = {t.date() for t in activity if t > window}

    streak = 0
    if days:
        day = cut.date()
        if day not in days:
            day -= timedelta(days=1)
        have = set(days)
        while day in have:
            streak += 1
            day -= timedelta(days=1)

    if len(days) >= 2:
        gaps = [(b - a).days for a, b in zip(days, days[1:])]
        consistency = 1 / (1 + statistics.pstdev(gaps))
    else:
        consistency = 0.0

    joined = raw.info["created_at"]
    last = max(activity) if activity else joined
    knowledge, weak = _kt(raw, cut, model, params_cache)
    return {
        "kt_knowledge": knowledge,
        "weak_topics": weak,
        "avg_score": statistics.fmean(s for _, s in tests) if tests else None,
        "last_score": tests[-1][1] if tests else None,
        "tests": len(tests),
        "abandoned": sum(1 for t in raw.abandoned if t <= cut),
        "engagement": 100 * len(recent_days) / ENGAGEMENT_DAYS,
        "study_minutes": sum(d for _, d in sessions) / 60,
        "sessions": len(sessions),
        "streak": streak,
        "consistency": consistency,
        "pace": statistics.median(times) if times else None,
        "trend": _slope_per_week(tests),
        "days_inactive": max(0.0, (cut - last).total_seconds() / 86400),
        "eval_score": evals[0] if evals else None,
    }


def build(raws: list[Raw], cut_for) -> tuple[list[int], list[list[float | None]]]:
    """(user ids, rows in KEYS order). `cut_for(raw)` gives each student's cut-off."""
    model = load_model()
    cache: dict = {}
    ids, rows = [], []
    for raw in raws:
        v = vector(raw, cut_for(raw), model, cache)
        ids.append(int(raw.info["id"]))
        rows.append([v[k] for k in KEYS])
    return ids, rows


def early_cut(days: int):
    """Cut-off at `days` after the student joined (the early-warning window)."""
    return lambda raw: raw.info["created_at"] + timedelta(days=days)

