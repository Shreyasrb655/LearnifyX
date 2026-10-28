"""Validation suite for the knowledge-tracing model. Writes eval/REPORT.md, eval/results.json and eval/figures/.

    cd ml-service
    .venv\\Scripts\\python eval\\run_eval.py            (full run, ~10 min: cross-validated fits)
    .venv\\Scripts\\python eval\\run_eval.py --cached   (re-analyse the cached out-of-fold predictions)

Needs matplotlib (eval/requirements-eval.txt). Reads the synthetic students and sim_labels from the
shared DB; writes nothing to the DB.
"""
from __future__ import annotations

import json
import math
import pickle
import random
import statistics
import sys
import time
from collections import defaultdict
from pathlib import Path

import numpy as np

EVAL_DIR = Path(__file__).resolve().parent
sys.path.insert(0, str(EVAL_DIR.parent))

from app import db  # noqa: E402
from app.kt import data, logit, train  # noqa: E402
from app.kt.events import ANSWER, DIFFICULTIES, STUDY, answers  # noqa: E402

FIG = EVAL_DIR / "figures"
CACHE = EVAL_DIR / "cache" / "oof.pkl"
MEDIUM = DIFFICULTIES.index("medium")
WEAK_BELOW, STRONG_FROM = 0.50, 0.80  # the app's mastery bands (on 0-1), used for the TRUE bands
SHIPPED_WEAK_BELOW = 62  # the KT dashboard's tuned weak cut-off (app/kt/api.py), for chart shading
# The simulator's own difficulty scale (seed_simulated_students.mjs), for the true P(correct on a medium question).
SIM_MEDIUM = 0.2
SIM_TOPIC_DIFFICULTY = {"BEGINNER": -0.3, "INTERMEDIATE": 0.0, "ADVANCED": 0.4}
SITTING_GAP_DAYS = 0.25  # an answer this long after the topic's last interaction starts a new sitting
VARIANTS = ["logit", "logit_no_forgetting", "logit_per_topic_only", "bkt_extended", "bkt"]


def sigmoid(z):
    return 1 / (1 + math.exp(-z))


def logit_of(p):
    p = min(max(p, 1e-6), 1 - 1e-6)
    return math.log(p / (1 - p))


# ---------------------------------------------------------------- data

def load():
    sequences, topic_ids = data.load_training()
    labels = {int(r["user_id"]): r for r in db.query(
        "SELECT user_id, archetype, engagement, ability_trend, latent FROM sim_labels")}
    for r in labels.values():
        r["latent"] = json.loads(r["latent"])
        r["engagement"] = float(r["engagement"])
        r["ability_trend"] = float(r["ability_trend"])
    tdiff = {int(r["id"]): r["difficulty"] for r in db.query("SELECT id, difficulty FROM topics")}
    return sequences, topic_ids, labels, tdiff


def folds_of(users):
    users = sorted(users)
    random.Random(train.SEED).shuffle(users)
    return [users[i::train.FOLDS] for i in range(train.FOLDS)]


def answer_meta(seq):
    """Per answer: index among the student's answers, gap since the topic's previous interaction,
    the kind of that interaction, and whether the answer opens a new sitting."""
    out, last_t, last_kind, n = [], {}, {}, 0
    for x in seq:
        if x.kind == ANSWER:
            gap = x.t - last_t[x.topic] if x.topic in last_t else None
            out.append({"idx": n, "topic": x.topic, "difficulty": x.difficulty, "fast": x.fast, "y": x.correct,
                        "gap": gap, "after": last_kind.get(x.topic),
                        "new_sitting": gap is None or gap > SITTING_GAP_DAYS})
            n += 1
        last_t[x.topic] = x.t
        last_kind[x.topic] = x.kind
    return out


def final_state(seq, params):
    st = logit.State.fresh(params)
    for x in seq:
        logit.step(st, x, params)
    return st


