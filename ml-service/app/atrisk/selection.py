"""Adaptive feature selection (#8).

Four filter/wrapper rankings from the literature, then an adaptive top-k over their combination:

  mutual information   mutual_info_classif (non-linear dependence with the label)
  chi-square           chi2 on min-max scaled features (needs non-negative inputs)
  gini importance      mean decrease in impurity of a random forest
  RFE                  recursive feature elimination with a logistic regression

Combination (AFSA-style): each method's scores are scaled to 0-1 and averaged, so no single method
decides. The adaptive part picks k, the number of top-ranked features to keep: for k = 1..n it
measures inner-CV F1 of the base models (DT, KNN, LR) on the top k and keeps the smallest k whose
mean F1 is within TOLERANCE of the best. Everything is fitted on the data it is given only, so
calling it inside a training fold keeps the held-out fold unseen.

    python -m app.atrisk.selection        report the ranking and the with-vs-without payoff
                                          (also written to models/atrisk_selection.json)
"""
from __future__ import annotations

import json
import statistics
import time

import numpy as np
from sklearn.base import clone
from sklearn.ensemble import RandomForestClassifier
from sklearn.feature_selection import RFE, chi2, mutual_info_classif
from sklearn.impute import SimpleImputer
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import accuracy_score, f1_score
from sklearn.model_selection import RepeatedStratifiedKFold, StratifiedKFold, cross_val_score
from sklearn.neighbors import KNeighborsClassifier
from sklearn.pipeline import make_pipeline
from sklearn.preprocessing import MinMaxScaler, StandardScaler
from sklearn.tree import DecisionTreeClassifier

from .. import config
from . import features as F

REPORT_PATH = config.MODEL_DIR / "atrisk_selection.json"

SEED = 7
TOLERANCE = 0.01  # keep the smallest k within this much F1 of the best k
METHODS = ("mutual_info", "chi2", "gini", "rfe")


def base_models() -> dict:
    """The paper's base learners, each with median imputation (and scaling where distance matters)."""
    imp = lambda: SimpleImputer(strategy="median")  # noqa: E731
    return {
        "DT": make_pipeline(imp(), DecisionTreeClassifier(max_depth=5, min_samples_leaf=3, random_state=SEED)),
        "KNN": make_pipeline(imp(), StandardScaler(), KNeighborsClassifier(n_neighbors=7)),
        "LR": make_pipeline(imp(), StandardScaler(), LogisticRegression(max_iter=2000)),
    }


def _unit(v: np.ndarray) -> np.ndarray:
    v = np.nan_to_num(np.asarray(v, dtype=float), nan=0.0)
    span = v.max() - v.min()
    return (v - v.min()) / span if span > 0 else np.zeros_like(v)


def rank(X: np.ndarray, y: np.ndarray) -> dict:
    """Raw score per method (higher = more useful) and the combined 0-1 score, for every column."""
    Xi = SimpleImputer(strategy="median").fit_transform(X)
    Xs = StandardScaler().fit_transform(Xi)
    scores = {
        "mutual_info": mutual_info_classif(Xi, y, random_state=SEED, n_neighbors=5),
        "chi2": chi2(MinMaxScaler().fit_transform(Xi), y)[0],
        "gini": RandomForestClassifier(n_estimators=300, random_state=SEED, n_jobs=-1).fit(Xi, y).feature_importances_,
    }
    # RFE ranks 1 = kept longest; turn into a score where the last survivor is highest.
    rfe = RFE(LogisticRegression(max_iter=2000), n_features_to_select=1).fit(Xs, y)
    scores["rfe"] = (X.shape[1] - rfe.ranking_ + 1).astype(float)
    combined = np.mean([_unit(scores[m]) for m in METHODS], axis=0)
    return {"scores": scores, "combined": combined}


def choose_k(X: np.ndarray, y: np.ndarray, order: list[int]) -> tuple[int, list[float]]:
    """Adaptive k on the combined ranking: smallest k within TOLERANCE of the best inner-CV F1."""
    cv = StratifiedKFold(n_splits=5, shuffle=True, random_state=SEED)
    curve = []
    for k in range(1, len(order) + 1):
        cols = order[:k]
        f1s = [cross_val_score(m, X[:, cols], y, cv=cv, scoring="f1").mean() for m in base_models().values()]
        curve.append(float(np.mean(f1s)))
    best = max(curve)
    k = next(i + 1 for i, f in enumerate(curve) if f >= best - TOLERANCE)
    return k, curve


def select(X: np.ndarray, y: np.ndarray) -> dict:
    """Rank, combine, pick k. Returns the selected column indices (best first) and the evidence."""
    r = rank(X, y)
    order = [int(i) for i in np.argsort(-r["combined"], kind="stable")]
    k, curve = choose_k(X, y, order)
    return {"order": order, "k": k, "selected": order[:k], "curve": curve, **r}


