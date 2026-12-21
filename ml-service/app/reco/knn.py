"""KNN learning-path recommender (#14), after Tang (2025): an improved KNN with an adaptive k.

For a target learner:
  1. Profile: per-topic KT knowledge, which topics they have practised, overall knowledge, engagement
     (profiles.py).
  2. Distance to every reference snapshot of OTHER learners (their profile at some past cut-off, with
     what they did over the following week), keeping each learner's nearest snapshot only.
     Weighted Euclidean over the 0-1 scaled parts:
         d^2 = mean_k (dknow_k)^2 + W_PRACTISED * mean_k (dpractised_k)^2
               + W_OVERALL * (doverall)^2 + W_ENGAGEMENT * (dengagement)^2
  3. Adaptive k: the radius is (1 + tau) times the distance to the KMIN-th nearest snapshot, and k is
     every snapshot inside it, clamped to [KMIN, KMAX]. Dense regions of learner space use more
     neighbours; an unusual learner keeps only the few that are really alike. tau is tuned by
     nested cross-validation (evaluate.py).
  4. Neighbour weights: 1 / (d + eps), times (1 + stronger_bonus) for a neighbour who is slightly
     stronger overall (0 to STRONGER_BAND points above the target): the learners a step ahead.
  5. Candidates are the target's not-yet-strong topics (weak, developing or unassessed). Each scores
         expected gain  = sum_i w_i * max(gain_i(t), 0) / sum_i w_i      (points over the next week)
         next share     = sum_i w_i * [first topic i turned to == t] / sum_i w_i
         score          = expected gain + gamma * 100 * next share
     and weak topics get a (1 + weak_bonus) priority. Highest score first.
"""
from __future__ import annotations

import math
from dataclasses import dataclass

import numpy as np

from .profiles import Snapshot

KMIN, KMAX = 5, 40
W_PRACTISED, W_OVERALL, W_ENGAGEMENT = 0.5, 1.0, 0.5
STRONGER_BAND = 15.0  # points of overall knowledge
EPS = 0.02


@dataclass
class Config:
    adaptive: bool = True
    tau: float = 0.5
    k: int = 10  # used when adaptive is False
    stronger_bonus: float = 1.0
    gamma: float = 0.5
    weak_bonus: float = 0.25

    def to_dict(self) -> dict:
        return dict(self.__dict__)


class Reference:
    """Reference snapshots as aligned matrices over one topic list (NaN where a learner lacks a topic)."""

    def __init__(self, snaps: list[Snapshot]):
        self.snaps = snaps
        self.topics = sorted({t for s in snaps for t in s.topics})
        col = {t: j for j, t in enumerate(self.topics)}
        n, m = len(snaps), len(self.topics)
        self.know = np.full((n, m), np.nan)
        self.prac = np.full((n, m), np.nan)
        self.gain = np.full((n, m), np.nan)  # NaN = not practised in the window
        self.first = np.full((n, m), 0.0)
        for i, s in enumerate(snaps):
            for t, kv, p in zip(s.topics, s.knowledge, s.practised):
                self.know[i, col[t]] = kv / 100
                self.prac[i, col[t]] = float(p)
            for t, g in (s.gain or {}).items():
                if t in col:
                    self.gain[i, col[t]] = g
            if s.first_next in col:
                self.first[i, col[s.first_next]] = 1.0
        self.overall = np.array([s.overall for s in snaps]) / 100
        self.engagement = np.array([s.engagement for s in snaps]) / 100
        self.users = np.array([s.user_id for s in snaps])
        self.cut_days = np.array([s.cut.timestamp() / 86400 for s in snaps])
        self.col = col

    def distances(self, target: Snapshot) -> np.ndarray:
        """Distance from the target to every reference snapshot (inf for the target's own)."""
        idx = [self.col[t] for t in target.topics if t in self.col]
        tk = np.array([target.knowledge[target.topics.index(self.topics[j])] / 100 for j in idx])
        tp = np.array([float(target.practised[target.topics.index(self.topics[j])]) for j in idx])
        with np.errstate(invalid="ignore"):
            dk = np.nanmean((self.know[:, idx] - tk) ** 2, axis=1)
            dp = np.nanmean((self.prac[:, idx] - tp) ** 2, axis=1)
        d2 = (np.nan_to_num(dk, nan=1.0) + W_PRACTISED * np.nan_to_num(dp, nan=1.0)
              + W_OVERALL * (self.overall - target.overall / 100) ** 2
              + W_ENGAGEMENT * (self.engagement - target.engagement / 100) ** 2)
        d = np.sqrt(d2)
        d[self.users == target.user_id] = np.inf  # never your own past
        return d


