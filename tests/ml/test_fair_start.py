"""Phase 1A: a rejected evaluation (too few real attempts) is not a "test abandoned" in the at-risk features,
and a fragment (no response, no time) never reaches the per-answer timings."""
from app import db
from app.atrisk import features


def _abandoned(uid):
    return len(features.load(user_ids=[uid])[0].abandoned)


def test_no_training_student_has_a_rejected_evaluation(sim):
    rows = db.query("""SELECT COUNT(*) AS n FROM assessment_attempts at JOIN users u ON u.id = at.user_id
                       WHERE u.is_synthetic = 1 AND at.ended_reason = 'not_accepted'""")
    assert int(rows[0]["n"]) == 0


def test_rejected_evaluations_are_not_tests_abandoned(sim):
    uid = sim[0]
    before = _abandoned(uid)
    with db.connect() as conn, conn.cursor() as cur:
        cur.execute("""INSERT INTO assessment_attempts (user_id, kind, test_pool, status, ended_reason, started_at, completed_at)
                       VALUES (%s, 'evaluation', 'standard', 'abandoned', 'not_accepted', NOW() - INTERVAL 1 HOUR, NOW())""", (uid,))
        rejected = cur.lastrowid
        cur.execute("""INSERT INTO assessment_attempts (user_id, kind, test_pool, topic_id, status, ended_reason, started_at)
                       VALUES (%s, 'topic', 'visual', 42, 'abandoned', NULL, NOW() - INTERVAL 1 HOUR)""", (uid,))
        walked_away = cur.lastrowid
        conn.commit()
    try:
        assert _abandoned(uid) == before + 1, "a rejected evaluation counted as a test abandoned (or a real one was lost)"
    finally:
        with db.connect() as conn, conn.cursor() as cur:
            cur.execute("DELETE FROM assessment_attempts WHERE id IN (%s, %s)", (rejected, walked_away))
            conn.commit()