def payoff(X: np.ndarray, y: np.ndarray, repeats: int = 3) -> dict:
    """Nested CV: in each outer training fold, select features, then fit each base model on the
    selected subset and on all features; score both on the held-out fold. Same folds for both."""
    outer = RepeatedStratifiedKFold(n_splits=5, n_repeats=repeats, random_state=SEED)
    res = {name: {"selected": {"f1": [], "accuracy": []}, "all": {"f1": [], "accuracy": []}} for name in base_models()}
    picked = np.zeros(X.shape[1])
    ks = []
    for train, test in outer.split(X, y):
        sel = select(X[train], y[train])
        ks.append(sel["k"])
        picked[sel["selected"]] += 1
        for name, model in base_models().items():
            for which, cols in (("selected", sel["selected"]), ("all", list(range(X.shape[1])))):
                pred = clone(model).fit(X[train][:, cols], y[train]).predict(X[test][:, cols])
                res[name][which]["f1"].append(f1_score(y[test], pred))
                res[name][which]["accuracy"].append(accuracy_score(y[test], pred))
    folds = len(ks)
    summary = {}
    for name, r in res.items():
        summary[name] = {which: {m: {"mean": round(statistics.fmean(v), 4), "sd": round(statistics.stdev(v), 4)}
                                 for m, v in r[which].items()} for which in r}
        summary[name]["f1_lift"] = round(summary[name]["selected"]["f1"]["mean"] - summary[name]["all"]["f1"]["mean"], 4)
        summary[name]["accuracy_lift"] = round(
            summary[name]["selected"]["accuracy"]["mean"] - summary[name]["all"]["accuracy"]["mean"], 4)
    return {"protocol": f"stratified 5-fold x {repeats} repeats, selection redone inside every training fold",
            "folds": folds, "models": summary,
            "k_per_fold": {"mean": round(statistics.fmean(ks), 2), "min": min(ks), "max": max(ks)},
            "selection_frequency": {F.KEYS[j]: round(picked[j] / folds, 3) for j in range(X.shape[1])}}


def report(X: np.ndarray, y: np.ndarray, repeats: int = 3) -> dict:
    """The full #8 result: the ranking on all labelled students, the chosen subset, and the payoff."""
    sel = select(X, y)
    ranking = []
    method_rank = {m: {int(j): pos + 1 for pos, j in enumerate(np.argsort(-sel["scores"][m], kind="stable"))}
                   for m in METHODS}
    for pos, j in enumerate(sel["order"]):
        ranking.append({
            "rank": pos + 1, "feature": F.KEYS[j], "label": F.META[F.KEYS[j]]["label"],
            "combined": round(float(sel["combined"][j]), 4), "selected": pos < sel["k"],
            "scores": {m: round(float(sel["scores"][m][j]), 4) for m in METHODS},
            "method_rank": {m: method_rank[m][j] for m in METHODS},
        })
    return {
        "methods": list(METHODS),
        "combination": "mean of per-method scores scaled to 0-1",
        "adaptive_k": {"rule": f"smallest k within {TOLERANCE} F1 of the best (inner 5-fold, mean of DT/KNN/LR)",
                       "k": sel["k"], "of": X.shape[1], "curve": [round(c, 4) for c in sel["curve"]]},
        "selected": [F.KEYS[j] for j in sel["selected"]],
        "ranking": ranking,
        "payoff": payoff(X, y, repeats),
    }


def labelled_matrix(cut="end"):
    """(ids, X, y) for the labelled (synthetic) students at the given cut-off ('end' or days after joining)."""
    raws = F.load(include_synthetic=True)
    lab = F.labels()
    raws = [r for r in raws if int(r.info["id"]) in lab]
    end = F.data_end(raws)
    ids, rows = F.build(raws, (lambda r: end) if cut == "end" else F.early_cut(int(cut)))
    X = np.array([[np.nan if v is None else float(v) for v in row] for row in rows])
    y = np.array([lab[i]["at_risk"] for i in ids])
    return ids, X, y, end


def main():
    t0 = time.time()
    ids, X, y, end = labelled_matrix()
    print(f"{len(ids)} labelled students, {int(y.sum())} at risk, features as of {end}")
    rep = report(X, y)
    print("\nRanking (combined score; per-method rank MI / chi2 / gini / RFE):")
    for r in rep["ranking"]:
        mr = r["method_rank"]
        print(f"  {r['rank']:2d}. {'*' if r['selected'] else ' '} {r['feature']:14s} {r['combined']:.3f}   "
              f"{mr['mutual_info']:2d} / {mr['chi2']:2d} / {mr['gini']:2d} / {mr['rfe']:2d}")
    print(f"\nAdaptive k = {rep['adaptive_k']['k']} of {rep['adaptive_k']['of']}: {rep['selected']}")
    print("F1 by k:", rep["adaptive_k"]["curve"])
    p = rep["payoff"]
    print(f"\nPayoff ({p['protocol']}; k per fold {p['k_per_fold']}):")
    for name, m in p["models"].items():
        print(f"  {name:3s}  F1 {m['selected']['f1']['mean']:.3f} selected vs {m['all']['f1']['mean']:.3f} all "
              f"({m['f1_lift']:+.3f});  acc {m['selected']['accuracy']['mean']:.3f} vs {m['all']['accuracy']['mean']:.3f} "
              f"({m['accuracy_lift']:+.3f})")
    print("Selection frequency:", json.dumps(p["selection_frequency"]))
    config.MODEL_DIR.mkdir(exist_ok=True)
    REPORT_PATH.write_text(json.dumps({"as_of": end.isoformat(), "students": len(ids), "at_risk": int(y.sum()), **rep},
                                      indent=2))
    print(f"Wrote {REPORT_PATH} [{time.time() - t0:.0f}s]")


if __name__ == "__main__":
    main()
