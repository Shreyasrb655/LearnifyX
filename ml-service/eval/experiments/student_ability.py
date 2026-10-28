r"""Experiment for REPORT.md future improvement 1: a student-wide ability (shared across topics) added
to the logit model, scored with the same 5-fold protocol. Not shipped.

    cd ml-service
    .venv\Scripts\python eval\experiments\student_ability.py
"""
import math
import statistics
import sys
import time

import numpy as np
from scipy.optimize import minimize
from sklearn.metrics import roc_auc_score

sys.path.insert(0, ".")
sys.path.insert(0, "eval")
from app.kt import data, logit  # noqa: E402
from app.kt.events import FEEDBACK, STUDY, answers  # noqa: E402
import run_eval  # noqa: E402

seqs, tids = data.load_training()
K = len(tids)


def run(seq, v, collect=True):
    mu, beta = v[:K], [0.0, v[K], v[K + 1]]
    k0, kc, g_e, g_m, g_h, gs, lam, ret, w, ks, kcs = v[K + 2:K + 13]
    gain = [g_e, g_m, g_h]
    th = [0.0] * K; bo = [0.0] * K; last = [None] * K; n = [0] * K; bank = [0.0] * K
    ths, ns = 0.0, 0
    out = []
    for x in seq:
        k = x.topic
        if last[k] is not None and x.t > last[k]:
            bo[k] *= ret + (1 - ret) * math.exp(-lam * (x.t - last[k]))
        last[k] = x.t
        if x.kind == STUDY:
            bo[k] += gs; continue
        if x.kind == FEEDBACK:
            bo[k] += bank[k]; bank[k] = 0; continue
        p = logit.sigmoid(mu[k] + ths + th[k] + bo[k] - beta[x.difficulty])
        out.append(p)
        ww = w if x.fast else 1.0
        th[k] += ww * k0 / (1 + kc * n[k]) * (x.correct - p)
        ths += ww * ks / (1 + kcs * ns) * (x.correct - p)
        bank[k] += gain[x.difficulty] * ww
        n[k] += 1; ns += 1
    return out


def nll(v, S, n):
    t = 0.0
    for s in S:
        for p, x in zip(run(s, v), answers(s)):
            p = min(max(p, 1e-9), 1 - 1e-9)
            t -= math.log(p if x.correct else 1 - p)
    return t / n


x0 = np.array([0.0] * K + [1.0, 1.0, 0.7, 0.1, 0.05, 0.05, 0.05, 0.3, 0.3, 0.5, 0.5, 0.3, 0.05])
bounds = [(-4, 4)] * K + [(-3, 4)] * 2 + [(0.01, 3), (0, 3), (0, 1), (0, 1), (0, 1), (0, 3), (0, 3), (0, 1), (0, 1), (0, 3), (0, 3)]
users = sorted(seqs)
aucs, rows = [], []
for f, held in enumerate(run_eval.folds_of(users)):
    hs = set(held)
    tr = [seqs[u] for u in users if u not in hs]
    n = sum(len(answers(s)) for s in tr)
    t0 = time.time()
    res = minimize(nll, x0, args=(tr, n), method="L-BFGS-B", bounds=bounds, options={"maxiter": 300, "eps": 1e-4})
    y, p = [], []
    for u in held:
        pr = run(seqs[u], res.x)
        for q, x in zip(pr, answers(seqs[u])):
            y.append(x.correct); p.append(q); rows.append((u, x.correct, q))
    aucs.append(roc_auc_score(y, p))
    print(f"fold {f + 1}: AUC {aucs[-1]:.4f} ({time.time() - t0:.0f}s) ks {res.x[K + 11]:.3f} kcs {res.x[K + 12]:.3f} forget {res.x[K + 8]:.2f} retain {res.x[K + 9]:.2f}")
print("mean AUC", round(statistics.mean(aucs), 4), "+/-", round(statistics.stdev(aucs), 4))
_, _, labels, _ = run_eval.load()
for a in ("struggling", "grinder", "disengaged", "strong", "coaster", "average"):
    g = [(y, p) for u, y, p in rows if labels[u]["archetype"] == a]
    print(a, "observed", round(statistics.mean(y for y, _ in g), 3), "pred", round(statistics.mean(p for _, p in g), 3))
acc = statistics.mean(int((p >= 0.5) == y) for _, y, p in rows)
print("accuracy", round(acc, 4))
