"""Knowledge tracing used by the service: a logit-space tracer with a fading practice boost.

Close in spirit to LPKT (a continuous knowledge state, a learning gain per interaction, and
forgetting over the real time gap since the topic was last practised) but small and interpretable.
For one student and topic k, with question difficulty d:

    P(correct) = sigmoid(mu[k] + ability + theta[k] + boost[k] - beta[d])

  mu[k]      how hard topic k is for the population (fitted)
  beta[d]    difficulty of an easy / medium / hard question (easy fixed at 0)
  ability    this student's general ability, shared by every topic. Starts at 0 and moves after
             every answer on any topic by an Elo-style step that shrinks as evidence accumulates:
                 ability += w * ks / (1 + kcs * N) * (correct - P(correct)),  N = answers so far
             Without it each new topic would start at the population average, pulling strong and
             weak students' estimates toward the middle.
  theta[k]   their lasting ability on topic k relative to that. Starts at 0, same kind of step:
                 theta[k] += w * k0 / (1 + kc * n[k]) * (correct - P(correct))
  boost[k]   what recent practice adds on top. It grows with
                 study session:          boost += gain_study
                 attempt feedback:       boost += sum over its answers of gain[d] * w
             (the app shows right/wrong only when an attempt is submitted, so learning from a test's
             answers lands then) and fades with the days since the topic was last practised:
                 boost *= retain + (1 - retain) * exp(-forget_rate * days)
             `retain` is the share of a boost that becomes long-term; the rest is forgotten.
  w          1 for a normal answer, fast_weight for a rapid one (time_taken <= FAST_SECONDS):
             rapid answers are mostly guesses, so they move the state less and teach less.

Keeping lasting ability (ability, theta) apart from the fading boost is what lets forgetting be fitted:
evidence about what a student can do does not decay, practice does.

The displayed knowledge level (0-100) is P(correct) on a medium question right now.
Every parameter is fitted by maximum likelihood (L-BFGS-B) in train.py.
"""
from __future__ import annotations

import math
from dataclasses import dataclass, field

from .events import DIFFICULTIES, FEEDBACK, STUDY, Interaction

MEDIUM = DIFFICULTIES.index("medium")


@dataclass
class Params:
    mu: list[float]  # per topic
    beta: list[float]  # per difficulty, beta[0] = 0
    k0: float
    kc: float
    ks: float  # student-wide ability step
    kcs: float  # how fast that step shrinks
    gain: list[float]  # per difficulty, per answer (lands at feedback)
    gain_study: float
    forget_rate: float  # per day
    retain: float  # long-term share of a practice boost
    fast_weight: float

    def to_dict(self, topic_ids: list[int]) -> dict:
        r = lambda x, n=4: round(float(x), n)  # noqa: E731
        return {
            "mu": {str(t): r(m) for t, m in zip(topic_ids, self.mu)},
            "beta": dict(zip(DIFFICULTIES, map(r, self.beta))),
            "k0": r(self.k0), "kc": r(self.kc), "ks": r(self.ks), "kcs": r(self.kcs),
            "gain": dict(zip(DIFFICULTIES, map(r, self.gain))),
            "gain_study": r(self.gain_study),
            "forget_rate_per_day": r(self.forget_rate, 5),
            "retain": r(self.retain),
            "fast_weight": r(self.fast_weight),
        }

    @classmethod
    def from_dict(cls, d: dict, topic_ids: list[int]) -> "Params":
        return cls(mu=[d["mu"][str(t)] for t in topic_ids], beta=[d["beta"][x] for x in DIFFICULTIES],
                   k0=d["k0"], kc=d["kc"], ks=d.get("ks", 0.0), kcs=d.get("kcs", 0.0), gain=[d["gain"][x] for x in DIFFICULTIES], gain_study=d["gain_study"],
                   forget_rate=d["forget_rate_per_day"], retain=d["retain"], fast_weight=d["fast_weight"])

    def half_life_days(self) -> float | None:
        """Days for the fading part of a practice boost to halve."""
        return math.log(2) / self.forget_rate if self.forget_rate > 1e-9 and self.retain < 1 else None


