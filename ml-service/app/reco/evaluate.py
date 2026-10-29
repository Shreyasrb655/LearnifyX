"""Held-out evaluation of the KNN path recommender (#14), and the tuned settings it ships with.

    python -m app.reco.evaluate            (from ml-service/, after the KT model is trained)

Every synthetic student's snapshots (profile at a cut-off + what they did over the next week) are
targets in turn. Neighbours come only from OTHER students (leave-one-student-out), so a target never
learns from its own future. Questions asked of each snapshot:

  hit@1 / hit@3   the first topic the student practised after the cut-off, when their knowledge of it
                  then rose, is the top pick / in the top 3. Only snapshots with such a topic count.
  precision@3     share of the top 3 that the student practised and improved on within the week.

Settings (tau, stronger-learner bonus, next-step weight gamma, weak bonus) are tuned by nested 2-fold
cross-validation over students: chosen on one half, scored on the other. Compared on the same
snapshots with: weakest topic first (the diagnostic roadmap's rule, on KT knowledge), the most
popular next topic overall, curriculum order, random (expected value) and fixed-k KNN.

Writes models/reco_report.json. The API reads its tuned config from there.
"""
from __future__ import annotations

import itertools
import json
import random
import statistics
import time
from datetime import datetime, timezone

import numpy as np

from .. import config, db
from ..kt.api import STRONG_FROM, WEAK_BELOW
from . import knn, profiles

REPORT_PATH = config.MODEL_DIR / "reco_report.json"
SEED = 11
GRID = {"tau": (0.1, 0.25, 0.5, 1.0), "stronger_bonus": (0.0, 1.0), "gamma": (0.0, 0.5, 2.0), "weak_bonus": (0.0, 0.25)}
FIXED_K = (5, 10, 20, 40)
BOOTSTRAP = 1000


class Case:
    def __init__(self, ref: knn.Reference, i: int, past_only: bool = False):
        s = ref.snaps[i]
        self.snap = s
        d = ref.distances(s)
        if past_only:  # only neighbours whose next week had ended before this cut-off
            ended = ref.cut_days + profiles.WINDOW_DAYS <= s.cut.timestamp() / 86400
            d = np.where(ended, d, np.inf)
        self.n_neighbours = int(np.isfinite(d).sum())
        self.d, self.order = d, knn.nearest_per_learner(ref, d)
        self.cands = knn.candidates(s)
        gain = s.gain or {}
        self.improved = {t for t, g in gain.items() if g > 0}
        self.next = s.first_next if s.first_next is not None and gain.get(s.first_next, 0) > 0 else None


def _weakest(case: Case) -> list[int]:
    s = case.snap
    return sorted(case.cands, key=lambda t: (s.level(t) == "unassessed", s.knowledge[s.topics.index(t)]))


def _ranked_knn(ref, case: Case, cfg: knn.Config) -> list[int]:
    """KNN ranking; weakest first when no neighbour has data on any candidate (as the API does)."""
    ranked = knn.score(ref, case.snap, case.d, case.order, cfg, case.cands)
    if not ranked or all(r.score <= 0 for r in ranked):
        return _weakest(case)
    return [r.topic_id for r in ranked]


def _metrics(cases: list[Case], ranked: list[list[int]]) -> dict:
    h1, h3, p3 = [], [], []
    for c, r in zip(cases, ranked):
        if c.next is not None:
            h1.append(r[:1] == [c.next])
            h3.append(c.next in r[:3])
        if c.improved:
            p3.append(len(set(r[:3]) & c.improved) / 3)
    mean = lambda xs: round(statistics.fmean(xs), 4) if xs else None  # noqa: E731
    return {"hit_at_1": mean(h1), "hit_at_3": mean(h3), "precision_at_3": mean(p3), "n_next": len(h1), "n_window": len(p3)}


def _random(cases: list[Case]) -> dict:
    """Expected metrics of a uniformly random ranking of the candidates."""
    h1, h3, p3 = [], [], []
    for c in cases:
        n = len(c.cands)
        if c.next is not None:
            ok = c.next in c.cands
            h1.append(ok / n if n else 0)
            h3.append(ok * min(3, n) / n if n else 0)
        if c.improved:
            p3.append(len(c.improved & set(c.cands)) / n * min(3, n) / 3 if n else 0)
    mean = lambda xs: round(statistics.fmean(xs), 4) if xs else None  # noqa: E731
    return {"hit_at_1": mean(h1), "hit_at_3": mean(h3), "precision_at_3": mean(p3), "n_next": len(h1), "n_window": len(p3)}


