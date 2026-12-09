"""Loads answers and study sessions from the shared DB as time-ordered interaction sequences."""
from __future__ import annotations

from collections import defaultdict
from datetime import datetime

from .. import db
from .events import ANSWER, DIFFICULTIES, FEEDBACK, FAST_SECONDS, SECONDS_PER_DAY, STUDY, STUDY_MIN_SECONDS, Interaction

EPOCH = datetime(2020, 1, 1)

# class-tests: teacher-hosted class tests do not feed KT (kind 'class_test' is skipped).
# Every completed answer, when it happened (answered_at, else the attempt's completion), oldest first.
_ANSWERS_SQL = """
    SELECT at.user_id, a.topic_id, q.difficulty, a.time_taken, a.is_correct,
           COALESCE(a.answered_at, at.completed_at, at.started_at) AS at_time, at.kind,
           at.id AS attempt_id, COALESCE(at.completed_at, a.answered_at, at.started_at) AS done_at
    FROM assessment_answers a
    JOIN assessment_attempts at ON at.id = a.attempt_id
    JOIN assessment_questions q ON q.id = a.question_id
    WHERE at.status = 'completed' AND at.kind <> 'class_test' AND a.is_correct IS NOT NULL {where}
    ORDER BY at.user_id, at_time, at.id, a.position
"""

# Study sessions long enough to count, stamped at their end (when the learning has happened).
_STUDY_SQL = """
    SELECT ls.user_id, ls.topic_id, COALESCE(ls.ended_at, ls.started_at) AS at_time
    FROM learning_sessions ls
    WHERE ls.topic_id IS NOT NULL AND ls.duration >= %s {where}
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
           WHERE at.user_id = %s AND at.status = 'completed' AND at.kind <> 'class_test'""",
        (user_id, user_id),
    )
    return sorted(int(r["id"]) for r in rows)


def _answer(r, k: int) -> Interaction:
    tt = r["time_taken"]
    return Interaction(topic=k, t=to_days(r["at_time"]), kind=ANSWER,
                       difficulty=DIFFICULTIES.index(r["difficulty"]),
                       fast=tt is not None and int(tt) <= FAST_SECONDS, correct=int(r["is_correct"]))


def _merge(answer_rows, study_rows, topic_index: dict[int, int]) -> dict[int, list[Interaction]]:
    """Per user, answers and study sessions on known topics, oldest first (stable within a tie)."""
    by_user: dict[int, list[Interaction]] = defaultdict(list)
    feedback: dict[tuple[int, int, int], float] = {}  # (user, attempt, topic) -> completion
    for r in answer_rows:
        k = topic_index.get(int(r["topic_id"]))
        if k is not None:
            x = _answer(r, k)
            by_user[int(r["user_id"])].append(x)
            # results are shown on submit; never before the answer itself
            feedback[(int(r["user_id"]), int(r["attempt_id"]), k)] = max(to_days(r["done_at"]), x.t)
    for (u, _, k), t in feedback.items():
        by_user[u].append(Interaction(topic=k, t=t, kind=FEEDBACK))
    for r in study_rows:
        k = topic_index.get(int(r["topic_id"]))
        if k is not None and r["at_time"] is not None:
            by_user[int(r["user_id"])].append(Interaction(topic=k, t=to_days(r["at_time"]), kind=STUDY))
    for seq in by_user.values():
        seq.sort(key=lambda x: (x.t, x.kind == FEEDBACK))
    return by_user


def load_training(topic_ids: list[int] | None = None, synthetic_only: bool = True):
    """(sequences by user, topic_ids) for training. Topic ids default to every answered topic.
    Students with no answers are dropped: there is nothing to predict for them."""
    where = "AND {u} IN (SELECT id FROM users WHERE is_synthetic = 1)" if synthetic_only else ""
    answer_rows = db.query(_ANSWERS_SQL.format(where=where.format(u="at.user_id")))
    study_rows = db.query(_STUDY_SQL.format(where=where.format(u="ls.user_id")), (STUDY_MIN_SECONDS,))
    if topic_ids is None:
        topic_ids = sorted({int(r["topic_id"]) for r in answer_rows})
    index = {t: i for i, t in enumerate(topic_ids)}
    sequences = _merge(answer_rows, study_rows, index)
    return {u: s for u, s in sequences.items() if any(x.kind == ANSWER for x in s)}, topic_ids


def load_student(user_id: int, topic_index: dict[int, int]) -> list[Interaction]:
    answer_rows = db.query(_ANSWERS_SQL.format(where="AND at.user_id = %s"), (user_id,))
    study_rows = db.query(_STUDY_SQL.format(where="AND ls.user_id = %s"), (STUDY_MIN_SECONDS, user_id))
    return _merge(answer_rows, study_rows, topic_index).get(user_id, [])


def load_cohort(include_synthetic: bool = True):
    """Every student in one pass: [(info, topic_ids, sequence)]. Topics per student follow
    student_topics() (their branch/semester's tested topics, plus anything they answered)."""
    where = "" if include_synthetic else "AND u.is_synthetic = 0"
    students = db.query(f"SELECT u.id, u.name, u.role, u.branch, u.semester, u.is_synthetic, u.created_at "
                        f"FROM users u WHERE u.role = 'STUDENT' {where} ORDER BY u.id")
    if not students:
        return []
    ids = tuple(int(s["id"]) for s in students)
    topics: dict[int, set[int]] = defaultdict(set)
    for r in db.query(
        """SELECT u.id AS user_id, t.id AS topic_id FROM users u
           JOIN subjects s ON s.branch = u.branch AND s.semester = u.semester
           JOIN topics t ON t.subject_id = s.id
           WHERE u.id IN %s AND EXISTS (SELECT 1 FROM assessment_questions q
                                        WHERE q.topic_id = t.id AND q.is_active = 1 AND q.is_evaluation = 0)""",
        (ids,),
    ):
        topics[int(r["user_id"])].add(int(r["topic_id"]))
    answer_rows = db.query(_ANSWERS_SQL.format(where="AND at.user_id IN %s"), (ids,))
    study_rows = db.query(_STUDY_SQL.format(where="AND ls.user_id IN %s"), (STUDY_MIN_SECONDS, ids))
    answers_by: dict[int, list] = defaultdict(list)
    for r in answer_rows:
        answers_by[int(r["user_id"])].append(r)
        topics[int(r["user_id"])].add(int(r["topic_id"]))
    study_by: dict[int, list] = defaultdict(list)
    for r in study_rows:
        study_by[int(r["user_id"])].append(r)
    out = []
    for info in students:
        u = int(info["id"])
        tids = sorted(topics[u])
        index = {t: i for i, t in enumerate(tids)}
        seq = _merge(answers_by[u], study_by[u], index).get(u, [])
        out.append((info, tids, seq))
    return out


def student_info(user_id: int) -> dict | None:
    rows = db.query(
        "SELECT id, name, role, branch, semester, is_synthetic, created_at FROM users WHERE id = %s", (user_id,)
    )
    return rows[0] if rows else None
