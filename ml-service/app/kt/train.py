"""Fit the knowledge-tracing model on the synthetic students and measure next-step prediction.

    python -m app.kt.train            (from ml-service/, with the venv's python)

Evaluation: 5-fold cross-validation split BY STUDENT. Parameters are fitted on 4/5 of the students;
on the held-out students every answer is predicted from that student's earlier interactions only
(the standard KT next-step protocol), then scored with AUC and accuracy (threshold 0.5). The same
folds score the shipped model with forgetting switched off, two BKT baselines and two
non-tracing baselines, so the number has context. The shipped model (logit.py) is then fitted on
all students and written to models/kt_model.json with the metrics.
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
from . import bkt, data, logit
from .events import FAST_SECONDS, Interaction, answers

MODEL_PATH = config.MODEL_DIR / "kt_model.json"
FOLDS = 5
SEED = 7
SHIPPED = "logit"


# ---- variants ----
# Each variant is a list of free-parameter blocks (name, count, start, bounds); fixed values are
# filled in by its build(), which turns the unpacked blocks into the family's Params.

def _logit_blocks(n_topics: int, forgetting: bool, student_ability: bool = True):
    blocks = [("mu", n_topics, 0.0, (-4.0, 4.0)), ("beta_mh", 2, 1.0, (-3.0, 4.0)),
              ("k0", 1, 0.7, (0.01, 3.0)), ("kc", 1, 0.1, (0.0, 3.0))]
    if student_ability:
        blocks += [("ks", 1, 0.3, (0.0, 3.0)), ("kcs", 1, 0.05, (0.0, 3.0))]
    blocks += [("gain", 3, 0.05, (0.0, 1.0)), ("gain_study", 1, 0.3, (0.0, 3.0))]
    if forgetting:
        blocks += [("forget_rate", 1, 0.3, (0.0, 3.0)), ("retain", 1, 0.5, (0.0, 1.0))]
    blocks.append(("fast_weight", 1, 0.5, (0.0, 1.0)))
    return blocks


def _logit_build(v: dict) -> logit.Params:
    return logit.Params(mu=v["mu"], beta=[0.0, *v["beta_mh"]], k0=v["k0"], kc=v["kc"],
                        ks=v.get("ks", 0.0), kcs=v.get("kcs", 0.0), gain=v["gain"],
                        gain_study=v["gain_study"], forget_rate=v.get("forget_rate", 0.0),
                        retain=v.get("retain", 1.0), fast_weight=v["fast_weight"])


def _bkt_blocks(n_topics: int, extended: bool):
    r = 3 if extended else 1
    blocks = [("l0", n_topics, 0.4, (0.01, 0.99)), ("learn", r, 0.1, (0.001, 0.6)),
              ("slip", r, 0.1, (0.01, 0.45)), ("guess", r, 0.2, (0.01, 0.45))]
    if extended:
        blocks += [("learn_study", 1, 0.1, (0.0, 0.8)), ("forget_rate", 1, 0.1, (0.0, 2.0)),
                   ("retain", 1, 0.5, (0.0, 1.0)), ("fast_weight", 1, 0.5, (0.0, 1.0))]
    return blocks


def _bkt_build(v: dict) -> bkt.Params:
    tri = lambda xs: xs * (3 // len(xs))  # noqa: E731  (one shared value -> all difficulties)
    return bkt.Params(l0=v["l0"], learn=tri(v["learn"]), slip=tri(v["slip"]), guess=tri(v["guess"]),
                      learn_study=v.get("learn_study", 0.0), forget_rate=v.get("forget_rate", 0.0),
                      retain=v.get("retain", 1.0), fast_weight=v.get("fast_weight", 1.0))


VARIANTS = {
    # The model the service uses.
    "logit": dict(family=logit, blocks=lambda k: _logit_blocks(k, True), build=_logit_build,
                  label="Logit KT: ability + fading practice boost (shipped)"),
    "logit_no_forgetting": dict(family=logit, blocks=lambda k: _logit_blocks(k, False), build=_logit_build,
                                label="Logit KT without forgetting (ablation)"),
    "logit_per_topic_only": dict(family=logit, blocks=lambda k: _logit_blocks(k, True, False), build=_logit_build,
                                 label="Logit KT without the student-wide ability (previous version)"),
    "bkt_extended": dict(family=bkt, blocks=lambda k: _bkt_blocks(k, True), build=_bkt_build,
                         label="BKT + difficulty, study, forgetting, fast answers"),
    "bkt": dict(family=bkt, blocks=lambda k: _bkt_blocks(k, False), build=_bkt_build,
                label="Classic BKT (per-topic prior, one learn/slip/guess)"),
}
BASELINES = {
    "topic_difficulty_rate": "Training correct rate per topic and difficulty (no tracing)",
    "topic_rate": "Training correct rate per topic (no tracing)",
}
LIST_BLOCKS = {"mu", "l0", "beta_mh", "gain", "learn", "slip", "guess"}


def _vector(blocks):
    x0, bounds = [], []
    for _, count, start, bound in blocks:
        x0 += [start] * count
        bounds += [bound] * count
    return np.array(x0), bounds


def _unpack(free, blocks) -> dict:
    out, i = {}, 0
    for name, count, _, _ in blocks:
        vals = [float(x) for x in free[i:i + count]]
        i += count
        out[name] = vals if name in LIST_BLOCKS else vals[0]
    return out


def fit(sequences: list[list[Interaction]], n_topics: int, variant: str = SHIPPED):
    spec = VARIANTS[variant]
    blocks = spec["blocks"](n_topics)
    x0, bounds = _vector(blocks)
    n = sum(len(answers(s)) for s in sequences)
    nll = spec["family"].neg_log_likelihood

    def objective(x):
        return nll(spec["build"](_unpack(x, blocks)), sequences) / n

    t0 = time.time()
    res = minimize(objective, x0, method="L-BFGS-B", bounds=bounds, options={"maxiter": 300, "eps": 1e-4})
    info = {"nll_per_answer": round(float(res.fun), 5), "iterations": int(res.nit),
            "converged": bool(res.success), "seconds": round(time.time() - t0, 1)}
    return spec["build"](_unpack(res.x, blocks)), info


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
        for x in answers(seq):
            tot[x.topic, x.difficulty] += 1
            hit[x.topic, x.difficulty] += x.correct
    topic_rate = hit.sum(1) / np.maximum(tot.sum(1), 1)
    td_rate = (hit + 1) / (tot + 2)
    by_topic, by_td = [], []
    for seq in test:
        for x in answers(seq):
            by_topic.append(float(topic_rate[x.topic]))
            by_td.append(float(td_rate[x.topic, x.difficulty]))
    return {"topic_rate": by_topic, "topic_difficulty_rate": by_td}


def cross_validate(sequences: dict[int, list[Interaction]], n_topics: int, log=print) -> dict:
    users = sorted(sequences)
    random.Random(SEED).shuffle(users)
    folds = [users[i::FOLDS] for i in range(FOLDS)]
    names = [*VARIANTS, *BASELINES]
    per_fold: dict[str, list[dict]] = {name: [] for name in names}
    pooled: dict[str, tuple[list, list]] = {name: ([], []) for name in names}
    fitted: dict[str, list[dict]] = {name: [] for name in VARIANTS}

    for f, held in enumerate(folds):
        held_set = set(held)
        train = [sequences[u] for u in users if u not in held_set]
        test = [sequences[u] for u in held]
        y = [x.correct for s in test for x in answers(s)]
        preds = {}
        for name, spec in VARIANTS.items():
            params, info = fit(train, n_topics, name)
            fitted[name].append({"forget_rate": round(params.forget_rate, 4), "retain": round(params.retain, 4)})
            preds[name] = [p for s in test for p in spec["family"].run(s, params)]
            log(f"  fold {f + 1}/{FOLDS} {name:20s} fit {info['seconds']:5.1f}s  AUC {score(y, preds[name])['auc']:.4f}")
        preds.update(_baseline_predictions(train, test, n_topics))
        for name, p in preds.items():
            per_fold[name].append(score(y, p))
            pooled[name][0].extend(y)
            pooled[name][1].extend(p)

    summary = {}
    for name in names:
        rows = per_fold[name]
        aucs = [r["auc"] for r in rows]
        accs = [r["accuracy"] for r in rows]
        summary[name] = {
            "label": VARIANTS[name]["label"] if name in VARIANTS else BASELINES[name],
            "auc": round(statistics.mean(aucs), 4), "auc_sd": round(statistics.stdev(aucs), 4),
            "accuracy": round(statistics.mean(accs), 4), "accuracy_sd": round(statistics.stdev(accs), 4),
            "pooled": score(*pooled[name]),
            **({"fold_params": fitted[name]} if name in fitted else {}),
        }
    return summary


def ground_truth_check(params: logit.Params, sequences, topic_ids) -> dict | None:
    """Spearman correlation between the model's end-of-timeline knowledge and the simulator's latent
    per-topic ability (sim_labels), over every (student, answered topic) pair."""
    from scipy.stats import spearmanr

    from .. import db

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
        st = logit.State.fresh(params)
        for x in seq:
            logit.step(st, x, params)
        end = seq[-1].t
        for k, tid in enumerate(topic_ids):
            if st.seen[k] and str(tid) in lat["topic_ability"]:
                est.append(logit.knowledge_at(st, params, k, end))
                truth.append(lat["topic_ability"][str(tid)] + trend)
    if len(est) < 10:
        return None
    return {"spearman_vs_latent_ability": round(float(spearmanr(est, truth).statistic), 4), "pairs": len(est)}


def simulator_forget_rate() -> dict | None:
    """The forget rates the simulator actually used (sim_labels.latent), to compare with the fit."""
    from .. import db

    try:
        rates = [json.loads(r["latent"]).get("forget_rate") for r in db.query("SELECT latent FROM sim_labels")]
    except Exception:
        return None
    rates = [r for r in rates if r is not None]
    if not rates:
        return None
    return {"mean": round(statistics.mean(rates), 4), "min": round(min(rates), 4), "max": round(max(rates), 4)}


def train(log=print) -> dict:
    t0 = time.time()
    sequences, topic_ids = data.load_training()
    n_answers = sum(len(answers(s)) for s in sequences.values())
    n_fast = sum(x.fast for s in sequences.values() for x in answers(s))
    n_events = sum(len(s) for s in sequences.values())
    log(f"Training on {len(sequences)} synthetic students, {n_answers} answers, "
        f"{n_events - n_answers} study/feedback events, {len(topic_ids)} topics")

    cv = cross_validate(sequences, len(topic_ids), log=log)
    params, info = fit(list(sequences.values()), len(topic_ids), SHIPPED)
    log(f"Final fit on all students: {info}")
    half_life = params.half_life_days()

    model = {
        "model": "Logit knowledge tracing: student-wide + per-topic ability + fading practice boost - question difficulty "
                 "(LPKT-style learning gain and forgetting), custom implementation",
        "family": SHIPPED,
        "trained_at": datetime.now(timezone.utc).isoformat(timespec="seconds"),
        "training_seconds": round(time.time() - t0, 1),
        "topic_ids": topic_ids,
        "params": params.to_dict(topic_ids),
        "forget_half_life_days": round(half_life, 2) if half_life else None,
        "fit": info,
        "data": {"students": len(sequences), "answers": n_answers, "topics": len(topic_ids),
                 "fast_answers": n_fast, "fast_seconds": FAST_SECONDS,
                 "source": "synthetic students (users.is_synthetic = 1)"},
        "evaluation": {
            "protocol": f"{FOLDS}-fold cross-validation split by student; each held-out answer predicted "
                        "from that student's earlier answers, study sessions and feedback only; "
                        "accuracy at threshold 0.5",
            "metrics": {k: v for k, v in cv[SHIPPED].items() if k != "fold_params"},
            "variants": cv,
            "ground_truth": ground_truth_check(params, sequences, topic_ids),
            "simulator_forget_rate": simulator_forget_rate(),
        },
    }
    config.MODEL_DIR.mkdir(parents=True, exist_ok=True)
    MODEL_PATH.write_text(json.dumps(model, indent=2))
    log(f"Saved {MODEL_PATH} in {model['training_seconds']}s")
    return model


if __name__ == "__main__":
    m = train()
    ev = m["evaluation"]
    print("\nHeld-out next-step prediction (mean +/- sd over folds):")
    for name, s in ev["variants"].items():
        print(f"  {name:22s} AUC {s['auc']:.4f} +/- {s['auc_sd']:.4f}   accuracy {s['accuracy']:.4f} +/- {s['accuracy_sd']:.4f}")
    print("Params:", json.dumps(m["params"], indent=1))
    print("Forget half-life (days):", m["forget_half_life_days"])
    print("Ground truth:", ev["ground_truth"], " simulator forget rate:", ev["simulator_forget_rate"])
