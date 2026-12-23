"""Every ML endpoint: answers, shapes, determinism, an empty database, no database, the shared secret."""
import math
import os

import pytest

from app import config, db
from app.atrisk import api as atrisk_api
from app.kt import api as kt_api
from app.kt.api import _band

LEVELS = {"weak", "developing", "strong", "unassessed"}


def get(client, path, status=200):
    r = client.get(path)
    assert r.status_code == status, f"{path}: {r.status_code} {r.text[:300]}"
    return r.json()


def strip_time(x):
    """Without the fields that hold the current time or change with it."""
    if isinstance(x, dict):
        return {k: strip_time(v) for k, v in x.items() if k not in ("as_of", "uptime_s", "days_since_practice", "knowledge", "forgotten", "times", "level", "overall")}
    return [strip_time(v) for v in x] if isinstance(x, list) else x


def test_health(client, sim):
    live = get(client, "/health/live")
    assert live["status"] == "ok" and live["commit"] == os.environ["RENDER_GIT_COMMIT"]
    h = get(client, "/health")
    assert h["status"] == "ok" and h["database"]["ok"] and h["database"]["synthetic_students"] == len(sim)


def test_kt_state(client, sim):
    for uid in sim[:6]:
        s = get(client, f"/kt/student/{uid}/state")
        assert s["student"]["id"] == uid and s["bands"] == {"weak_below": 62, "strong_from": 80}
        assert len(s["topics"]) == 11 and sum(s["summary"].values()) == 11
        for t in s["topics"]:
            assert 0 <= t["knowledge"] <= 100 and t["level"] in LEVELS
            assert (t["answers"] == 0) == (t["level"] == "unassessed")
            assert t["correct_rate"] is None or 0 <= t["correct_rate"] <= 1
            if t["level"] != "unassessed":
                assert t["level"] == ("strong" if t["knowledge"] >= 80 else "developing" if t["knowledge"] >= 62 else "weak")
        assessed = [t["knowledge"] for t in s["topics"] if t["level"] != "unassessed"]
        assert s["overall"]["knowledge"] == pytest.approx(sum(assessed) / len(assessed), abs=0.06)
        assert assessed == sorted(assessed), "weakest first"
        assert [t["topic_id"] for t in s["to_strengthen"]] == [t["topic_id"] for t in s["topics"] if t["level"] == "weak"]


def test_strong_students_score_higher(client, sim):
    k = [get(client, f"/kt/student/{u}/state")["overall"]["level"] for u in sim]
    strong, weak = k[0::2], k[1::2]
    assert sum(strong) / len(strong) > sum(weak) / len(weak) + 10


def test_kt_trajectory(client, sim):
    t = get(client, f"/kt/student/{sim[0]}/trajectory?days=10&points_per_day=2")
    assert len(t["times"]) <= 21 and t["times"] == sorted(t["times"])
    assert len(t["overall"]) == len(t["times"])
    for topic in t["topics"]:
        assert len(topic["values"]) == len(t["times"])
        assert all(v is None or 0 <= v <= 100 for v in topic["values"])
    for q in ("days=0&points_per_day=0", "days=-5&points_per_day=-1", "days=99999&points_per_day=999"):
        get(client, f"/kt/student/{sim[0]}/trajectory?{q}")
    get(client, f"/kt/student/{sim[0]}/trajectory?days=abc", 422)


def test_kt_cohort_agrees_with_each_student(client, sim):
    c = get(client, "/kt/cohort")
    rows = {r["id"]: r for r in c["students"]}
    assert set(sim) <= set(rows)
    for uid in sim[:5]:
        one = get(client, f"/kt/student/{uid}/state")
        assert rows[uid]["summary"] == one["summary"] and rows[uid]["answers"] == one["answers"]
        assert rows[uid]["overall"]["knowledge"] == pytest.approx(one["overall"]["knowledge"], abs=0.11)
    for t in c["topics"]:
        assert t["weak"] + t["developing"] + t["strong"] == t["assessed"]
    assert all(not r["is_synthetic"] for r in get(client, "/kt/cohort?include_synthetic=false")["students"])


@pytest.mark.parametrize("low, high, number, level", [(58.9, 59.0, 58, "weak"), (61.9, 62.0, 61, "weak"), (79.9, 80.0, 79, "developing")])
def test_overall_and_topic_averages_are_not_rounded_up(client, sim, monkeypatch, low, high, number, level):
    """58.95 went out as 59.0 and 61.95 as 62.0 (Developing); the page rounds down, so both read 1 too high."""
    topics = [t["topic_id"] for t in get(client, f"/kt/student/{sim[0]}/state")["topics"]]
    everyone = [s["id"] for s in get(client, "/kt/cohort")["students"]]
    # every topic at `high` but one at `low`: just under `high`, for the student and for the class on that topic
    monkeypatch.setattr(kt_api, "starts_for", lambda ids: {u: {t: low if (u == sim[0]) and t == topics[0] else high for t in topics} for u in everyone})
    c = get(client, "/kt/cohort")
    for overall in (get(client, f"/kt/student/{sim[0]}/state")["overall"], next(s for s in c["students"] if s["id"] == sim[0])["overall"]):
        assert overall["knowledge"] == round((low + high * (len(topics) - 1)) / len(topics), 4)
        assert math.floor(overall["knowledge"]) == number and _band(overall["knowledge"], 1) == level
    topic = next(t for t in c["topics"] if t["topic_id"] == topics[0])
    assert topic["mean_knowledge"] == round((low + high * (topic["assessed"] - 1)) / topic["assessed"], 4) < high