def nearest_per_learner(ref: Reference, d: np.ndarray) -> np.ndarray:
    """Snapshot indices nearest first, keeping only each learner's closest snapshot, so k neighbours
    are k different learners (one learner's snapshots a few days apart would otherwise crowd out others)."""
    order = np.argsort(d, kind="stable")
    _, first = np.unique(ref.users[order], return_index=True)
    return order[np.sort(first)]


def neighbours(d: np.ndarray, order: np.ndarray, cfg: Config) -> np.ndarray:
    """Indices of the chosen neighbours (nearest first). `order` = nearest_per_learner(...)."""
    finite = int(np.isfinite(d[order]).sum())
    if cfg.adaptive:
        kmin = min(KMIN, finite)
        if kmin == 0:
            return order[:0]
        radius = (1 + cfg.tau) * d[order[kmin - 1]]
        k = int(np.searchsorted(d[order[:finite]], radius, side="right"))
        k = max(kmin, min(KMAX, k))
    else:
        k = min(cfg.k, finite)
    return order[:k]


@dataclass
class Scored:
    topic_id: int
    score: float
    expected_gain: float
    next_share: float
    practised_by: int  # neighbours who practised it in their next week
    improved_by: int  # ... and whose knowledge rose
    mean_gain: float | None  # among those who practised it
    k: int


def score(ref: Reference, target: Snapshot, d: np.ndarray, order: np.ndarray, cfg: Config,
          candidates: list[int]) -> list[Scored]:
    """Candidates ranked best first."""
    nb = neighbours(d, order, cfg)
    if len(nb) == 0:
        return []
    w = 1 / (d[nb] + EPS)
    ahead = ref.overall[nb] * 100 - target.overall
    w = w * np.where((ahead >= 0) & (ahead <= STRONGER_BAND), 1 + cfg.stronger_bonus, 1.0)
    wsum = w.sum()
    out = []
    for t in candidates:
        j = ref.col.get(t)
        if j is None:
            continue
        g = ref.gain[nb, j]
        did = ~np.isnan(g)
        exp_gain = float((w * np.where(did, np.maximum(g, 0), 0)).sum() / wsum)
        nxt = float((w * ref.first[nb, j]).sum() / wsum)
        s = exp_gain + cfg.gamma * 100 * nxt
        if target.level(t) == "weak":
            s *= 1 + cfg.weak_bonus
        out.append(Scored(topic_id=t, score=s, expected_gain=exp_gain, next_share=nxt,
                          practised_by=int(did.sum()), improved_by=int((did & (np.nan_to_num(g) > 0)).sum()),
                          mean_gain=float(np.mean(g[did])) if did.any() else None, k=len(nb)))
    out.sort(key=lambda r: (-r.score, target.knowledge[target.topics.index(r.topic_id)]))
    return out


def candidates(target: Snapshot) -> list[int]:
    """The target's not-yet-strong topics."""
    return [t for t in target.topics if target.level(t) != "strong"]


# personalise-fixes 2: the level sentence always matches the topic's real level.
LEVEL_SENTENCE = {
    "weak": "It is one of your weak topics.",
    "developing": "It is still developing.",
    "unassessed": "It is not assessed yet.",
    "strong": "It is already strong.",
}


def level_sentence(level: str) -> str:
    return LEVEL_SENTENCE.get(level, LEVEL_SENTENCE["unassessed"])


def reason(r: Scored, level: str) -> str:
    """One short line on why the topic is recommended."""
    if r.practised_by == 0:
        return f"Learners like you have not reached it yet. {level_sentence(level)}"
    lead = "Learners like you improved most here" if r.improved_by and (r.mean_gain or 0) > 0 \
        else "Learners like you worked on this next"
    gain = f", gaining {r.mean_gain:+.0f} points on average" if r.mean_gain is not None and r.mean_gain > 0 else ""
    return f"{lead}: {r.practised_by} of your {r.k} most similar learners practised it in their next week{gain}. {level_sentence(level)}"


def finite_or_none(x: float | None, nd: int = 1):
    return None if x is None or not math.isfinite(x) else round(x, nd)