def cross_validated(sequences, n_topics, log=print):
    """Out-of-fold predictions for every variant, plus each fold's fitted params."""
    users = sorted(sequences)
    rows, fold_params, fold_scores = [], [], defaultdict(list)
    for f, held in enumerate(folds_of(users)):
        held_set = set(held)
        tr = [sequences[u] for u in users if u not in held_set]
        params = {}
        for v in VARIANTS:
            t0 = time.time()
            params[v], info = train.fit(tr, n_topics, v)
            log(f"  fold {f + 1}/{train.FOLDS} {v:20s} {time.time() - t0:5.1f}s nll {info['nll_per_answer']}")
        base = train._baseline_predictions(tr, [sequences[u] for u in held], n_topics)
        b_i = 0
        for u in held:
            seq = sequences[u]
            preds = {v: train.VARIANTS[v]["family"].run(seq, params[v]) for v in VARIANTS}
            for i, m in enumerate(answer_meta(seq)):
                rows.append({**m, "user": u, "fold": f, **{v: preds[v][i] for v in VARIANTS},
                             **{b: base[b][b_i + i] for b in base}})
            b_i += len(answers(seq))
        fold_params.append(params)
    return rows, fold_params


# ---------------------------------------------------------------- metrics

def auc_acc(y, p):
    from sklearn.metrics import accuracy_score, roc_auc_score
    if len(set(y)) < 2:
        return None, None
    return float(roc_auc_score(y, p)), float(accuracy_score(y, [int(q >= 0.5) for q in p]))


def calibration(y, p, bins=10):
    y, p = np.asarray(y, float), np.asarray(p, float)
    edges = np.linspace(0, 1, bins + 1)
    idx = np.clip(np.digitize(p, edges) - 1, 0, bins - 1)
    curve, ece = [], 0.0
    for b in range(bins):
        m = idx == b
        if m.sum() == 0:
            continue
        conf, acc = p[m].mean(), y[m].mean()
        curve.append({"bin": f"{edges[b]:.1f}-{edges[b + 1]:.1f}", "n": int(m.sum()),
                      "mean_pred": round(float(conf), 4), "observed": round(float(acc), 4)})
        ece += m.sum() / len(y) * abs(conf - acc)
    brier = float(np.mean((p - y) ** 2))
    ll = float(-np.mean(y * np.log(np.clip(p, 1e-9, 1)) + (1 - y) * np.log(np.clip(1 - p, 1e-9, 1))))
    return {"brier": round(brier, 4), "ece": round(float(ece), 4), "log_loss": round(ll, 4), "curve": curve}


def cross_fitted_calibrators(rows, key="logit"):
    """Platt and isotonic calibration, each fold's calibrator fitted on the OTHER folds' out-of-fold
    predictions (so the before/after comparison is still held out)."""
    from sklearn.isotonic import IsotonicRegression
    from sklearn.linear_model import LogisticRegression
    platt, iso = [None] * len(rows), [None] * len(rows)
    for f in range(train.FOLDS):
        tr = [r for r in rows if r["fold"] != f]
        te_i = [i for i, r in enumerate(rows) if r["fold"] == f]
        X = np.array([[logit_of(r[key])] for r in tr])
        y = np.array([r["y"] for r in tr])
        lr = LogisticRegression(C=1e6).fit(X, y)
        ir = IsotonicRegression(out_of_bounds="clip", y_min=1e-4, y_max=1 - 1e-4).fit([r[key] for r in tr], y)
        Xte = np.array([[logit_of(rows[i][key])] for i in te_i])
        for i, a, b in zip(te_i, lr.predict_proba(Xte)[:, 1], ir.predict([rows[i][key] for i in te_i])):
            platt[i], iso[i] = float(a), float(b)
    lr_all = LogisticRegression(C=1e6).fit(np.array([[logit_of(r[key])] for r in rows]), [r["y"] for r in rows])
    return platt, iso, {"a": float(lr_all.coef_[0][0]), "b": float(lr_all.intercept_[0])}


