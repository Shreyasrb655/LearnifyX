"""Fit the knowledge-tracing model on the synthetic students and measure next-step prediction.

    python -m app.kt.train            (from ml-service/, with the venv's python)

Evaluation: 5-fold cross-validation split BY STUDENT. Parameters are fitted on 4/5 of the students;
on the held-out students every answer is predicted from that student's earlier answers only (the
standard KT next-step protocol), then scored with AUC and accuracy (threshold 0.5). The same folds
score simpler variants and baselines, so the number has context. The final model is then fitted
on all students and written to models/kt_model.json with the metrics.
"""
from __future__ import annotations

import json
import random
import statistics
import time
from datetime import datetime, timezone

import numpy as np
from scipy.optimize import minimize
from sklearn.metrics import accuracy_score, roc_auc_score

from .. import config
from . import data
from .model import Interaction, Params, neg_log_likelihood, run

MODEL_PATH = config.MODEL_DIR / "kt_model.json"
FOLDS = 5
SEED = 7


# ---- variants: which parameters are free; the rest are tied or fixed ----

VARIANTS = {
    # Classic 4-parameter BKT per topic prior: one learn/slip/guess, no forgetting, every answer counts fully.
    "bkt": dict(per_difficulty=False, forgetting=False, fast_weighting=False),
    "bkt+forgetting": dict(per_difficulty=False, forgetting=True, fast_weighting=False),
    "bkt+difficulty": dict(per_difficulty=True, forgetting=False, fast_weighting=False),
    # The model we ship.
    "full": dict(per_difficulty=True, forgetting=True, fast_weighting=True),
}


def _expand(free: np.ndarray, n_topics: int, v: dict) -> Params:
    """Free vector -> Params under variant `v`."""
    i = n_topics
    l0 = list(free[:i])
    if v["per_difficulty"]:
        learn, slip, guess = list(free[i:i + 3]), list(free[i + 3:i + 6]), list(free[i + 6:i + 9])
        i += 9
    else:
        learn, slip, guess = [free[i]] * 3, [free[i + 1]] * 3, [free[i + 2]] * 3
        i += 3
    forget = free[i] if v["forgetting"] else 0.0
    i += v["forgetting"]
    fast_w = free[i] if v["fast_weighting"] else 1.0
    return Params(l0=l0, learn=list(learn), slip=list(slip), guess=list(guess),
                  forget_rate=float(forget), fast_weight=float(fast_w))


def _start_and_bounds(n_topics: int, v: dict):
    b = Params.bounds(n_topics)
    x0 = [0.4] * n_topics
    bounds = b[:n_topics]
    reps = 3 if v["per_difficulty"] else 1
    # learn, slip, guess: the same order _expand reads them in
    for start, bound in ((0.1, b[n_topics]), (0.1, b[n_topics + 3]), (0.2, b[n_topics + 6])):
        x0 += [start] * reps
        bounds += [bound] * reps
    if v["forgetting"]:
        x0.append(0.05)
        bounds.append(b[-2])
    if v["fast_weighting"]:
        x0.append(0.5)
        bounds.append(b[-1])
    return np.array(x0), bounds


def fit(sequences: list[list[Interaction]], n_topics: int, variant: str = "full") -> tuple[Params, dict]:
    v = VARIANTS[variant]
    x0, bounds = _start_and_bounds(n_topics, v)
    n = sum(len(s) for s in sequences)

    def objective(x):
        return neg_log_likelihood(_expand(x, n_topics, v), sequences) / n

    t0 = time.time()
    res = minimize(objective, x0, method="L-BFGS-B", bounds=bounds,
                   options={"maxiter": 200, "eps": 1e-4})
    info = {"nll_per_answer": round(float(res.fun), 5), "iterations": int(res.nit),
            "converged": bool(res.success), "seconds": round(time.time() - t0, 1)}
    return _expand(res.x, n_topics, v), info


def score(y: list[int], p: list[float]) -> dict:
    return {
        "auc": round(float(roc_auc_score(y, p)), 4),
        "accuracy": round(float(accuracy_score(y, [int(q >= 0.5) for q in p])), 4),
        "n": len(y),
    }


def _baseline_predictions(train, test, n_topics):
    """Per-topic and per-(topic, difficulty) correct rates from the training students."""
    tot = np.zeros((n_topics, 3))
    hit = np.zeros((n_topics, 3))
    for seq in train:
        for x in seq:
            tot[x.topic, x.difficulty] += 1
            hit[x.topic, x.difficulty] += x.correct
    topic_rate = hit.sum(1) / np.maximum(tot.sum(1), 1)
    td_rate = (hit + 1) / (tot + 2)
    by_topic, by_td = [], []
    for seq in test:
        for x in seq:
            by_topic.append(float(topic_rate[x.topic]))
            by_td.append(float(td_rate[x.topic, x.difficulty]))
    return by_topic, by_td


