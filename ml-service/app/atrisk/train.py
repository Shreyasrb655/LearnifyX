"""Train and evaluate the at-risk / early-warning classifiers (#4).

    python -m app.atrisk.train            (from ml-service/, after the KT model is trained)

Label: sim_labels.at_risk (synthetic students only). Features: features.py, reduced by the adaptive
selection (#8, selection.py). Three classifiers: KNN (the paper's best), random forest, RBF SVM.

Evaluation: stratified 5-fold x 3 repeats. The feature selection is redone inside every training
fold, so no held-out student influences which features are used. Metrics are averaged over the 15
folds; the confusion matrix and ROC curve come from the first repeat's out-of-fold predictions.

Two settings, reported side by side:
  full timeline   features as of the end of the data. at_risk is derived from latent signals that
                  these features also reflect (engagement, scores), so this is the easy case.
  early warning   features from each student's first EARLY_DAYS days only, predicting their FINAL
                  at_risk status: the honest test of an early warning.

The shipped model (best mean F1 on the full timeline) is refitted on every labelled student and saved
to models/atrisk_model.joblib, with its report in models/atrisk_model.json. Real students get
predictions from it; they have no label.
"""
from __future__ import annotations

import json
import statistics
import time
from datetime import datetime, timezone

import joblib
import numpy as np
from sklearn.base import clone
from sklearn.ensemble import RandomForestClassifier
from sklearn.impute import SimpleImputer
from sklearn.metrics import (accuracy_score, confusion_matrix, f1_score, precision_score, recall_score,
                             roc_auc_score, roc_curve)
from sklearn.model_selection import RepeatedStratifiedKFold
from sklearn.neighbors import KNeighborsClassifier
from sklearn.pipeline import make_pipeline
from sklearn.preprocessing import StandardScaler
from sklearn.svm import SVC

from .. import config
from . import features as F
from . import selection

MODEL_PATH = config.MODEL_DIR / "atrisk_model.joblib"
REPORT_PATH = config.MODEL_DIR / "atrisk_model.json"
SEED = 7
REPEATS = 3
THRESHOLD = 0.5
EARLY_DAYS = (14, 21)  # the headline early-warning window is the first; the second shows the trend
CLASSIFIERS = ("KNN", "RF", "SVM")


def classifiers() -> dict:
    imp = lambda: SimpleImputer(strategy="median")  # noqa: E731
    return {
        "KNN": make_pipeline(imp(), StandardScaler(), KNeighborsClassifier(n_neighbors=7)),
        "RF": make_pipeline(imp(), RandomForestClassifier(n_estimators=400, min_samples_leaf=2,
                                                          random_state=SEED, n_jobs=-1)),
        "SVM": make_pipeline(imp(), StandardScaler(), SVC(C=1.0, kernel="rbf", probability=True, random_state=SEED)),
    }


def _metrics(y, p) -> dict:
    pred = (p >= THRESHOLD).astype(int)
    return {"accuracy": accuracy_score(y, pred), "precision": precision_score(y, pred, zero_division=0),
            "recall": recall_score(y, pred), "f1": f1_score(y, pred), "roc_auc": roc_auc_score(y, p)}


def _summ(vals: list[float]) -> dict:
    return {"mean": round(statistics.fmean(vals), 4), "sd": round(statistics.stdev(vals), 4)}


def evaluate(X: np.ndarray, y: np.ndarray) -> dict:
    """Nested CV for every classifier (selection inside each training fold)."""
    outer = RepeatedStratifiedKFold(n_splits=5, n_repeats=REPEATS, random_state=SEED)
    per_fold = {name: [] for name in CLASSIFIERS}
    oof = {name: np.full(len(y), np.nan) for name in CLASSIFIERS}
    ks = []
    for i, (train, test) in enumerate(outer.split(X, y)):
        cols = selection.select(X[train], y[train])["selected"]
        ks.append(len(cols))
        for name, model in classifiers().items():
            p = clone(model).fit(X[train][:, cols], y[train]).predict_proba(X[test][:, cols])[:, 1]
            per_fold[name].append(_metrics(y[test], p))
            if i < 5:  # first repeat covers every student once
                oof[name][test] = p
    out = {}
    for name in CLASSIFIERS:
        folds = per_fold[name]
        p = oof[name]
        tn, fp, fn, tp = confusion_matrix(y, (p >= THRESHOLD).astype(int)).ravel()
        fpr, tpr, _ = roc_curve(y, p)
        keep = np.unique(np.linspace(0, len(fpr) - 1, min(len(fpr), 60)).astype(int))
        out[name] = {
            "metrics": {m: _summ([f[m] for f in folds]) for m in folds[0]},
            "confusion": {"tn": int(tn), "fp": int(fp), "fn": int(fn), "tp": int(tp)},
            "roc": {"fpr": [round(float(v), 4) for v in fpr[keep]], "tpr": [round(float(v), 4) for v in tpr[keep]],
                    "auc": round(float(roc_auc_score(y, p)), 4)},
        }
    prevalence = float(y.mean())
    return {
        "classifiers": out,
        "k_per_fold": {"mean": round(statistics.fmean(ks), 2), "min": min(ks), "max": max(ks)},
        "baseline": {"prevalence": round(prevalence, 4),
                     "majority_accuracy": round(max(prevalence, 1 - prevalence), 4),
                     "always_at_risk_f1": round(2 * prevalence / (1 + prevalence), 4)},
    }