def kappa_confusion(true_bands, est_bands):
    from sklearn.metrics import cohen_kappa_score, confusion_matrix
    order = ["weak", "developing", "strong"]
    cm = confusion_matrix(true_bands, est_bands, labels=order)
    return {"labels": order, "matrix": cm.tolist(),
            "accuracy": round(float(np.trace(cm) / cm.sum()), 4),
            "kappa": round(float(cohen_kappa_score(true_bands, est_bands, labels=order)), 4),
            "kappa_weighted": round(float(cohen_kappa_score(true_bands, est_bands, labels=order, weights="linear")), 4)}


def band(p):
    return "strong" if p >= STRONG_FROM else "developing" if p >= WEAK_BELOW else "weak"


def engagement_band(e):
    return "low (<0.35)" if e < 0.35 else "high (>=0.65)" if e >= 0.65 else "mid"


def corr(a, b):
    from scipy.stats import pearsonr, spearmanr
    if len(a) < 3:
        return None, None
    return round(float(spearmanr(a, b).statistic), 4), round(float(pearsonr(a, b).statistic), 4)


# ---------------------------------------------------------------- checks

def recovery_pairs(sequences, fold_params, topic_ids, labels, tdiff):
    """Per (held-out student, answered topic): the model's end-of-timeline knowledge (out-of-fold params)
    and the simulator's true lasting ability on that topic at the end of the timeline."""
    pairs = []
    for f, held in enumerate(folds_of(sequences)):
        params = fold_params[f]["logit"]
        for u in held:
            if u not in labels:
                continue
            seq, lab = sequences[u], labels[u]
            st = final_state(seq, params)
            end = seq[-1].t
            for k, tid in enumerate(topic_ids):
                if not st.seen[k]:
                    continue
                true_logit = lab["latent"]["topic_ability"][str(tid)] + lab["ability_trend"]
                true_p = sigmoid(true_logit - SIM_MEDIUM - SIM_TOPIC_DIFFICULTY[tdiff[tid]])
                est = logit.knowledge_at(st, params, k, end)
                lasting = logit.sigmoid(params.mu[k] + st.ability + st.theta[k] - params.beta[MEDIUM])
                pairs.append({"user": u, "topic": tid, "fold": f, "archetype": lab["archetype"],
                              "engagement": engagement_band(lab["engagement"]), "answers": st.seen[k],
                              "true_logit": true_logit, "true_p": true_p, "est": est, "lasting": lasting})
    return pairs


def weak_detection(pairs, cutoff_grid=None):
    """How well "knowledge < cutoff" finds the topics that are truly weak (true P(correct on a
    medium question) < 0.5), and the cutoff that does it best, tuned on held-out data: each fold's
    cutoff is chosen on the other folds' pairs (max F1 for "weak") and scored on its own."""
    grid = cutoff_grid or [round(0.40 + 0.01 * i, 2) for i in range(36)]

    def prf(ps, c):
        tp = sum(p["est"] < c and p["true_p"] < WEAK_BELOW for p in ps)
        fp = sum(p["est"] < c and p["true_p"] >= WEAK_BELOW for p in ps)
        fn = sum(p["est"] >= c and p["true_p"] < WEAK_BELOW for p in ps)
        prec = tp / (tp + fp) if tp + fp else 0.0
        rec = tp / (tp + fn) if tp + fn else 0.0
        f1 = 2 * prec * rec / (prec + rec) if prec + rec else 0.0
        return {"precision": round(prec, 4), "recall": round(rec, 4), "f1": round(f1, 4), "flagged": tp + fp}

    held_out, chosen = [], []
    for f in range(train.FOLDS):
        tr = [p for p in pairs if p["fold"] != f]
        c = max(grid, key=lambda c: (prf(tr, c)["f1"], -abs(c - WEAK_BELOW)))
        chosen.append(c)
        held_out.extend({**p, "cut": c} for p in pairs if p["fold"] == f)
    tp = sum(p["est"] < p["cut"] and p["true_p"] < WEAK_BELOW for p in held_out)
    fp = sum(p["est"] < p["cut"] and p["true_p"] >= WEAK_BELOW for p in held_out)
    fn = sum(p["est"] >= p["cut"] and p["true_p"] < WEAK_BELOW for p in held_out)
    prec, rec = tp / max(tp + fp, 1), tp / max(tp + fn, 1)
    final = max(grid, key=lambda c: (prf(pairs, c)["f1"], -abs(c - WEAK_BELOW)))
    # Three-band agreement when the weak band uses each fold's held-out cutoff (strong stays at 0.80).
    tuned_bands = [("strong" if p["est"] >= STRONG_FROM else "weak" if p["est"] < p["cut"] else "developing")
                   for p in held_out]
    agreement = kappa_confusion([band(p["true_p"]) for p in held_out], tuned_bands)
    return {"truly_weak": sum(p["true_p"] < WEAK_BELOW for p in pairs), "pairs": len(pairs),
            "agreement_with_tuned_cutoff": agreement,
            "at_default_cutoff_0.50": prf(pairs, WEAK_BELOW),
            "tuned_held_out": {"fold_cutoffs": chosen, "precision": round(prec, 4), "recall": round(rec, 4),
                               "f1": round(2 * prec * rec / max(prec + rec, 1e-9), 4), "flagged": tp + fp},
            "tuned_on_all": {"cutoff": final, **prf(pairs, final)}}