def _ci(cases: list[Case], ranked: list[list[int]], rng: random.Random) -> list[float]:
    """95% bootstrap interval of hit@1, resampling students (their snapshots are not independent)."""
    by_user: dict[int, list[bool]] = {}
    for c, r in zip(cases, ranked):
        if c.next is not None:
            by_user.setdefault(c.snap.user_id, []).append(r[:1] == [c.next])
    users = list(by_user)
    vals = []
    for _ in range(BOOTSTRAP):
        pick = [x for u in rng.choices(users, k=len(users)) for x in by_user[u]]
        vals.append(statistics.fmean(pick))
    vals.sort()
    return [round(vals[int(0.025 * BOOTSTRAP)], 4), round(vals[int(0.975 * BOOTSTRAP) - 1], 4)]


def _configs(**pinned) -> list[knn.Config]:
    """Every setting of the grid, with `pinned` values fixed (adaptive unless pinned otherwise)."""
    grid = {k: v for k, v in GRID.items() if k not in pinned}
    if pinned.get("adaptive") is False:
        grid.pop("tau", None)
        if "k" not in pinned:
            grid["k"] = FIXED_K
    keys = list(grid)
    return [knn.Config(**({"adaptive": True} | pinned | dict(zip(keys, combo))))
            for combo in itertools.product(*(grid[k] for k in keys))]


def _best(ref, cases: list[Case], configs: list[knn.Config]) -> tuple[knn.Config, dict]:
    best = None
    for cfg in configs:
        m = _metrics(cases, [_ranked_knn(ref, c, cfg) for c in cases])
        key = (m["hit_at_1"] or 0, m["hit_at_3"] or 0)
        if best is None or key > best[0]:
            best = (key, cfg, m)
    return best[1], best[2]


