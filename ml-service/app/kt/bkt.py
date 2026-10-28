"""Baseline knowledge tracing (reported for comparison; the service uses logit.py): Bayesian
Knowledge Tracing extended with learning sessions, forgetting,
question difficulty and time-on-task, in the spirit of LPKT (a learning gain per interaction,
forgetting over the real gap since the topic was last practised).

For one student and one topic, knowledge has two parts:
  B  what the student lastingly knows (ability), inferred from their answers. It does not fade.
  G  what practice has added on top: study sessions and tests raise it, and it fades over gaps.
  P(knows) = B + (1 - B) * G.
Keeping them apart is what makes forgetting identifiable: decaying a single BKT state would also
erase the evidence about stable ability, so a fit drives the forget rate to zero.

Interactions, in time order, are answers (topic tests and the diagnostic), the feedback at the end of
each attempt, and study sessions:

  1. Forget.   delta = days since the topic was last practised (answered or studied).
               G <- G * (retain + (1 - retain) * exp(-forget_rate * delta))
               A forgetting curve with an asymptote: `retain` of the practice gain stays for good.
  2. Predict.  (answers) P(correct) = P * (1 - slip[d]) + (1 - P) * guess[d], d = question difficulty.
               This is what the held-out metric scores, so it uses nothing from the answer itself.
  3. Observe.  (answers) Bayes update of each part. A right or wrong answer is equally likely whichever
               way the student knows the topic, so both parts are scaled by the same likelihood ratio
               r = (1 - slip[d]) / P(correct) if right, slip[d] / (1 - P(correct)) if wrong
               (the exact marginal posteriors, kept factorised), moved only part of the way:
               B <- B + w * (B * r - B), same for G; w = 1 for a normal answer, fast_weight for a rapid
               one (time_taken <= FAST_SECONDS): rapid answers are mostly guesses, so they say little.
               Evidence about recent practice therefore fades with it.
  4. Learn.    study: G <- G + (1 - G) * learn_study.
               answers: each answer earns a learning gain learn[d] * w, but the app only shows right and
               wrong after the attempt is submitted, so the gains are banked and applied at the
               attempt's FEEDBACK event (its completion): G <- G + (1 - G) * (1 - prod(1 - learn[d] * w)).
               Applying them answer by answer would credit learning inside a sitting that cannot happen.

B starts at L0 (per topic), G at 0. Parameters: L0 per topic; learn, slip, guess per difficulty
(easy/medium/hard); learn_study; forget_rate (per day) and retain; fast_weight. Fitted by
maximum likelihood (L-BFGS-B).
"""
from __future__ import annotations

import math
from dataclasses import dataclass, field

from .events import ANSWER, DIFFICULTIES, FEEDBACK, STUDY, Interaction, answers  # noqa: F401


@dataclass
class Params:
    l0: list[float]  # per topic
    learn: list[float]  # per difficulty
    slip: list[float]
    guess: list[float]
    learn_study: float
    forget_rate: float  # per day
    retain: float  # long-term share of learned knowledge that does not fade
    fast_weight: float  # 0..1

    def to_dict(self, topic_ids: list[int]) -> dict:
        return {
            "l0": {str(t): round(p, 4) for t, p in zip(topic_ids, self.l0)},
            "learn": dict(zip(DIFFICULTIES, (round(x, 4) for x in self.learn))),
            "slip": dict(zip(DIFFICULTIES, (round(x, 4) for x in self.slip))),
            "guess": dict(zip(DIFFICULTIES, (round(x, 4) for x in self.guess))),
            "learn_study": round(self.learn_study, 4),
            "forget_rate_per_day": round(self.forget_rate, 5),
            "retain": round(self.retain, 4),
            "fast_weight": round(self.fast_weight, 4),
        }

    @classmethod
    def from_dict(cls, d: dict, topic_ids: list[int]) -> "Params":
        return cls(l0=[d["l0"][str(t)] for t in topic_ids],
                   learn=[d["learn"][x] for x in DIFFICULTIES],
                   slip=[d["slip"][x] for x in DIFFICULTIES],
                   guess=[d["guess"][x] for x in DIFFICULTIES],
                   learn_study=d.get("learn_study", 0.0), forget_rate=d["forget_rate_per_day"],
                   retain=d.get("retain", 0.0), fast_weight=d["fast_weight"])

    def half_life_days(self) -> float | None:
        """Days for the fading part of learned knowledge to halve."""
        return math.log(2) / self.forget_rate if self.forget_rate > 1e-9 and self.retain < 1 else None