def forgetting_check(rows):
    """First answer of a sitting after an earlier interaction on the topic, binned by the gap."""
    sel = [r for r in rows if r["new_sitting"] and r["gap"] is not None]
    bins = [(0.25, 1), (1, 3), (3, 7), (7, 14), (14, 99)]
    table = []
    for lo, hi in bins:
        g = [r for r in sel if lo <= r["gap"] < hi]
        if not g:
            continue
        table.append({"gap_days": f"{lo:g}-{hi:g}" if hi < 99 else f"{lo:g}+", "n": len(g),
                      "observed": round(statistics.mean(r["y"] for r in g), 4),
                      "pred_with_forgetting": round(statistics.mean(r["logit"] for r in g), 4),
                      "pred_no_forgetting": round(statistics.mean(r["logit_no_forgetting"] for r in g), 4)})
    # Does the drop forgetting predicts line up with what actually happens? Regress the no-forgetting
    # model's residual on the drop the shipped model adds (slope 1 = exactly right, 0 = no signal).
    drop = np.array([r["logit"] - r["logit_no_forgetting"] for r in sel])
    resid = np.array([r["y"] - r["logit_no_forgetting"] for r in sel])
    slope = float(np.polyfit(drop, resid, 1)[0]) if drop.std() > 0 else None
    from scipy.stats import pearsonr
    r_, pval = pearsonr(drop, resid) if drop.std() > 0 else (None, None)
    ll = lambda key: -statistics.mean(math.log(r[key] if r["y"] else 1 - r[key]) for r in sel)  # noqa: E731
    return {"n_post_gap_answers": len(sel), "bins": table,
            "slope_resid_on_predicted_drop": round(slope, 3) if slope is not None else None,
            "corr": round(float(r_), 4) if r_ is not None else None, "p_value": float(pval) if pval is not None else None,
            "log_loss_post_gap": {"with": round(ll("logit"), 5), "without": round(ll("logit_no_forgetting"), 5)},
            "mean_predicted_drop_pts": round(100 * float(-drop.mean()), 2)}


def trajectory(seq, params, n_topics, per_day=4):
    """Knowledge per topic sampled through time (same logic as the API)."""
    if not seq:
        return [], []
    t0, t1 = math.floor(seq[0].t), math.ceil(seq[-1].t) + 3
    times = list(np.arange(t0 + 1 / per_day, t1, 1 / per_day))
    st = logit.State.fresh(params)
    series = [[None] * len(times) for _ in range(n_topics)]
    i = 0
    for j, t in enumerate(times):
        while i < len(seq) and seq[i].t <= t:
            logit.step(st, seq[i], params)
            i += 1
        for k in range(n_topics):
            if st.practised(k):
                series[k][j] = 100 * logit.knowledge_at(st, params, k, t)
    return times, series


