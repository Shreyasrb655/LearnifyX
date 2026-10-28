"""Loads answers from the shared DB as time-ordered interaction sequences."""
from __future__ import annotations

from collections import defaultdict
from datetime import datetime

from .. import db
from .model import DIFFICULTIES, FAST_SECONDS, SECONDS_PER_DAY, Interaction

EPOCH = datetime(2020, 1, 1)

# Every completed answer, when it happened (answered_at, else the attempt's completion), oldest first.
_ANSWERS_SQL = """
    SELECT at.user_id, a.topic_id, q.difficulty, a.time_taken, a.is_correct,
           COALESCE(a.answered_at, at.completed_at, at.started_at) AS at_time, at.kind
    FROM assessment_answers a
    JOIN assessment_attempts at ON at.id = a.attempt_id
    JOIN assessment_questions q ON q.id = a.question_id
    WHERE at.status = 'completed' AND a.is_correct IS NOT NULL {where}
    ORDER BY at.user_id, at_time, at.id, a.position
"""


def to_days(ts: datetime) -> float:
    return (ts - EPOCH).total_seconds() / SECONDS_PER_DAY


def from_days(t: float) -> datetime:
    from datetime import timedelta
    return EPOCH + timedelta(days=t)


def topic_catalog(topic_ids: list[int] | None = None) -> list[dict]:
    """Topics with their subject, for labelling. With no ids: every topic that has graded answers."""
    if topic_ids is not None and not topic_ids:
        return []
    where = "WHERE t.id IN %s" if topic_ids else "WHERE t.id IN (SELECT DISTINCT topic_id FROM assessment_answers)"
    rows = db.query(
        f"""SELECT t.id, t.name, t.difficulty, t.order_index, s.id AS subject_id, s.name AS subject_name
            FROM topics t JOIN subjects s ON s.id = t.subject_id {where}
            ORDER BY s.name, t.order_index, t.id""",
        (tuple(topic_ids),) if topic_ids else None,
    )
    return rows


def student_topics(user_id: int) -> list[int]:
    """Topics a student should be tracked on: their branch/semester's topics that have a topic test,
    plus anything they have actually answered."""
    rows = db.query(
        """SELECT t.id FROM topics t JOIN subjects s ON s.id = t.subject_id JOIN users u ON u.id = %s
           WHERE s.branch = u.branch AND s.semester = u.semester
             AND EXISTS (SELECT 1 FROM assessment_questions q
                         WHERE q.topic_id = t.id AND q.is_active = 1 AND q.is_evaluation = 0)
           UNION
           SELECT DISTINCT a.topic_id FROM assessment_answers a
           JOIN assessment_attempts at ON at.id = a.attempt_id
           WHERE at.user_id = %s AND at.status = 'completed'""",
        (user_id, user_id),
    )
    return sorted(int(r["id"]) for r in rows)


def _rows_to_interactions(rows, topic_index: dict[int, int]):
    out = []
    for r in rows:
        k = topic_index.get(int(r["topic_id"]))
        if k is None:
            continue
        tt = r["time_taken"]
        out.append(Interaction(
            topic=k,
            difficulty=DIFFICULTIES.index(r["difficulty"]),
            fast=tt is not None and int(tt) <= FAST_SECONDS,
            correct=int(r["is_correct"]),
            t=to_days(r["at_time"]),
        ))
    return out


def load_training(topic_ids: list[int] | None = None, synthetic_only: bool = True):
    """(sequences by user, topic_ids) for training. Topic ids default to every answered topic."""
    where = "AND at.user_id IN (SELECT id FROM users WHERE is_synthetic = 1)" if synthetic_only else ""
    rows = db.query(_ANSWERS_SQL.format(where=where))
    if topic_ids is None:
        topic_ids = sorted({int(r["topic_id"]) for r in rows})
    index = {t: i for i, t in enumerate(topic_ids)}
    by_user: dict[int, list] = defaultdict(list)
    for r in rows:
        by_user[int(r["user_id"])].append(r)
    sequences = {u: _rows_to_interactions(rs, index) for u, rs in by_user.items()}
    return {u: s for u, s in sequences.items() if s}, topic_ids


def load_student(user_id: int, topic_index: dict[int, int]):
    rows = db.query(_ANSWERS_SQL.format(where="AND at.user_id = %s"), (user_id,))
    return _rows_to_interactions(rows, topic_index)


def student_info(user_id: int) -> dict | None:
    rows = db.query(
        "SELECT id, name, role, branch, semester, is_synthetic, created_at FROM users WHERE id = %s", (user_id,)
    )
    return rows[0] if rows else None