@dataclass
class State:
    ability: float
    theta: list[float]
    boost: list[float]
    last_t: list[float | None]
    seen: list[int] = field(default_factory=list)  # answers per topic
    studied: list[int] = field(default_factory=list)  # study sessions per topic
    banked: list[float] = field(default_factory=list)  # gain from answers awaiting feedback
    answered: int = 0  # answers on any topic

    @classmethod
    def fresh(cls, params: Params) -> "State":
        n = len(params.mu)
        return cls(ability=0.0, theta=[0.0] * n, boost=[0.0] * n, last_t=[None] * n, seen=[0] * n, studied=[0] * n,
                   banked=[0.0] * n)

    def practised(self, k: int) -> bool:
        return bool(self.seen[k] or self.studied[k])


def sigmoid(z: float) -> float:
    if z >= 0:
        return 1.0 / (1.0 + math.exp(-z))
    e = math.exp(z)
    return e / (1.0 + e)


def kept(params: Params, days: float) -> float:
    """Share of a practice boost left after `days` without practice."""
    if days <= 0 or params.forget_rate <= 0:
        return 1.0
    return params.retain + (1.0 - params.retain) * math.exp(-params.forget_rate * days)


def predict(state: State, params: Params, k: int, d: int, boost: float | None = None) -> float:
    b = state.boost[k] if boost is None else boost
    return sigmoid(params.mu[k] + state.ability + state.theta[k] + b - params.beta[d])


def step(state: State, x: Interaction, params: Params) -> float | None:
    """Apply one interaction to `state` in place. For an answer, returns the prediction made before
    seeing it; otherwise None."""
    k = x.topic
    if state.last_t[k] is not None:
        state.boost[k] *= kept(params, x.t - state.last_t[k])
    state.last_t[k] = x.t

    if x.kind == STUDY:
        state.boost[k] += params.gain_study
        state.studied[k] += 1
        return None
    if x.kind == FEEDBACK:
        state.boost[k] += state.banked[k]
        state.banked[k] = 0.0
        return None

    pred = predict(state, params, k, x.difficulty)
    w = params.fast_weight if x.fast else 1.0
    surprise = x.correct - pred
    state.ability += w * params.ks / (1.0 + params.kcs * state.answered) * surprise
    state.theta[k] += w * params.k0 / (1.0 + params.kc * state.seen[k]) * surprise
    state.banked[k] += params.gain[x.difficulty] * w
    state.seen[k] += 1
    state.answered += 1
    return pred


def knowledge_at(state: State, params: Params, k: int, t: float) -> float:
    """P(correct on a medium question) for topic k at time t, after forgetting since its last practice."""
    boost = state.boost[k]
    if state.last_t[k] is not None:
        boost *= kept(params, t - state.last_t[k])
    return predict(state, params, k, MEDIUM, boost)


def knowledge_now(state: State, params: Params, k: int) -> float:
    """Same, as of the topic's last practice (no fading applied)."""
    return predict(state, params, k, MEDIUM)


def overall_level(state: State, params: Params) -> float:
    """The student's overall level: P(correct on a medium question) from the topic offsets and the
    student-wide ability alone, averaged over topics. It is the part that moves every topic together;
    per-topic ability and recent practice sit on top of it."""
    return sum(sigmoid(m + state.ability - params.beta[MEDIUM]) for m in params.mu) / len(params.mu)


def run(seq: list[Interaction], params: Params) -> list[float]:
    """Predictions for every answer in one student's time-ordered sequence."""
    state = State.fresh(params)
    return [p for p in (step(state, x, params) for x in seq) if p is not None]


def neg_log_likelihood(params: Params, sequences: list[list[Interaction]]) -> float:
    total = 0.0
    for seq in sequences:
        state = State.fresh(params)
        for x in seq:
            pred = step(state, x, params)
            if pred is None:
                continue
            pred = min(max(pred, 1e-9), 1 - 1e-9)
            total -= math.log(pred if x.correct else 1.0 - pred)
    return total