@dataclass
class State:
    """Per-student running state, per topic: lasting knowledge b, fading practice gain g, last practice time."""
    b: list[float]
    g: list[float]
    last_t: list[float | None]
    seen: list[int] = field(default_factory=list)  # answers per topic
    studied: list[int] = field(default_factory=list)  # study sessions per topic
    unlearned: list[float] = field(default_factory=list)  # prod(1 - gain) of answers awaiting feedback

    @classmethod
    def fresh(cls, params: Params) -> "State":
        n = len(params.l0)
        return cls(b=list(params.l0), g=[0.0] * n, last_t=[None] * n, seen=[0] * n, studied=[0] * n,
                   unlearned=[1.0] * n)

    def practised(self, k: int) -> bool:
        return bool(self.seen[k] or self.studied[k])

    def knows(self, k: int) -> float:
        return self.b[k] + (1.0 - self.b[k]) * self.g[k]


EPS = 1e-6


def kept(params: Params, delta_days: float) -> float:
    """Share of the practice gain left after `delta_days` without practice."""
    if delta_days <= 0 or params.forget_rate <= 0:
        return 1.0
    return params.retain + (1.0 - params.retain) * math.exp(-params.forget_rate * delta_days)


def predict(p: float, params: Params, d: int) -> float:
    return p * (1.0 - params.slip[d]) + (1.0 - p) * params.guess[d]


def step(state: State, x: Interaction, params: Params) -> float | None:
    """Apply one interaction to `state` in place. For an answer, returns the prediction made before
    seeing it; for a study session, None."""
    k = x.topic
    b, g = state.b[k], state.g[k]
    if state.last_t[k] is not None:
        g *= kept(params, x.t - state.last_t[k])

    pred = None
    if x.kind == FEEDBACK:
        g = g + (1.0 - g) * (1.0 - state.unlearned[k])
        state.unlearned[k] = 1.0
    elif x.kind == STUDY:
        g = g + (1.0 - g) * params.learn_study
        state.studied[k] += 1
    else:
        d = x.difficulty
        p = b + (1.0 - b) * g
        pred = predict(p, params, d)
        slip = params.slip[d]
        # Likelihood ratio of "knows": the same for either source, since knowing either way answers alike.
        ratio = (1.0 - slip) / pred if x.correct else slip / (1.0 - pred)
        w = params.fast_weight if x.fast else 1.0
        b = b + w * (b * ratio - b)
        g = g + w * (g * ratio - g)
        state.unlearned[k] *= 1.0 - params.learn[d] * w
        state.seen[k] += 1

    state.b[k] = min(max(b, EPS), 1 - EPS)
    state.g[k] = min(max(g, 0.0), 1 - EPS)
    state.last_t[k] = x.t
    return pred


def at_time(state: State, params: Params, k: int, t: float) -> float:
    """P(knows topic k) at time t, after forgetting since its last practice (no update)."""
    g = state.g[k]
    if state.last_t[k] is not None:
        g *= kept(params, t - state.last_t[k])
    return state.b[k] + (1.0 - state.b[k]) * g


def run(seq: list[Interaction], params: Params) -> list[float]:
    """Predictions for every answer in one student's time-ordered sequence (study sessions update
    the state but are not predicted)."""
    state = State.fresh(params)
    out = []
    for x in seq:
        pred = step(state, x, params)
        if pred is not None:
            out.append(pred)
    return out


def neg_log_likelihood(params: Params, sequences: list[list[Interaction]]) -> float:
    total = 0.0
    for seq in sequences:
        state = State.fresh(params)
        for x in seq:
            pred = step(state, x, params)
            if pred is None:
                continue
            pred = min(max(pred, 1e-6), 1 - 1e-6)
            total -= math.log(pred if x.correct else 1.0 - pred)
    return total
