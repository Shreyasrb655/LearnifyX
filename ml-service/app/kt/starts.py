"""Final pass A2: a topic whose only evidence is the evaluation shows the evaluation's starting level.

The same rule and numbers as the Node app (backend/src/services/evaluationStarts.js and
profileRules.evaluationStart); keep them in step. Knowledge tracing takes over a topic once the student
has any other graded answer on it (a topic test). Class tests never count, as for KT itself.
"""
from __future__ import annotations

import math

from .. import db

AT = {0: 30.0, 50: 55.0, 100: 80.0}
ONE = {0: 35.0, 100: 70.0}


def start_from(score: float, items: int) -> float:
    s = min(100.0, max(0.0, float(score)))
    if int(items) == 1:
        v = ONE[0] + (ONE[100] - ONE[0]) * (s / 100)
    elif s <= 50:
        v = AT[0] + (AT[50] - AT[0]) * (s / 50)
    else:
        v = AT[50] + (AT[100] - AT[50]) * ((s - 50) / 50)
    return math.floor(v * 10 + 0.5) / 10  # halves go up, as Math.round does in Node (round() gave 61.2 for 61.25)


_SQL = """
SELECT tm.user_id, tm.topic_id, tm.evaluation_score,
       COALESCE(e.n, 0) AS items, COALESCE(o.n, 0) AS other
  FROM topic_mastery tm
  LEFT JOIN (
    SELECT at.user_id, a.topic_id, COUNT(*) AS n
      FROM assessment_answers a
      JOIN assessment_attempts at ON at.id = a.attempt_id
      JOIN (SELECT user_id, MAX(id) AS id FROM assessment_attempts
             WHERE kind = 'evaluation' AND status = 'completed' AND user_id IN %(ids)s GROUP BY user_id) le ON le.id = at.id
     WHERE a.response IS NOT NULL
     GROUP BY at.user_id, a.topic_id) e ON e.user_id = tm.user_id AND e.topic_id = tm.topic_id
  LEFT JOIN (
    SELECT at.user_id, a.topic_id, COUNT(*) AS n
      FROM assessment_answers a
      JOIN assessment_attempts at ON at.id = a.attempt_id
     WHERE at.status = 'completed' AND at.kind NOT IN ('evaluation', 'class_test') AND a.is_correct IS NOT NULL
       AND at.user_id IN %(ids)s
     GROUP BY at.user_id, a.topic_id) o ON o.user_id = tm.user_id AND o.topic_id = tm.topic_id
 WHERE tm.evaluation_score IS NOT NULL AND tm.user_id IN %(ids)s
"""


def starts_for(user_ids) -> dict[int, dict[int, float]]:
    """{user_id: {topic_id: starting knowledge}} for topics still on the evaluation."""
    ids = tuple(sorted({int(u) for u in user_ids}))
    out: dict[int, dict[int, float]] = {}
    if not ids:
        return out
    for r in db.query(_SQL, {"ids": ids}):
        if int(r["items"]) < 1 or int(r["other"]) > 0:
            continue
        out.setdefault(int(r["user_id"]), {})[int(r["topic_id"])] = start_from(float(r["evaluation_score"]), int(r["items"]))
    return out