def test_metrics(client):
    assert 0.5 < get(client, "/kt/metrics")["evaluation"]["metrics"]["auc"] < 1
    assert get(client, "/atrisk/metrics")["bands"]["high_from"] == 0.75
    assert get(client, "/reco/metrics")["results"]["knn_adaptive"]


def test_atrisk(client, sim):
    c = get(client, "/atrisk/cohort")
    p = [s["probability"] for s in c["students"]]
    assert all(0 <= x <= 1 for x in p) and p == sorted(p, reverse=True)
    assert c["summary"]["at_risk"] == sum(s["at_risk"] for s in c["students"])
    for s in c["students"]:
        assert s["level"] == ("high" if s["probability"] >= 0.75 else "elevated" if s["at_risk"] else "low")
        assert s["at_risk"] == (s["probability"] >= c["model"]["threshold"])
        assert (s["label"] is None) == (not s["is_synthetic"])
    row = {s["id"]: s for s in c["students"]}[sim[1]]
    one = get(client, f"/atrisk/student/{sim[1]}")
    assert one["probability"] == pytest.approx(row["probability"], abs=0.02)
    assert [f["feature"] for f in one["factors"]] and len(one["factors"]) == len(c["model"]["features"])
    assert all(not s["is_synthetic"] for s in get(client, "/atrisk/cohort?include_synthetic=false")["students"])


def test_reco(client, sim):
    for uid in sim[:8]:
        r = get(client, f"/reco/student/{uid}?limit=4")
        assert r["status"] == "ok" and len(r["recommendations"]) == min(4, r["profile"]["candidates"])
        recs = r["recommendations"]
        assert [x["rank"] for x in recs] == list(range(1, len(recs) + 1))
        assert len({x["topic_id"] for x in recs}) == len(recs)
        assert all(x["level"] != "strong" and x["reason"] for x in recs), "a strong topic is recommended"
        assert uid not in r["neighbours"]["ids"], "a student is their own neighbour"
        assert len(set(r["neighbours"]["ids"])) == len(r["neighbours"]["ids"])
    assert len(get(client, f"/reco/student/{sim[0]}?limit=0")["recommendations"]) == 1
    assert len(get(client, f"/reco/student/{sim[0]}?limit=500")["recommendations"]) <= 11


def test_same_question_same_answer(client, sim):
    for path in (f"/reco/student/{sim[2]}", f"/atrisk/student/{sim[2]}", f"/kt/student/{sim[2]}/state", "/kt/cohort"):
        assert strip_time(get(client, path)) == strip_time(get(client, path)), path


def test_unknown_students_and_teachers(client):
    teacher = db.query("SELECT id FROM users WHERE role = 'ADMIN' LIMIT 1")
    for p in ("/kt/student/{}/state", "/kt/student/{}/trajectory", "/reco/student/{}", "/atrisk/student/{}"):
        get(client, p.format(999999999), 404)
        get(client, p.format("abc"), 422)
        if teacher:
            assert client.get(p.format(teacher[0]["id"])).status_code in (400, 404)


def test_training_is_one_at_a_time(client, monkeypatch):
    monkeypatch.setattr(atrisk_api, "_run_training", lambda: None)  # the real one takes ten minutes
    atrisk_api._job.update(state="idle")
    assert get(client, "/atrisk/train")["state"] == "idle"
    assert client.post("/atrisk/train").status_code == 202
    assert client.post("/atrisk/train").status_code == 409
    atrisk_api._job.update(state="idle")
    monkeypatch.setattr(config, "PRODUCTION", True)
    assert client.post("/atrisk/train").status_code == 403, "the hosted service must not train"
    assert get(client, "/health")["database"] == {"ok": True}, "the public health page tells student counts"


def test_shared_secret(client, monkeypatch, sim):
    monkeypatch.setattr(config, "ML_SERVICE_TOKEN", "s" * 40)
    get(client, "/health"), get(client, "/health/live")
    get(client, "/kt/cohort", 403)
    assert client.get("/kt/cohort", headers={"X-Internal-Token": "wrong"}).status_code == 403
    assert client.get(f"/kt/student/{sim[0]}/state", headers={"X-Internal-Token": "s" * 40}).status_code == 200


def test_empty_database(client, empty_db):
    assert get(client, "/health")["database"]["students"] == 0
    c = get(client, "/kt/cohort")
    assert c["students"] == [] and c["topics"] == []
    r = get(client, "/atrisk/cohort")
    assert r["students"] == [] and r["summary"]["at_risk"] == 0
    for p in ("/kt/student/1/state", "/reco/student/1", "/atrisk/student/1"):
        get(client, p, 404)


def test_first_student_of_an_empty_site(client, empty_db):
    """One student, no answers, nobody to compare with."""
    with db.connect() as conn, conn.cursor() as cur:
        cur.execute("INSERT INTO users (id, name, first_name, last_name, email, password_hash, role, branch, semester) VALUES (1, 'A B', 'A', 'B', 'a@test.local', 'x', 'STUDENT', 'ISE', 4)")
    s = get(client, "/kt/student/1/state")
    assert s["topics"] == [] and s["overall"]["knowledge"] is None
    get(client, "/kt/student/1/trajectory")
    assert get(client, "/reco/student/1")["status"] == "no_profile"
    assert 0 <= get(client, "/atrisk/student/1")["probability"] <= 1
    assert len(get(client, "/kt/cohort")["students"]) == 1


def test_database_down(client, monkeypatch):
    monkeypatch.setattr(config, "DB_PORT", 1)
    h = get(client, "/health")
    assert h["status"] == "degraded" and config.DB_HOST not in str(h)
    assert get(client, "/health/live")["status"] == "ok"
    r = client.get("/kt/cohort")
    assert r.status_code == 500 and "pymysql" not in r.text
