"""Interactions the knowledge-tracing models consume, shared by every model."""
from __future__ import annotations

from dataclasses import dataclass

DIFFICULTIES = ("easy", "medium", "hard")
FAST_SECONDS = 12  # the simulator's rapid-guess band is 3-12 s, at near-chance accuracy
STUDY_MIN_SECONDS = 300  # shorter sessions are a skim, not study
SECONDS_PER_DAY = 86400.0

# ANSWER: one graded answer. STUDY: a study session on the topic. FEEDBACK: an attempt was submitted
# and its results shown (the app shows right/wrong only then), once per (attempt, topic).
ANSWER, STUDY, FEEDBACK = 0, 1, 2


@dataclass
class Interaction:
    topic: int  # topic index
    t: float  # days since a fixed origin
    kind: int = ANSWER
    difficulty: int = 0  # index into DIFFICULTIES (answers)
    fast: bool = False
    correct: int = 0  # 0/1 (answers)


def answers(seq: list[Interaction]) -> list[Interaction]:
    return [x for x in seq if x.kind == ANSWER]