def _best(ev: dict) -> str:
    return max(CLASSIFIERS, key=lambda n: (ev["classifiers"][n]["metrics"]["f1"]["mean"],
                                           ev["classifiers"][n]["metrics"]["roc_auc"]["mean"]))


def main():
    t0 = time.time()
    ids, X, y, end = selection.labelled_matrix("end")
    print(f"{len(ids)} labelled students, {int(y.sum())} at risk ({y.mean():.1%}); full features as of {end}")

    print("\n#8 feature selection (ranking + nested payoff)...")
    sel = selection.report(X, y)
    print(f"  selected {sel['adaptive_k']['k']} of {sel['adaptive_k']['of']}: {sel['selected']}")
    for name, m in sel["payoff"]["models"].items():
        print(f"  {name:3s} F1 {m['selected']['f1']['mean']:.3f} selected vs {m['all']['f1']['mean']:.3f} all ({m['f1_lift']:+.3f})")

    def show(title, ev):
        print(f"\n{title}  (base rate {ev['baseline']['prevalence']:.1%}, always-at-risk F1 "
              f"{ev['baseline']['always_at_risk_f1']:.3f}; k per fold {ev['k_per_fold']})")
        for name in CLASSIFIERS:
            m, c = ev["classifiers"][name]["metrics"], ev["classifiers"][name]["confusion"]
            print(f"  {name:3s} acc {m['accuracy']['mean']:.3f}  prec {m['precision']['mean']:.3f}  "
                  f"rec {m['recall']['mean']:.3f}  F1 {m['f1']['mean']:.3f}±{m['f1']['sd']:.3f}  "
                  f"AUC {m['roc_auc']['mean']:.3f}   TN {c['tn']} FP {c['fp']} FN {c['fn']} TP {c['tp']}")

    full = evaluate(X, y)
    show("#4 full timeline", full)
    early = {}
    for days in EARLY_DAYS:
        e_ids, eX, ey, _ = selection.labelled_matrix(days)
        assert e_ids == ids
        early[days] = evaluate(eX, ey)
        show(f"#4 early warning: first {days} days -> final at_risk", early[days])

    shipped = _best(full)
    cols = [F.KEYS.index(k) for k in sel["selected"]]
    model = clone(classifiers()[shipped]).fit(X[:, cols], y)
    # What "typical" looks like for the explanations: the median of the students who are not at risk.
    reference = {F.KEYS[j]: float(np.nanmedian(X[y == 0, j])) for j in cols}
    trained_at = datetime.now(timezone.utc).isoformat(timespec="seconds")
    config.MODEL_DIR.mkdir(exist_ok=True)
    joblib.dump({"model": model, "classifier": shipped, "features": sel["selected"], "reference": reference,
                 "threshold": THRESHOLD, "trained_at": trained_at}, MODEL_PATH)
    report = {
        "trained_at": trained_at, "as_of": end.isoformat(), "students": len(ids), "at_risk": int(y.sum()),
        "label": "sim_labels.at_risk (synthetic students only): low performance, low engagement or declining",
        "shipped": shipped, "threshold": THRESHOLD, "features": sel["selected"],
        "feature_meta": F.META, "protocol": f"stratified 5-fold x {REPEATS} repeats; feature selection redone "
                                            "inside every training fold; confusion and ROC from repeat 1",
        "full": full,
        "early_warning": {str(d): early[d] for d in EARLY_DAYS},
        "early_days": EARLY_DAYS[0],
        "selection": sel,
    }
    REPORT_PATH.write_text(json.dumps(report, indent=2))
    selection.REPORT_PATH.write_text(json.dumps({"as_of": end.isoformat(), "students": len(ids),
                                                 "at_risk": int(y.sum()), **sel}, indent=2))
    print(f"\nShipped {shipped} on {sel['selected']} -> {MODEL_PATH}  [{time.time() - t0:.0f}s]")


if __name__ == "__main__":
    main()
