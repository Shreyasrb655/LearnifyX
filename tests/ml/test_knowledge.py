"""The knowledge model itself, and the starting levels both services share."""
import json
from pathlib import Path

import pytest

from app.kt import api
from app.kt.events import ANSWER, FEEDBACK, STUDY, Interaction
from app.kt.logit import State, kept, knowledge_at, knowledge_now, step
from app.kt.starts import start_from

CASES = json.loads((Path(__file__).parents[1] / "fixtures/evaluation-starts.json").read_text(encoding="utf8"))["cases"]


@pytest.fixture(scope="module")
def params():
    return api.load_model()["_params"]


def test_starting_levels_are_the_same_as_in_node():
    wrong = [(c, start_from(c["score"], c["items"])) for c in CASES if start_from(c["score"], c["items"]) != c["knowledge"]]
    assert wrong == []
    assert [start_from(s, 2) for s in (0, 50, 100)] == [30, 55, 80] and [start_from(s, 1) for s in (0, 100)] == [35, 70]
    assert all(api._band(c["knowledge"], 1) == c["level"] for c in CASES)


def after(params, outcomes, topic=0, difficulty=1, fast=False):
    st = State.fresh(params)
    for i, c in enumerate(outcomes):
        p = step(st, Interaction(topic, i * 0.001, ANSWER, difficulty, fast, c), params)
        assert 0 < p < 1
    return st


def test_more_right_answers_never_lower_the_estimate(params):
    for topic in range(len(params.mu)):
        for n in range(1, 16):
            k = [knowledge_now(after(params, [1] * r + [0] * (n - r), topic), params, topic) for r in range(n + 1)]
            assert all(0 <= x <= 1 for x in k)
            assert all(b > a for a, b in zip(k, k[1:])), f"topic {topic}, {n} answers: {k}"


def test_a_right_answer_raises_and_a_wrong_one_lowers(params):
    st = after(params, [1, 0, 1])
    before = knowledge_now(st, params, 0)
    up, down = after(params, [1, 0, 1, 1]), after(params, [1, 0, 1, 0])
    assert knowledge_now(up, params, 0) > before > knowledge_now(down, params, 0)


def test_answers_on_one_topic_move_the_others_the_same_way_but_less(params):
    none, good = State.fresh(params), after(params, [1] * 5)
    own = knowledge_now(good, params, 0) - knowledge_now(none, params, 0)
    other = knowledge_now(good, params, 1) - knowledge_now(none, params, 1)
    assert own > other > 0


def test_rapid_guesses_never_count_more(params):
    base = knowledge_now(State.fresh(params), params, 0)
    slow = knowledge_now(after(params, [1]), params, 0) - base
    fast = knowledge_now(after(params, [1], fast=True), params, 0) - base
    assert 0 <= fast <= slow + 1e-12


def test_practice_helps_and_fades_but_ability_stays(params):
    st = State.fresh(params)
    step(st, Interaction(0, 0.0, STUDY), params)
    now, week, year = (knowledge_at(st, params, 0, d) for d in (0.0, 7.0, 365.0))
    fresh = knowledge_now(State.fresh(params), params, 0)
    assert now > week >= year > fresh
    assert kept(params, 0) == 1 and kept(params, 1e6) == pytest.approx(params.retain)
    st = after(params, [1, 1])
    b = knowledge_now(st, params, 0)
    step(st, Interaction(0, 0.01, FEEDBACK), params)
    assert knowledge_now(st, params, 0) > b and st.banked[0] == 0


def test_bands():
    assert [api._band(x, 1) for x in (61.9, 62, 79.9, 80)] == ["weak", "developing", "developing", "strong"]
    assert api._band(99, 0) == "unassessed"


# tidb-audit: allow process-clock-now (only named in the text below)
def test_now_is_on_the_database_clock(monkeypatch):
    """CI on TiDB, 19 Dec: in a UTC process datetime.now() was 5.5 h behind the dates read from the
    database (DB_TIMEZONE +05:30), so recent answers were "in the future" and a new student had no profile."""
    from datetime import datetime, timedelta, timezone

    from app import config
    monkeypatch.setattr(config, "DB_TIMEZONE", "+05:30")
    ist = datetime.now(timezone.utc).replace(tzinfo=None) + timedelta(hours=5, minutes=30)
    assert abs((config.db_now() - ist).total_seconds()) < 5
    monkeypatch.setattr(config, "DB_TIMEZONE", "-04:00")
    assert abs((config.db_now() - (ist - timedelta(hours=9, minutes=30))).total_seconds()) < 5
