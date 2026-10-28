# Knowledge-tracing validation report

Model under test: the shipped logit knowledge tracer (`app/kt/logit.py`):
student-wide ability + per-topic ability + fading practice boost − question difficulty, with fast
answers down-weighted. Data: the 200 synthetic ISE Sem 4 students (seed 42, simulator with
forgetting), 18,267 graded answers on 11 topics, 2026-10-29. Ground truth comes from `sim_labels`.

Reproduce: `cd ml-service; .venv\Scripts\python eval\run_eval.py` (about 12 min; needs
`eval/requirements-eval.txt`). Add `--cached` to re-analyse without refitting. Every number below
is in `eval/results.json`. The first run, before the student-wide ability, is kept in
`eval/results_before_student_ability.json`.

Every check is **held out**: 5-fold cross-validation split by student (the same folds as
`app.kt.train`). Each held-out answer is predicted from that student's earlier answers, study
sessions and attempt feedback only. Latent recovery and the cut-off tuning use each student's
out-of-fold parameters and cut-off.

## What changed since the first run

1. **Student-wide ability (Future improvement #1, applied).** In the first run every topic started
   at the population average, so estimates were pulled toward the middle and weak topics were
   under-reported. One ability per student, shared by all topics and updated by an Elo step
   (2 parameters: `ks`, `kcs`), now carries what each answer says about the student into every topic.
2. **Weak cut-off tuned on held-out data (#7, applied).** Even after the change above, the model
   missed 30% of truly weak topics at the mastery cut-off of 50 (check 4). The KT dashboard's
   "weak" band, which feeds "Topics to strengthen", now starts below **62**. Each fold chose its
   cut-off on the other folds (0.60-0.63), and 0.62 is the choice on all data. Strong stays at 80.
   The constant is `WEAK_BELOW` in `app/kt/api.py`.

## Verdicts

| # | Check | Before | Now | One line (now) |
|---|---|---|---|---|
| 1 | Predictive | Pass | **Pass** | AUC **0.736** ± 0.015, accuracy **0.682**. Better than the previous model in 5/5 folds (+0.030) and extended BKT by +0.037. |
| 2 | Calibration | Pass | **Pass** | ECE 0.008, Brier 0.203. Platt is a no-op, so no calibrator was added. |
| 3 | Latent recovery | Weak | **Pass** | Spearman 0.70 / Pearson 0.71 (was 0.59), 0.82 for high-engagement students. Level bias down sharply. |
| 4 | Strong/weak agreement | Needs work | **Weak → fixed for weak topics** | κ 0.22 → 0.42. Weak recall 43% → 70%, and **89%** with the tuned cut-off of 62. |
| 5 | Per-segment | Weak | **Pass, with caveats** | AUC up in every archetype (0.60-0.70). Bias at most +0.06. Coasters are still the weakest group. |
| 6 | Forgetting detection | Weak but real | **Weak** | Right direction (slope 0.78) but no longer significant (p = 0.08). +0.0016 AUC, 5/5 folds. |
| 7 | Face validity | Pass, with caveats | **Pass** | Topics now move together with the student's level. Practice still lifts a topic, which fades and levels off. |
| 8 | Robustness | Pass | **Pass** | Cold start 37-48, all unassessed. AUC 0.67 → 0.79 with history and better than BKT throughout. Fully deterministic. |

## 1. Predictive: next-step AUC and accuracy

| Model | AUC (mean ± sd) | Accuracy (mean ± sd) |
|---|---|---|
| **Logit KT, shipped (student-wide + per-topic ability)** | **0.7364 ± 0.0151** | **0.6823 ± 0.0159** |
| Same, forgetting off | 0.7348 ± 0.0150 | 0.6803 ± 0.0165 |
| Previous version (per-topic ability only) | 0.7065 ± 0.0124 | 0.6561 ± 0.0187 |
| BKT extended (difficulty, study, forgetting, fast answers) | 0.6995 ± 0.0115 | 0.6525 ± 0.0182 |
| BKT classic | 0.6546 ± 0.0152 | 0.6257 ± 0.0204 |
| Correct rate per topic × difficulty | 0.6052 ± 0.0137 | 0.5970 ± 0.0318 |
| Correct rate per topic | 0.5348 ± 0.0161 | 0.5758 ± 0.0432 |

Per fold (AUC / accuracy):

| Fold | Answers | Shipped | No forgetting | Previous | BKT ext. | BKT | Topic×diff | Topic |
|---|---|---|---|---|---|---|---|---|
| 1 | 3,219 | 0.727 / 0.665 | 0.725 / 0.661 | 0.694 / 0.632 | 0.685 / 0.625 | 0.633 / 0.595 | 0.610 / 0.544 | 0.526 / 0.503 |
| 2 | 4,188 | 0.752 / 0.703 | 0.748 / 0.701 | 0.723 / 0.683 | 0.713 / 0.673 | 0.670 / 0.651 | 0.608 / 0.617 | 0.519 / 0.609 |
| 3 | 4,061 | 0.716 / 0.669 | 0.714 / 0.666 | 0.699 / 0.656 | 0.691 / 0.652 | 0.645 / 0.621 | 0.616 / 0.617 | 0.552 / 0.597 |
| 4 | 3,512 | 0.739 / 0.683 | 0.739 / 0.686 | 0.701 / 0.648 | 0.700 / 0.649 | 0.663 / 0.628 | 0.581 / 0.590 | 0.525 / 0.571 |
| 5 | 3,287 | 0.748 / 0.691 | 0.748 / 0.687 | 0.716 / 0.662 | 0.708 / 0.663 | 0.662 / 0.633 | 0.611 / 0.617 | 0.552 / 0.599 |

The student-wide ability is worth +0.017 to +0.038 AUC per fold. Fitted on all students: step
`ks` = 0.41, shrinking with `kcs` = 0.041 per answer (the per-topic step is `k0` = 0.17).

## 2. Calibration

| Predictions | Brier | ECE (10 bins) | Log loss | AUC (pooled) |
|---|---|---|---|---|
| **Logit KT (shipped)** | **0.2028** | **0.0084** | **0.5903** | 0.7387 |
| + Platt (cross-fitted) | 0.2029 | 0.0077 | 0.5905 | 0.7384 |
| + isotonic (cross-fitted) | 0.2033 | 0.0045 | 0.5930 | 0.7367 |
| BKT extended | 0.2146 | 0.0119 | 0.6178 | — |
| *Previous version* | *0.2119* | *0.0102* | *0.6104* | *0.7086* |

![Reliability curve](figures/reliability.png)

Platt scaling fitted on all predictions gives slope 0.961 and intercept 0.003, which is close to
the identity. When held out, both calibrators leave Brier and log loss the same or worse, so **no
calibration layer was added**. Every bin with more than 500 answers is within 0.03 of the diagonal.
The calibrators were cross-fitted, so the before/after numbers are held out too.

## 3. Latent recovery

This compares the model's end-of-timeline knowledge per (student, answered topic), from out-of-fold
parameters, with the simulator's true lasting ability: `topic_ability + trend`, expressed as
P(correct on a medium question). There are 2,118 pairs.

| Set | Spearman | Pearson | *Before (Spearman / Pearson)* |
|---|---|---|---|
| All | **0.701** | **0.709** | *0.593 / 0.590* |
| All, logit scale | 0.692 | 0.702 | *0.579 / 0.584* |
| Lasting part only (boost excluded) | 0.755 | 0.765 | *0.607 / 0.617* |

| Archetype | Pairs | Spearman | Pearson | Mean true | Mean model | *Mean model before* |
|---|---|---|---|---|---|---|
| struggling | 285 | 0.629 | 0.611 | 0.28 | 0.31 | *0.47* |
| average | 469 | 0.601 | 0.627 | 0.53 | 0.55 | *0.62* |
| improving | 182 | 0.558 | 0.518 | 0.64 | 0.58 | *0.63* |
| grinder | 198 | 0.551 | 0.519 | 0.30 | 0.42 | *0.57* |
| declining | 264 | 0.512 | 0.518 | 0.29 | 0.54 | *0.63* |
| disengaged | 218 | 0.434 | 0.421 | 0.43 | 0.35 | *0.46* |
| strong | 396 | 0.424 | 0.413 | 0.77 | 0.80 | *0.80* |
| coaster | 106 | 0.418 | 0.432 | 0.70 | 0.53 | *0.56* |

| Engagement | Pairs | Spearman | Pearson | *Before (Spearman)* |
|---|---|---|---|---|
| high (≥ 0.65) | 822 | 0.820 | 0.823 | *0.725* |
| mid | 882 | 0.633 | 0.644 | *0.478* |
| low (< 0.35) | 414 | 0.526 | 0.506 | *0.378* |

![Latent recovery](figures/recovery.png)

- **Recovery improves in every archetype and engagement band.** The largest level errors are gone:
  struggling students are overestimated by +0.03 instead of +0.19, average students by +0.02
  instead of +0.09.
- **Two groups remain off.** Declining students are still overestimated (0.54 vs 0.29), partly by
  construction: the "true" value is their ability at the *end* of the decline, while the model also
  weighs their stronger early answers. Coasters are underestimated (0.53 vs 0.70) because they give
  the model little evidence (about 42 answers each).

## 4. Strong / weak agreement

The true bands use the app's mastery cut-offs: weak < 50, developing 50-80, strong ≥ 80.

**Before** (previous model, model bands 50/80):

| True ↓ / Model → | weak | developing | strong |
|---|---|---|---|
| **weak** (1,094) | 471 | 596 | 27 |
| **developing** (752) | 127 | 473 | 152 |
| **strong** (272) | 7 | 135 | 130 |

Agreement 50.7%, κ 0.22 (weighted 0.32). Weak recall 43%.

**After the student-wide ability** (model bands 50/80):

| True ↓ / Model → | weak | developing | strong |
|---|---|---|---|
| **weak** (1,094) | 764 | 324 | 6 |
| **developing** (752) | 186 | 482 | 84 |
| **strong** (272) | 10 | 128 | 134 |

Agreement 65.2%, κ 0.42 (weighted 0.50). Weak recall 70%, precision 80%.

**Shipped: student-wide ability + tuned weak cut-off** (each fold's held-out cut-off of 0.60-0.63; strong 80):

| True ↓ / Model → | weak | developing | strong |
|---|---|---|---|
| **weak** (1,094) | **978** | 110 | 6 |
| **developing** (752) | 373 | 295 | 84 |
| **strong** (272) | 30 | 108 | 134 |

Agreement 66.4%, κ 0.40 (weighted 0.50). **Weak recall 89%**, precision 71%, F1 0.79 (0.74 at
the 50 cut-off).

The tuned cut-off trades missed weak topics for extra flags. It flags 1,381 topics as weak against
1,094 truly weak, and most of the extra flags are truly "developing" topics (373). For "Topics to
strengthen" that is the right trade, because suggesting practice on a developing topic costs little.
κ stays about the same (0.42 → 0.40). Gross errors (weak ↔ strong) are 36 of 2,118.

## 5. Per segment

Answer-level AUC within each group, out of fold:

| Archetype | Students | Answers | AUC | *AUC before* | BKT ext. AUC | Observed correct | Mean predicted | *Predicted before* |
|---|---|---|---|---|---|---|---|---|
| improving | 17 | 1,985 | 0.696 | *0.679* | 0.674 | 0.549 | 0.512 | *0.554* |
| strong | 36 | 4,896 | 0.690 | *0.677* | 0.668 | 0.799 | 0.767 | *0.701* |
| declining | 24 | 2,086 | 0.677 | *0.651* | 0.657 | 0.589 | 0.623 | *0.583* |
| average | 45 | 3,486 | 0.671 | *0.663* | 0.655 | 0.567 | 0.566 | *0.565* |
| grinder | 18 | 2,667 | 0.666 | *0.649* | 0.637 | 0.424 | 0.442 | *0.507* |
| struggling | 26 | 1,951 | 0.664 | *0.649* | 0.643 | 0.334 | 0.383 | *0.469* |
| disengaged | 23 | 733 | 0.625 | *0.611* | 0.601 | 0.402 | 0.465 | *0.518* |
| coaster | 11 | 463 | 0.597 | *0.574* | 0.572 | 0.605 | 0.605 | *0.580* |

| Engagement | Students | Answers | AUC | *AUC before* | Observed | Predicted |
|---|---|---|---|---|---|---|
| high (≥ 0.65) | 75 | 10,084 | 0.753 | *0.722* | 0.639 | 0.625 |
| mid | 82 | 6,623 | 0.710 | *0.683* | 0.514 | 0.530 |
| low (< 0.35) | 43 | 1,560 | 0.660 | *0.630* | 0.459 | 0.498 |

The two cross-cases:
- **Grinders** (high effort, low ability) are no longer credited for effort: predicted 0.44 vs 0.42
  observed (was 0.51).
- **Coasters** (able but disengaged) are now level-correct at the answer level (0.605 vs 0.605). They
  are still the lowest-AUC group (0.60) and the worst-recovered (check 3), because there are only
  about 42 answers per student to learn from.

The largest remaining bias is disengaged students, at +0.06. The model beats extended BKT in every
archetype.

## 6. Forgetting detection

This covers the first answer of each new sitting (more than 6 hours after the topic's previous
interaction): 934 answers.

| Days since the topic was last practised | Answers | Observed correct | Predicted, with forgetting | Predicted, without |
|---|---|---|---|---|
| 0.25-1 | 115 | 0.713 | 0.650 | 0.654 |
| 1-3 | 215 | 0.544 | 0.554 | 0.575 |
| 3-7 | 192 | 0.615 | 0.521 | 0.547 |
| 7-14 | 207 | 0.527 | 0.553 | 0.575 |
| 14+ | 205 | 0.537 | 0.520 | 0.541 |

![Forgetting](figures/forgetting.png)

- **Size and direction:** the predicted drop now averages 2.1 points (was 0.6). Regressing the
  no-forgetting model's residual on that drop gives **slope 0.78**, where 1 means exactly right.
- **Not significant:** r = 0.057, p = 0.08. Post-gap log loss is the same with and without
  forgetting (0.5765).
- **Overall:** forgetting adds +0.0016 AUC and wins all 5 folds, by margins of 0.0004-0.0034.
- **Fitted shape:** the fade is steadier than before. Per-fold rates are 0.51-1.13/day (was
  0.9-3.0) with 45-60% of a boost kept, and the half-life on all data is 0.93 days. That is still
  faster and more partial than the simulator's 0.086/day full fade.

Verdict: **weak**. The model learns forgetting in the right direction, but there is too little
post-gap evidence in this data to pin it down. See future enhancement 1.

## 7. Face validity

For each archetype, the chart shows the student with the median amount of activity, so these are
typical students, not hand-picked ones. Each line is a topic. Faint purple lines mark study
sessions. The red band is the dashboard's weak band (< 62) and the green band is strong (≥ 80).

![Strong](figures/trajectory_strong.png)
![Struggling](figures/trajectory_struggling.png)
![Coaster](figures/trajectory_coaster.png)
![Improving](figures/trajectory_improving.png)

- **Topics now move together.** An answer on one topic shifts the student's general level, so a
  struggling student's whole set of topics sits in the weak band, and a strong student's sits high.
- **The topic-specific lines still behave as before:** practice lifts a topic, and the lift fades
  over about a day and then levels off.
- **Caveat:** after a wrong-answer streak every topic steps down together, even untouched ones. That
  is the intended effect of a shared ability, but on the dashboard it should be explained as "your
  overall level", not as forgetting.

## 8. Robustness

**Cold start.** A student with no history gets each topic's population level, 37-48 depending on
the topic, and every topic is marked "unassessed". The two real students in the DB (ids 93 and 94,
0 answers each) go through the same code path without errors.

**Few answers.** Here is answer-level AUC by how many answers the student had already given:

| Answers before | Answers scored | AUC | *AUC before* | Accuracy | BKT AUC |
|---|---|---|---|---|---|
| 0-9 | 1,990 | 0.669 | *0.621* | 0.624 | 0.567 |
| 10-24 | 2,935 | 0.718 | *0.632* | 0.660 | 0.585 |
| 25-49 | 4,331 | 0.725 | *0.701* | 0.682 | 0.646 |
| 50-99 | 5,892 | 0.745 | *0.722* | 0.688 | 0.664 |
| 100+ | 3,119 | 0.786 | *0.778* | 0.734 | 0.722 |

The biggest gain is early: by 10-24 answers the model already reaches 0.72, because evidence from
any topic now counts.

Latent recovery by answers on the topic: 1-5 answers **0.49** (was 0.23, 595 pairs), 6-15 answers
0.76 (was 0.64), 16+ answers 0.82 (was 0.79).

**Determinism.** Refitting fold 1 from scratch reproduces every parameter exactly (max difference
0.0), and re-running predictions gives identical output.

## Future enhancements (not built)

1. **Stronger forget-signal data.** Forgetting is the weakest check (6). Options:
   - more spaced retests without restudying, a longer timeline and more students;
   - or a weakly-informative prior on the fade rate.
   Real usage data will settle it.
2. **Hierarchical / Bayesian fit.** Partial pooling across students and topics, with credible
   intervals on each knowledge estimate. This would make few-answer estimates honest (show "≈ 45 ±
   15"), help coasters and disengaged students, and steady the fade rate.
3. **Multi-skill and prerequisite structure beyond the student-wide ability.** Subject-level
   abilities (DBMS vs AI, which the simulator has) and prerequisite links between topics (SQL →
   Normalization).
4. **Richer question features.** Per-question difficulty (IRT-style, from the answer data instead of
   the easy/medium/hard tag) and per-type guessing floors (MCQ about 25%, fill-in about 2%).
5. **Deep KT (DKT, SAKT, LPKT proper).** A worthwhile benchmark once there are thousands of real
   students. With 200 synthetic students, a neural model would mostly learn the simulator.
6. **Analytic gradients.** Fits currently use finite differences (15-120 s each, about 12 minutes
   for this suite). Closed-form gradients would make retraining near-instant.
