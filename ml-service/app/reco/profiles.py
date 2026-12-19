"""Learner profiles for the KNN path recommender (#14), and what each learner did next.

A profile is a student's state at a cut-off time: per-topic KT knowledge (0-100), which topics they
have practised, overall knowledge (the mean) and engagement (share of the last 14 days with activity,
the admin hub's figure). Built from the at-risk feature loader and the shipped KT model, so the three
features read the same data the same way.

A snapshot is a profile plus its outcome over the next WINDOW_DAYS: which topics the student practised
(answered or studied), how much each one's knowledge rose, and the first topic they turned to.
Neighbours' snapshots are what the recommender learns from; a target's own snapshot outcomes are
the ground truth when evaluating.
"""
from __future__ import annotations

from dataclasses import dataclass, field
from datetime import datetime, timedelta

from .. import config
from ..atrisk import features as F
from ..kt import data as kt_data
from ..kt.api import STRONG_FROM, WEAK_BELOW, _params_for, load_model
from ..kt.events import ANSWER, STUDY
from ..kt.logit import State, knowledge_at, step

WINDOW_DAYS = 7  # how far ahead "what they did next" looks
STEP_DAYS = 3  # spacing of a student's snapshots
FIRST_CUT_DAYS = 4  # first snapshot this long after the student's first interaction
MIN_ANSWERS = 10  # a profile needs at least this much evidence


@dataclass
class Snapshot:
    user_id: int
    cut: datetime
    topics: list[int]  # topic ids, aligned with the lists below
    knowledge: list[float]  # 0-100
    practised: list[bool]
    answers: int
    overall: float
    engagement: float  # 0-100
    # outcome over (cut, cut + WINDOW_DAYS]; None for a live profile
    gain: dict[int, float] | None = None  # topic id -> knowledge change, practised topics only
    first_next: int | None = None  # first topic practised after the cut
    meta: dict = field(default_factory=dict)

    def level(self, topic_id: int) -> str:
        k = self.topics.index(topic_id)
        if not self.practised[k]:
            return "unassessed"
        s = self.knowledge[k]
        return "strong" if s >= STRONG_FROM else "developing" if s >= WEAK_BELOW else "weak"


def _engagement(raw: F.Raw, cut: datetime) -> float:
    window = cut - timedelta(days=F.ENGAGEMENT_DAYS)
    days = {t.date() for t in F._activity(raw, cut) if t > window}
    return 100 * len(days) / F.ENGAGEMENT_DAYS


def _snapshots(raw: F.Raw, cuts: list[datetime], model: dict, cache: dict, outcome: bool) -> list[Snapshot]:
    """Step the KT model once through the student's history, reading profiles at every cut (and at
    cut + WINDOW_DAYS for the outcome)."""
    tids = raw.kt_topics
    if not tids or not cuts:
        return []
    key = tuple(tids)
    if key not in cache:
        cache[key] = _params_for(model, tids)
    params = cache[key]
    seq = raw.kt_seq
    marks = sorted({kt_data.to_days(c) for c in cuts}
                   | ({kt_data.to_days(c + timedelta(days=WINDOW_DAYS)) for c in cuts} if outcome else set()))
    st = State.fresh(params)
    at: dict[float, tuple] = {}
    i = n_answers = 0
    for m in marks:
        while i < len(seq) and seq[i].t <= m:
            step(st, seq[i], params)
            n_answers += seq[i].kind == ANSWER
            i += 1
        at[m] = ([100 * knowledge_at(st, params, k, m) for k in range(len(tids))],
                 [bool(st.seen[k] or st.studied[k]) for k in range(len(tids))], n_answers)

    out = []
    for c in cuts:
        t0 = kt_data.to_days(c)
        know, practised, n = at[t0]
        if n < MIN_ANSWERS:
            continue
        snap = Snapshot(user_id=int(raw.info["id"]), cut=c, topics=list(tids), knowledge=know,
                        practised=practised, answers=n, overall=sum(know) / len(know),
                        engagement=_engagement(raw, c))
        if outcome:
            t1 = kt_data.to_days(c + timedelta(days=WINDOW_DAYS))
            later = [x for x in seq if t0 < x.t <= t1 and x.kind in (ANSWER, STUDY)]
            done = {x.topic for x in later}
            know1 = at[t1][0]
            snap.gain = {tids[k]: know1[k] - know[k] for k in done}
            snap.first_next = tids[later[0].topic] if later else None
        out.append(snap)
    return out


def reference(include_synthetic: bool = True, user_ids: list[int] | None = None) -> list[Snapshot]:
    """Every student's snapshots whose outcome window has fully elapsed (in their recorded data),
    one every STEP_DAYS from FIRST_CUT_DAYS after their first interaction."""
    model = load_model()
    raws = F.load(include_synthetic, user_ids=user_ids, answer_times=False)
    cache: dict = {}
    out = []
    for raw in raws:
        if not raw.kt_seq:
            continue
        first = kt_data.from_days(raw.kt_seq[0].t)
        last = kt_data.from_days(raw.kt_seq[-1].t)
        cuts = []
        c = first + timedelta(days=FIRST_CUT_DAYS)
        while c + timedelta(days=WINDOW_DAYS) <= last:
            cuts.append(c)
            c += timedelta(days=STEP_DAYS)
        out.extend(_snapshots(raw, cuts, model, cache, outcome=True))
    return out


def current(user_id: int) -> tuple[dict | None, Snapshot | None]:
    """(student info, profile as of now). The profile is None for a student with too little KT evidence."""
    raws = F.load(include_synthetic=True, user_ids=[user_id], answer_times=False)
    if not raws:
        return None, None
    raw = raws[0]
    snaps = _snapshots(raw, [config.db_now()], load_model(), {}, outcome=False)
    return raw.info, (snaps[0] if snaps else None)