def main():
    t0 = time.time()
    synthetic = {int(r["id"]) for r in db.query("SELECT id FROM users WHERE role = 'STUDENT' AND is_synthetic = 1")}
    snaps = [s for s in profiles.reference(include_synthetic=True) if s.user_id in synthetic]
    ref = knn.Reference(snaps)
    cases = [Case(ref, i) for i in range(len(snaps))]
    users = sorted({s.user_id for s in snaps})
    print(f"{len(snaps)} snapshots from {len(users)} synthetic students ({time.time() - t0:.0f}s)")

    # Nested 2-fold: tune on one half of the students, score on the other. Every KNN variant below is
    # tuned the same way over its own grid, so the comparisons between them are fair.
    rng = random.Random(SEED)
    shuffled = users[:]
    rng.shuffle(shuffled)
    halves = [set(shuffled[: len(shuffled) // 2]), set(shuffled[len(shuffled) // 2:])]

    def nested(configs: list[knn.Config]) -> tuple[list[list[int]], list[dict]]:
        out: dict[int, list[int]] = {}
        chosen = []
        for f in range(2):
            cfg, _ = _best(ref, [c for c in cases if c.snap.user_id not in halves[f]], configs)
            chosen.append(cfg.to_dict())
            for i, c in enumerate(cases):
                if c.snap.user_id in halves[f]:
                    out[i] = _ranked_knn(ref, c, cfg)
        return [out[i] for i in range(len(cases))], chosen

    knn_ranked, chosen = nested(_configs())
    print(f"adaptive: folds chose {chosen} ({time.time() - t0:.0f}s)")
    shipped, in_sample = _best(ref, cases, _configs())  # the config the API uses, tuned on everyone
    print(f"shipped config {shipped.to_dict()} (in-sample hit@1 {in_sample['hit_at_1']})")

    ranked = {
        "knn_adaptive": knn_ranked,
        "weakest_first": [_weakest(c) for c in cases],
    }
    # popularity: how often each topic was the next one, over other students' snapshots
    first_counts = np.nansum(ref.first, axis=0)
    ranked["popular_next"] = [sorted(c.cands, key=lambda t: -first_counts[ref.col[t]]) for c in cases]
    order_index = {int(r["id"]): (r["subject_id"], r["order_index"]) for r in db.query(
        "SELECT id, subject_id, order_index FROM topics WHERE id IN %s", (tuple(ref.topics),))}
    ranked["curriculum_order"] = [sorted(c.cands, key=lambda t: (c.snap.practised[c.snap.topics.index(t)],
                                                                 order_index.get(t, (0, 0))[1])) for c in cases]
    ranked["knn_fixed_best"], _ = nested(_configs(adaptive=False))
    for k in FIXED_K:
        ranked[f"knn_fixed_{k}"], _ = nested(_configs(adaptive=False, k=k))
    ablations = {
        "no_stronger_bonus": {"stronger_bonus": 0.0},
        "gain_only": {"gamma": 0.0},
        "next_step_only": {"gamma": 1000.0},
        "no_weak_bonus": {"weak_bonus": 0.0},
    }
    for name, pin in ablations.items():
        ranked[f"ablation_{name}"], _ = nested(_configs(**pin))
    print(f"variants done ({time.time() - t0:.0f}s)")

    results = {name: _metrics(cases, r) for name, r in ranked.items()}
    results["random"] = _random(cases)
    results["knn_adaptive"]["hit_at_1_ci95"] = _ci(cases, knn_ranked, random.Random(SEED))
    results["weakest_first"]["hit_at_1_ci95"] = _ci(cases, ranked["weakest_first"], random.Random(SEED))

    # Robustness: neighbours restricted to snapshots whose week had ended before the target's cut-off
    # (no calendar overlap), on targets with at least KMIN such neighbours, next to the usual neighbours
    # on the same targets. Both use the shipped config, so compare them with each other only.
    past_cases = [Case(ref, i, past_only=True) for i in range(len(snaps))]
    keep = [i for i, c in enumerate(past_cases) if c.n_neighbours >= knn.KMIN]
    results["past_only_check"] = {
        "targets": len(keep),
        "past_only": _metrics([past_cases[i] for i in keep], [_ranked_knn(ref, past_cases[i], shipped) for i in keep]),
        "all_neighbours": _metrics([cases[i] for i in keep], [_ranked_knn(ref, cases[i], shipped) for i in keep]),
    }

    ks = []
    for c in cases:
        ks.append(len(knn.neighbours(c.d, c.order, shipped)))
    report = {
        "trained_at": datetime.now(timezone.utc).isoformat(timespec="seconds"),
        "method": "KNN over learner profiles with an adaptive k (after Tang 2025)",
        "data": {"students": len(users), "snapshots": len(snaps), "source": "synthetic students (sim_labels)",
                 "window_days": profiles.WINDOW_DAYS, "step_days": profiles.STEP_DAYS,
                 "min_answers": profiles.MIN_ANSWERS, "topics": len(ref.topics)},
        "profile": ["per-topic KT knowledge (0-100)", "practised or not, per topic", "overall knowledge",
                    "engagement (14-day share)"],
        "distance_weights": {"knowledge": 1.0, "practised": knn.W_PRACTISED, "overall": knn.W_OVERALL,
                             "engagement": knn.W_ENGAGEMENT},
        "adaptive_k": {"kmin": knn.KMIN, "kmax": knn.KMAX, "tau": shipped.tau,
                       "k_used": {"mean": round(statistics.fmean(ks), 1), "median": statistics.median(ks),
                                  "min": min(ks), "max": max(ks)}},
        "config": shipped.to_dict(),
        "nested_choices": chosen,
        "stronger_band": knn.STRONGER_BAND,
        "bands": {"weak_below": WEAK_BELOW, "strong_from": STRONG_FROM},
        "protocol": "leave-one-student-out neighbours; settings tuned by nested 2-fold CV over students; "
                    f"each snapshot's ground truth is what that student did over the next {profiles.WINDOW_DAYS} days",
        "results": results,
        "in_sample_shipped": in_sample,
        "seconds": round(time.time() - t0, 1),
    }
    REPORT_PATH.parent.mkdir(parents=True, exist_ok=True)
    REPORT_PATH.write_text(json.dumps(report, indent=2))
    print(json.dumps(results, indent=1))
    print(f"wrote {REPORT_PATH} in {time.time() - t0:.0f}s")


if __name__ == "__main__":
    main()
