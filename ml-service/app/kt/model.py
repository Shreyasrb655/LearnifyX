"""Knowledge tracing: Bayesian Knowledge Tracing extended with forgetting, question difficulty
and time-on-task, in the spirit of LPKT (learning gain per interaction, forgetting over the real
gap since the topic was last practised).

For one student and one topic, P = P(knows topic). At each answer, in time order:

  1. Forget.   delta = days since the last answer on this topic.
               P <- L0 + (P - L0) * exp(-forget_rate * delta)        (only when P > L0)
               Knowledge above the topic's starting level decays back toward it; gaps cost, practice
               doesn't go below where the student started.
  2. Predict.  P(correct) = P * (1 - slip[d]) + (1 - P) * guess[d]  where d = question difficulty.
               This is what the held-out metric scores, so it uses nothing from the answer itself.
  3. Observe.  Bayes posterior of "knows" given right/wrong, then move only part of the way there:
               P <- P + w * (posterior - P), w = 1 for a normal answer, fast_weight for a rapid one
               (time_taken <= FAST_SECONDS). Rapid answers are mostly guesses, so they say little.
  4. Learn.    P <- P + (1 - P) * learn[d] * w   (the learning gain of the interaction).

Parameters: L0 per topic; learn, slip, guess per difficulty (easy/medium/hard); one shared
forget_rate (per day) and one fast_weight. Fitted by maximum likelihood (L-BFGS-B).
"""
from __future__ import annotations

import math
from dataclasses import dataclass, field

DIFFICULTIES = ("easy", "medium", "hard")
FAST_SECONDS = 12  # the simulator's rapid-guess band is 3-12 s, at near-chance accuracy
SECONDS_PER_DAY = 86400.0


@dataclass
class Interaction:
    topic: int  # topic index into Params.l0
    difficulty: int  # index into DIFFICULTIES
    fast: bool
    correct: int  # 0/1
    t: float  # days since epoch (any fixed origin)


@dataclass
class Params:
    l0: list[float]  # per topic
    learn: list[float]  # per difficulty
    slip: list[float]
    guess: list[float]
    forget_rate: float  # per day
    fast_weight: float  # 0..1

    # ---- flat vector for the optimiser ----
    def to_vector(self) -> list[float]:
        return [*self.l0, *self.learn, *self.slip, *self.guess, self.forget_rate, self.fast_weight]

    @classmethod
    def from_vector(cls, v, n_topics: int) -> "Params":
        v = list(map(float, v))
        k = n_topics
        return cls(l0=v[:k], learn=v[k:k + 3], slip=v[k + 3:k + 6], guess=v[k + 6:k + 9],
                   forget_rate=v[k + 9], fast_weight=v[k + 10])

    @staticmethod
    def bounds(n_topics: int) -> list[tuple[float, float]]:
        # slip/guess < 0.5 keeps the model identifiable (a "knowing" student is more likely right).
        return ([(0.01, 0.99)] * n_topics + [(0.001, 0.6)] * 3 + [(0.01, 0.45)] * 3 + [(0.01, 0.45)] * 3
                + [(0.0, 2.0), (0.0, 1.0)])

    @classmethod
    def initial(cls, n_topics: int) -> "Params":
        return cls(l0=[0.4] * n_topics, learn=[0.1] * 3, slip=[0.1] * 3, guess=[0.2] * 3,
                   forget_rate=0.05, fast_weight=0.5)

    def to_dict(self, topic_ids: list[int]) -> dict:
        return {
            "l0": {str(t): round(p, 4) for t, p in zip(topic_ids, self.l0)},
            "learn": dict(zip(DIFFICULTIES, (round(x, 4) for x in self.learn))),
            "slip": dict(zip(DIFFICULTIES, (round(x, 4) for x in self.slip))),
            "guess": dict(zip(DIFFICULTIES, (round(x, 4) for x in self.guess))),
            "forget_rate_per_day": round(self.forget_rate, 5),
            "fast_weight": round(self.fast_weight, 4),
        }

    @classmethod
    def from_dict(cls, d: dict, topic_ids: list[int]) -> "Params":
        return cls(l0=[d["l0"][str(t)] for t in topic_ids],
                   learn=[d["learn"][x] for x in DIFFICULTIES],
                   slip=[d["slip"][x] for x in DIFFICULTIES],
                   guess=[d["guess"][x] for x in DIFFICULTIES],
                   forget_rate=d["forget_rate_per_day"], fast_weight=d["fast_weight"])


@dataclass
class State:
    """Per-student running state: P(knows) and the last practice time, per topic."""
    p: list[float]
    last_t: list[float | None]
    seen: list[int] = field(default_factory=list)

    @classmethod
    def fresh(cls, params: Params) -> "State":
        n = len(params.l0)
        return cls(p=list(params.l0), last_t=[None] * n, seen=[0] * n)


def decay(p: float, l0: float, forget_rate: float, delta_days: float) -> float:
    if p <= l0 or delta_days <= 0 or forget_rate <= 0:
        return p
    return l0 + (p - l0) * math.exp(-forget_rate * delta_days)


def predict(p: float, params: Params, d: int) -> float:
    return p * (1.0 - params.slip[d]) + (1.0 - p) * params.guess[d]


def step(state: State, x: Interaction, params: Params) -> float:
    """Apply one interaction to `state` in place. Returns the prediction made before seeing it."""
    k, d = x.topic, x.difficulty
    p = state.p[k]
    if state.last_t[k] is not None:
        p = decay(p, params.l0[k], params.forget_rate, x.t - state.last_t[k])

    pred = predict(p, params, d)
    slip, guess = params.slip[d], params.guess[d]
    if x.correct:
        post = p * (1.0 - slip) / pred
    else:
        post = p * slip / (1.0 - pred)
    w = params.fast_weight if x.fast else 1.0
    p = p + w * (post - p)
    p = p + (1.0 - p) * params.learn[d] * w

    state.p[k] = min(max(p, 1e-6), 1 - 1e-6)
    state.last_t[k] = x.t
    state.seen[k] += 1
    return pred


def at_time(state: State, params: Params, k: int, t: float) -> float:
    """P(knows topic k) at time t, after forgetting since its last practice (no update)."""
    if state.last_t[k] is None:
        return state.p[k]
    return decay(state.p[k], params.l0[k], params.forget_rate, t - state.last_t[k])


def run(seq: list[Interaction], params: Params) -> list[float]:
    """Predictions for every interaction in one student's time-ordered sequence."""
    state = State.fresh(params)
    return [step(state, x, params) for x in seq]


def neg_log_likelihood(params: Params, sequences: list[list[Interaction]]) -> float:
    total = 0.0
    for seq in sequences:
        for pred, x in zip(run(seq, params), seq):
            pred = min(max(pred, 1e-6), 1 - 1e-6)
            total -= math.log(pred if x.correct else 1.0 - pred)
    return total