def cross_validate(sequences: dict[int, list[Interaction]], n_topics: int, log=print) -> dict:
    users = sorted(sequences)
    random.Random(SEED).shuffle(users)
    folds = [users[i::FOLDS] for i in range(FOLDS)]
    per_fold: dict[str, list[dict]] = {name: [] for name in [*VARIANTS, "topic_rate", "topic_difficulty_rate"]}
    pooled: dict[str, tuple[list, list]] = {name: ([], []) for name in per_fold}

    for f, held in enumerate(folds):
        held_set = set(held)
        train = [sequences[u] for u in users if u not in held_set]
        test = [sequences[u] for u in held]
        y = [x.correct for s in test for x in s]
        preds = {}
        for name in VARIANTS:
            params, info = fit(train, n_topics, name)
            preds[name] = [p for s in test for p in run(s, params)]
            log(f"  fold {f + 1}/{FOLDS} {name:16s} fit {info['seconds']:5.1f}s  "
                f"AUC {score(y, preds[name])['auc']:.4f}")
        preds["topic_rate"], preds["topic_difficulty_rate"] = _baseline_predictions(train, test, n_topics)
        for name, p in preds.items():
            per_fold[name].append(score(y, p))
            pooled[name][0].extend(y)
            pooled[name][1].extend(p)

    summary = {}
    for name, rows in per_fold.items():
        aucs = [r["auc"] for r in rows]
        accs = [r["accuracy"] for r in rows]
        summary[name] = {
            "auc": round(statistics.mean(aucs), 4), "auc_sd": round(statistics.stdev(aucs), 4),
            "accuracy": round(statistics.mean(accs), 4), "accuracy_sd": round(statistics.stdev(accs), 4),
            "pooled": score(*pooled[name]),
        }
    return summary


def ground_truth_check(params: Params, sequences, topic_ids) -> dict | None:
    """Spearman correlation between the model's end-of-timeline P(knows) and the simulator's latent
    per-topic ability (sim_labels), over every (student, practised topic) pair."""
    from scipy.stats import spearmanr

    from .. import db
    from .model import State, at_time, step

    try:
        rows = db.query("SELECT user_id, latent, ability_trend FROM sim_labels")
    except Exception:
        return None
    latent = {int(r["user_id"]): (json.loads(r["latent"]), float(r["ability_trend"])) for r in rows}
    est, truth = [], []
    for u, seq in sequences.items():
        if u not in latent or not seq:
            continue
        lat, trend = latent[u]
        st = State.fresh(params)
        for x in seq:
            step(st, x, params)
        end = seq[-1].t
        for k, tid in enumerate(topic_ids):
            if st.seen[k] and str(tid) in lat["topic_ability"]:
                est.append(at_time(st, params, k, end))
                truth.append(lat["topic_ability"][str(tid)] + trend)
    if len(est) < 10:
        return None
    rho = spearmanr(est, truth).statistic
    return {"spearman_vs_latent_ability": round(float(rho), 4), "pairs": len(est)}


def train(log=print) -> dict:
    t0 = time.time()
    sequences, topic_ids = data.load_training()
    n_answers = sum(len(s) for s in sequences.values())
    n_fast = sum(x.fast for s in sequences.values() for x in s)
    log(f"Training on {len(sequences)} synthetic students, {n_answers} answers, {len(topic_ids)} topics")

    cv = cross_validate(sequences, len(topic_ids), log=log)
    params, info = fit(list(sequences.values()), len(topic_ids), "full")
    log(f"Final fit on all students: {info}")
    truth = ground_truth_check(params, sequences, topic_ids)

    model = {
        "model": "BKT + forgetting + difficulty + time-on-task (LPKT-style), custom implementation",
        "trained_at": datetime.now(timezone.utc).isoformat(timespec="seconds"),
        "training_seconds": round(time.time() - t0, 1),
        "topic_ids": topic_ids,
        "params": params.to_dict(topic_ids),
        "fit": info,
        "data": {"students": len(sequences), "answers": n_answers, "topics": len(topic_ids),
                 "fast_answers": n_fast, "fast_seconds": 12, "source": "synthetic students (users.is_synthetic = 1)"},
        "evaluation": {
            "protocol": f"{FOLDS}-fold cross-validation split by student; each held-out answer predicted "
                        "from that student's earlier answers only; accuracy at threshold 0.5",
            "metrics": cv["full"],
            "variants": cv,
            "ground_truth": truth,
        },
    }
    config.MODEL_DIR.mkdir(parents=True, exist_ok=True)
    MODEL_PATH.write_text(json.dumps(model, indent=2))
    log(f"Saved {MODEL_PATH} in {model['training_seconds']}s")
    return model


if __name__ == "__main__":
    m = train()
    ev = m["evaluation"]
    print("\nHeld-out next-step prediction (mean over folds):")
    for name, s in ev["variants"].items():
        print(f"  {name:22s} AUC {s['auc']:.4f} ± {s['auc_sd']:.4f}   accuracy {s['accuracy']:.4f} ± {s['accuracy_sd']:.4f}")
    print("Params:", json.dumps(m["params"], indent=1))
    print("Ground truth:", ev["ground_truth"])