def face_validity_charts(sequences, labels, topic_ids, topic_names, params):
    import matplotlib
    matplotlib.use("Agg")
    import matplotlib.pyplot as plt
    out = []
    for arch in ("strong", "struggling", "coaster", "improving"):
        users = [u for u in sequences if u in labels and labels[u]["archetype"] == arch]
        if not users:
            continue
        users.sort(key=lambda u: len(answers(sequences[u])))
        u = users[len(users) // 2]  # median activity: a typical member, not a cherry-pick
        seq = sequences[u]
        times, series = trajectory(seq, params, len(topic_ids))
        fig, ax = plt.subplots(figsize=(9, 3.6), dpi=110)
        origin = times[0]
        for k, s in enumerate(series):
            xs = [t - origin for t, v in zip(times, s) if v is not None]
            ys = [v for v in s if v is not None]
            if ys:
                ax.plot(xs, ys, lw=1.4, label=topic_names[topic_ids[k]][:28])
        for x in seq:
            if x.kind == STUDY:
                ax.axvline(x.t - origin, color="#8250df", alpha=0.08, lw=1)
        ax.axhspan(0, SHIPPED_WEAK_BELOW, color="#cf222e", alpha=0.04)
        ax.axhspan(80, 100, color="#1a7f37", alpha=0.05)
        ax.set_ylim(0, 100)
        ax.set_xlabel("days since first activity")
        ax.set_ylabel("knowledge (0-100)")
        lab = labels[u]
        ax.set_title(f"{arch}: student {u} | true mean ability {statistics.mean(lab['latent']['topic_ability'].values()):+.2f}, "
                     f"trend {lab['ability_trend']:+.2f}, engagement {lab['engagement']:.2f}, "
                     f"{len(answers(seq))} answers", fontsize=9)
        ax.legend(fontsize=6, ncol=2, loc="lower right", frameon=False)
        fig.tight_layout()
        path = FIG / f"trajectory_{arch}.png"
        fig.savefig(path)
        plt.close(fig)
        out.append({"archetype": arch, "user": u, "file": f"figures/{path.name}"})
    return out


def reliability_plot(cal_sets):
    import matplotlib
    matplotlib.use("Agg")
    import matplotlib.pyplot as plt
    fig, ax = plt.subplots(figsize=(4.6, 4.4), dpi=110)
    ax.plot([0, 1], [0, 1], color="#999", lw=1, ls="--")
    for name, c in cal_sets.items():
        ax.plot([b["mean_pred"] for b in c["curve"]], [b["observed"] for b in c["curve"]], marker="o", ms=3,
                label=f"{name} (ECE {c['ece']:.3f})")
    ax.set_xlabel("predicted P(correct)")
    ax.set_ylabel("observed rate")
    ax.set_title("Reliability (out-of-fold)", fontsize=10)
    ax.legend(fontsize=7, frameon=False)
    fig.tight_layout()
    fig.savefig(FIG / "reliability.png")
    plt.close(fig)


def forgetting_plot(fg):
    import matplotlib
    matplotlib.use("Agg")
    import matplotlib.pyplot as plt
    fig, ax = plt.subplots(figsize=(5.6, 3.6), dpi=110)
    xs = [b["gap_days"] for b in fg["bins"]]
    ax.plot(xs, [b["observed"] for b in fg["bins"]], marker="o", label="observed", color="#111")
    ax.plot(xs, [b["pred_with_forgetting"] for b in fg["bins"]], marker="o", label="model (forgetting)")
    ax.plot(xs, [b["pred_no_forgetting"] for b in fg["bins"]], marker="o", label="model (no forgetting)", ls="--")
    ax.set_xlabel("days since the topic was last practised")
    ax.set_ylabel("P(correct), first answer of a sitting")
    ax.set_title("Post-gap accuracy: observed vs predicted", fontsize=10)
    ax.legend(fontsize=7, frameon=False)
    fig.tight_layout()
    fig.savefig(FIG / "forgetting.png")
    plt.close(fig)


def recovery_plot(pairs):
    import matplotlib
    matplotlib.use("Agg")
    import matplotlib.pyplot as plt
    fig, ax = plt.subplots(figsize=(4.8, 4.2), dpi=110)
    archs = sorted({p["archetype"] for p in pairs})
    for a in archs:
        g = [p for p in pairs if p["archetype"] == a]
        ax.scatter([p["true_p"] for p in g], [p["est"] for p in g], s=5, alpha=0.5, label=a)
    ax.plot([0, 1], [0, 1], color="#999", lw=1, ls="--")
    ax.set_xlabel("true P(correct, medium) from simulator")
    ax.set_ylabel("model knowledge (end of timeline)")
    ax.set_title("Latent recovery (out-of-fold)", fontsize=10)
    ax.legend(fontsize=6, frameon=False, markerscale=2)
    fig.tight_layout()
    fig.savefig(FIG / "recovery.png")
    plt.close(fig)


# ---------------------------------------------------------------- robustness

def robustness(sequences, topic_ids, rows, pairs, fold_params):
    out = {}
    # Cold start: a student with no history gets the population prior per topic, all unassessed.
    model = json.loads(train.MODEL_PATH.read_text())
    params = logit.Params.from_dict(model["params"], model["topic_ids"])
    st = logit.State.fresh(params)
    cold = [round(100 * logit.knowledge_at(st, params, k, 0.0), 1) for k in range(len(topic_ids))]
    out["cold_start"] = {"knowledge_by_topic": cold, "range": [min(cold), max(cold)],
                         "note": "theta = boost = 0: P(correct on a medium question) from the topic offset only"}
    # Real (non-synthetic) students in the DB, through the same code path as the API.
    real = db.query("SELECT id FROM users WHERE is_synthetic = 0 AND role = 'STUDENT'")
    real_out = []
    for r in real:
        uid = int(r["id"])
        tids = data.student_topics(uid)
        seq = data.load_student(uid, {t: i for i, t in enumerate(tids)})
        real_out.append({"user": uid, "topics": len(tids), "answers": len(answers(seq))})
    out["real_students"] = real_out

    # Few answers: accuracy of predictions by how many answers the student had given before.
    bins = [(0, 10), (10, 25), (25, 50), (50, 100), (100, 10_000)]
    by_idx = []
    for lo, hi in bins:
        g = [r for r in rows if lo <= r["idx"] < hi]
        a, c = auc_acc([r["y"] for r in g], [r["logit"] for r in g])
        a_b, _ = auc_acc([r["y"] for r in g], [r["bkt"] for r in g])
        by_idx.append({"answers_before": f"{lo}-{hi - 1}" if hi < 10_000 else f"{lo}+", "n": len(g),
                       "auc": round(a, 4) if a else None, "accuracy": round(c, 4) if c else None,
                       "bkt_auc": round(a_b, 4) if a_b else None})
    out["by_history_length"] = by_idx
    few = defaultdict(list)
    for p in pairs:
        few["1-5 answers on topic" if p["answers"] <= 5 else "6-15" if p["answers"] <= 15 else "16+"].append(p)
    out["recovery_by_topic_answers"] = {k: {"pairs": len(v), "spearman": corr([p["est"] for p in v], [p["true_logit"] for p in v])[0]}
                                       for k, v in sorted(few.items())}

    # Determinism: refit fold 1 and re-run predictions; everything must match exactly.
    users = sorted(sequences)
    held = set(folds_of(users)[0])
    tr = [sequences[u] for u in users if u not in held]
    p2, _ = train.fit(tr, len(topic_ids), "logit")
    p1 = fold_params[0]["logit"]
    v1 = np.array([*p1.mu, *p1.beta, p1.k0, p1.kc, p1.ks, p1.kcs, *p1.gain, p1.gain_study, p1.forget_rate, p1.retain, p1.fast_weight])
    v2 = np.array([*p2.mu, *p2.beta, p2.k0, p2.kc, p2.ks, p2.kcs, *p2.gain, p2.gain_study, p2.forget_rate, p2.retain, p2.fast_weight])
    u0 = sorted(held)[0]
    out["determinism"] = {"refit_max_abs_param_diff": float(np.max(np.abs(v1 - v2))),
                          "prediction_rerun_identical": logit.run(sequences[u0], p1) == logit.run(sequences[u0], p1)}
    return out


# ---------------------------------------------------------------- main

def main():
    FIG.mkdir(parents=True, exist_ok=True)
    CACHE.parent.mkdir(parents=True, exist_ok=True)
    sequences, topic_ids, labels, tdiff = load()
    topic_names = {int(t["id"]): t["name"] for t in data.topic_catalog(topic_ids)}
    if "--cached" in sys.argv and CACHE.exists():
        rows, fold_params = pickle.loads(CACHE.read_bytes())
    else:
        print(f"Cross-validating on {len(sequences)} students ...")
        rows, fold_params = cross_validated(sequences, len(topic_ids))
        CACHE.write_bytes(pickle.dumps((rows, fold_params)))
    R = {"n_students": len(sequences), "n_answers": len(rows)}

    # 1. predictive, per fold
    names = [*VARIANTS, "topic_difficulty_rate", "topic_rate"]
    per_fold = []
    for f in range(train.FOLDS):
        g = [r for r in rows if r["fold"] == f]
        row = {"fold": f + 1, "n": len(g)}
        for v in names:
            a, c = auc_acc([r["y"] for r in g], [r[v] for r in g])
            row[v] = {"auc": round(a, 4), "accuracy": round(c, 4)}
        per_fold.append(row)
    summary = {v: {"auc": round(statistics.mean(f[v]["auc"] for f in per_fold), 4),
                   "auc_sd": round(statistics.stdev(f[v]["auc"] for f in per_fold), 4),
                   "accuracy": round(statistics.mean(f[v]["accuracy"] for f in per_fold), 4),
                   "accuracy_sd": round(statistics.stdev(f[v]["accuracy"] for f in per_fold), 4)} for v in names}
    wins = sum(f["logit"]["auc"] > f["logit_no_forgetting"]["auc"] for f in per_fold)
    R["predictive"] = {"per_fold": per_fold, "summary": summary, "forgetting_wins_folds": wins,
                       "fold_forget_params": [{"forget_rate": round(p["logit"].forget_rate, 3),
                                               "retain": round(p["logit"].retain, 3)} for p in fold_params]}

    # 2. calibration
    y = [r["y"] for r in rows]
    platt, iso, platt_all = cross_fitted_calibrators(rows)
    cal = {"model": calibration(y, [r["logit"] for r in rows]),
           "platt (cross-fitted)": calibration(y, platt),
           "isotonic (cross-fitted)": calibration(y, iso),
           "bkt_extended": calibration(y, [r["bkt_extended"] for r in rows])}
    for k in ("model", "platt (cross-fitted)", "isotonic (cross-fitted)"):
        src = {"model": [r["logit"] for r in rows], "platt (cross-fitted)": platt, "isotonic (cross-fitted)": iso}[k]
        cal[k]["auc"] = round(auc_acc(y, src)[0], 4)
        cal[k]["accuracy"] = round(auc_acc(y, src)[1], 4)
    R["calibration"] = {**cal, "platt_fit_on_all": platt_all}
    reliability_plot({k: cal[k] for k in ("model", "platt (cross-fitted)", "bkt_extended")})

    # 3-4. latent recovery and strong/weak agreement
    pairs = recovery_pairs(sequences, fold_params, topic_ids, labels, tdiff)
    rec = {"overall": dict(zip(("spearman", "pearson"), corr([p["est"] for p in pairs], [p["true_p"] for p in pairs]))),
           "overall_logit_scale": dict(zip(("spearman", "pearson"),
                                           corr([logit_of(p["est"]) for p in pairs], [p["true_logit"] for p in pairs]))),
           "lasting_part_only": dict(zip(("spearman", "pearson"), corr([p["lasting"] for p in pairs], [p["true_p"] for p in pairs]))),
           "pairs": len(pairs), "by_archetype": {}, "by_engagement": {}}
    for key, group in (("by_archetype", "archetype"), ("by_engagement", "engagement")):
        for a in sorted({p[group] for p in pairs}):
            g = [p for p in pairs if p[group] == a]
            s, pe = corr([p["est"] for p in g], [p["true_p"] for p in g])
            rec[key][a] = {"pairs": len(g), "spearman": s, "pearson": pe,
                           "mean_true": round(statistics.mean(p["true_p"] for p in g), 3),
                           "mean_est": round(statistics.mean(p["est"] for p in g), 3)}
    R["recovery"] = rec
    recovery_plot(pairs)
    R["agreement"] = kappa_confusion([band(p["true_p"]) for p in pairs], [band(p["est"]) for p in pairs])
    R["agreement"]["true_band_counts"] = {b: sum(band(p["true_p"]) == b for p in pairs) for b in ("weak", "developing", "strong")}
    R["weak_detection"] = weak_detection(pairs)
    R["agreement"]["model_band_counts"] = {b: sum(band(p["est"]) == b for p in pairs) for b in ("weak", "developing", "strong")}

    # 5. per segment: AUC within each group (ranking answers inside the group) + recovery above
    seg = {"by_archetype": {}, "by_engagement": {}}
    for key, fn in (("by_archetype", lambda u: labels[u]["archetype"]),
                    ("by_engagement", lambda u: engagement_band(labels[u]["engagement"]))):
        groups = defaultdict(list)
        for r in rows:
            groups[fn(r["user"])].append(r)
        for a, g in sorted(groups.items()):
            au, ac = auc_acc([r["y"] for r in g], [r["logit"] for r in g])
            bu, _ = auc_acc([r["y"] for r in g], [r["bkt_extended"] for r in g])
            seg[key][a] = {"students": len({r["user"] for r in g}), "answers": len(g), "auc": round(au, 4),
                           "accuracy": round(ac, 4), "bkt_extended_auc": round(bu, 4),
                           "observed_rate": round(statistics.mean(r["y"] for r in g), 3),
                           "mean_pred": round(statistics.mean(r["logit"] for r in g), 3)}
    R["segments"] = seg

    # 6. forgetting
    R["forgetting"] = forgetting_check(rows)
    forgetting_plot(R["forgetting"])

    # 7. face validity
    model = json.loads(train.MODEL_PATH.read_text())
    params = logit.Params.from_dict(model["params"], model["topic_ids"])
    assert model["topic_ids"] == topic_ids
    R["trajectories"] = face_validity_charts(sequences, labels, topic_ids, topic_names, params)

    # 8. robustness
    R["robustness"] = robustness(sequences, topic_ids, rows, pairs, fold_params)

    (EVAL_DIR / "results.json").write_text(json.dumps(R, indent=2, default=float))
    print(json.dumps({k: R[k] for k in ("predictive",)}, indent=1, default=float)[:3000])
    print("calibration:", {k: {m: v[m] for m in ("brier", "ece", "log_loss")} for k, v in cal.items()})
    print("recovery:", rec["overall"], rec["overall_logit_scale"], rec["lasting_part_only"])
    print("agreement:", R["agreement"])
    print("weak detection:", R["weak_detection"])
    print("forgetting:", {k: v for k, v in R["forgetting"].items()})
    print("segments:", json.dumps(seg, indent=1))
    print("recovery by archetype:", json.dumps(rec["by_archetype"], indent=1))
    print("robustness:", json.dumps(R["robustness"], indent=1, default=float))


if __name__ == "__main__":
    main()
