# Knowledge-tracing validation report

Model under test: the shipped logit knowledge tracer (`app/kt/logit.py`, commit 7845208): lasting
ability + fading practice boost − question difficulty, with fast answers down-weighted.
Data: the 200 synthetic ISE Sem 4 students (seed 42, simulator with forgetting), 18,267 graded
answers on 11 topics, 2026-10-29. Ground truth comes from `sim_labels`.

Reproduce: `cd ml-service; .venv\Scripts\python eval\run_eval.py` (about 10 min; needs
`eval/requirements-eval.txt`). Every number below is in `eval/results.json`.

Every check is **held out**: 5-fold cross-validation split by student (the same folds as
`app.kt.train`). Each held-out answer is predicted from that student's earlier answers, study
sessions and attempt feedback only. Latent recovery uses each student's out-of-fold parameters.

## Verdicts

| # | Check | Verdict | One line |
|---|---|---|---|
| 1 | Predictive | **Pass** | AUC 0.707 ± 0.012, accuracy 0.656. Beats extended BKT in 5/5 folds and classic BKT by +0.05. |
| 2 | Calibration | **Pass** | ECE 0.010, Brier 0.212. Platt scaling is a no-op (slope 0.996), so none was added. |
| 3 | Latent recovery | **Weak** | Spearman 0.59 / Pearson 0.59 overall, 0.72 for high-engagement students, 0.23-0.31 for strong, coaster and disengaged students. |
| 4 | Strong/weak agreement | **Needs work** | 51% band agreement, κ = 0.22 (weighted 0.32). The model labels too few topics "weak". |
| 5 | Per-segment | **Weak** | AUC ranges from 0.57 (coaster) to 0.68 (improving). Predictions are pulled toward the average: +0.13 for struggling students, −0.10 for strong ones. |
| 6 | Forgetting detection | **Weak but real** | The predicted post-gap drop has the right size (slope 1.16) and is significant (p = 0.01) but tiny (0.6 points on average). It adds +0.0014 AUC. |
| 7 | Face validity | **Pass, with caveats** | Practice raises knowledge, it fades and then levels off, and struggling students sit low. The fade completes within about a day, and many topics cluster at 45-60. |
| 8 | Robustness | **Pass** | Cold start is sane (prior 37-48, all unassessed). AUC rises from 0.62 to 0.78 as history grows and beats BKT at every length. Refit and predictions are bit-for-bit deterministic. |

**Fixes applied: none.** The two quick-fix candidates the brief allowed both proved
unnecessary. Calibration is already good (check 2). No hyperparameter is obviously off: the one
boundary hit, `forget_rate` = 3.0/day in fold 2, sits in a flat part of the likelihood (see check 6).
The main weakness, shrinkage toward the average (checks 3-5), needs a model change. It is measured
below as the first future improvement and is not applied.

## 1. Predictive: next-step AUC and accuracy

| Model | AUC (mean ± sd) | Accuracy (mean ± sd) |
|---|---|---|
| **Logit KT (shipped)** | **0.7065 ± 0.0124** | **0.6561 ± 0.0187** |
| Logit KT, forgetting off | 0.7051 ± 0.0125 | 0.6547 ± 0.0189 |
| BKT extended (difficulty, study, forgetting, fast answers) | 0.6995 ± 0.0115 | 0.6525 ± 0.0182 |
| BKT classic | 0.6546 ± 0.0152 | 0.6257 ± 0.0204 |
| Correct rate per topic × difficulty | 0.6052 ± 0.0137 | 0.5970 ± 0.0300 |
| Correct rate per topic | 0.5348 ± 0.0161 | 0.5758 ± 0.0432 |

Per fold (AUC / accuracy):

| Fold | Answers | Logit KT | No forgetting | BKT ext. | BKT | Topic×diff | Topic |
|---|---|---|---|---|---|---|---|
| 1 | 3,219 | 0.694 / 0.632 | 0.691 / 0.626 | 0.685 / 0.625 | 0.633 / 0.595 | 0.610 / 0.544 | 0.526 / 0.503 |
| 2 | 4,188 | 0.723 / 0.683 | 0.719 / 0.676 | 0.713 / 0.673 | 0.670 / 0.651 | 0.608 / 0.617 | 0.519 / 0.609 |
| 3 | 4,061 | 0.699 / 0.656 | 0.697 / 0.655 | 0.691 / 0.652 | 0.645 / 0.621 | 0.616 / 0.617 | 0.552 / 0.597 |
| 4 | 3,512 | 0.701 / 0.648 | 0.701 / 0.651 | 0.700 / 0.649 | 0.663 / 0.628 | 0.581 / 0.590 | 0.525 / 0.571 |
| 5 | 3,287 | 0.716 / 0.662 | 0.717 / 0.666 | 0.708 / 0.664 | 0.662 / 0.633 | 0.611 / 0.617 | 0.552 / 0.599 |

The shipped model beats extended BKT in every fold, by between +0.002 and +0.009. Forgetting helps
in 4 of 5 folds.

## 2. Calibration

| Predictions | Brier | ECE (10 bins) | Log loss | AUC (pooled) |
|---|---|---|---|---|
| **Logit KT** | 0.2119 | **0.0102** | 0.6104 | 0.7086 |
| + Platt (cross-fitted) | 0.2122 | 0.0091 | 0.6111 | 0.7077 |
| + isotonic (cross-fitted) | 0.2127 | 0.0096 | 0.6136 | 0.7049 |
| BKT extended | 0.2146 | 0.0119 | 0.6178 | — |

![Reliability curve](figures/reliability.png)

Platt scaling fitted on all predictions gives slope 0.996 and intercept −0.015, which is the
identity. Both calibrators slightly worsen Brier and log loss when held out, so **no calibration
layer was added**. Every bin with more than 200 answers is within 0.03 of the diagonal. (Each
calibrator was fitted on the other folds' out-of-fold predictions, so the before/after numbers are
held out too.)

Calibration *within* segments is a different matter: see check 5.

## 3. Latent recovery

This compares the model's end-of-timeline knowledge per (student, answered topic), from out-of-fold
parameters, with the simulator's true lasting ability: `topic_ability + trend`, expressed as P(correct
on a medium question). There are 2,118 pairs.

| Set | Pairs | Spearman | Pearson |
|---|---|---|---|
| All | 2,118 | **0.593** | **0.590** |
| All, logit scale | 2,118 | 0.579 | 0.584 |
| Lasting part only (boost excluded) | 2,118 | 0.607 | 0.617 |

| Archetype | Pairs | Spearman | Pearson | Mean true | Mean model |
|---|---|---|---|---|---|
| grinder | 198 | 0.647 | 0.634 | 0.30 | 0.57 |
| improving | 182 | 0.554 | 0.521 | 0.64 | 0.63 |
| struggling | 285 | 0.540 | 0.515 | 0.28 | 0.47 |
| average | 469 | 0.509 | 0.537 | 0.53 | 0.62 |
| declining | 264 | 0.439 | 0.458 | 0.29 | 0.63 |
| disengaged | 218 | 0.314 | 0.343 | 0.43 | 0.46 |
| coaster | 106 | 0.261 | 0.294 | 0.70 | 0.56 |
| strong | 396 | 0.230 | 0.257 | 0.77 | 0.80 |

| Engagement | Pairs | Spearman | Pearson |
|---|---|---|---|
| high (≥ 0.65) | 822 | 0.725 | 0.732 |
| mid | 882 | 0.478 | 0.492 |
| low (< 0.35) | 414 | 0.378 | 0.378 |

![Latent recovery](figures/recovery.png)

- **The ranking is decent where there is evidence and weak where there isn't.** Recovery tracks how
  much a student practises (engagement 0.73 vs 0.38) and how many answers a topic has (check 8).
- **Strong students' low correlation is mostly range restriction.** Their true abilities are bunched
  near the top. Their level is right (0.77 true vs 0.80 model).
- **The level errors matter more.** Grinder, struggling and declining students are overestimated by
  0.19-0.34, and coasters are underestimated by 0.14. For declining students, part of this is by
  construction: the "true" value is their ability at the *end* of the decline, while the model
  averages over all their answers.

## 4. Strong / weak agreement

Both the true and the model knowledge are binned with the app's bands: weak < 50, developing 50-80,
strong ≥ 80.

| True ↓ / Model → | weak | developing | strong |
|---|---|---|---|
| **weak** (1,094) | 471 | 596 | 27 |
| **developing** (752) | 127 | 473 | 152 |
| **strong** (272) | 7 | 135 | 130 |

Agreement is 50.7%, Cohen's κ 0.22 and linearly weighted κ 0.32. Gross errors (weak ↔ strong) are
rare: 34 of 2,118. The big cell is 596 truly-weak topics the model calls "developing". That is the
same shrinkage toward the average as in checks 3 and 5, and it matters for Part C: the "Topics to
strengthen" list will under-report weak topics until it is fixed.

## 5. Per segment

Answer-level AUC within each group, out of fold:

| Archetype | Students | Answers | AUC | BKT ext. AUC | Observed correct | Mean predicted |
|---|---|---|---|---|---|---|
| improving | 17 | 1,985 | 0.679 | 0.674 | 0.549 | 0.554 |
| strong | 36 | 4,896 | 0.677 | 0.668 | 0.799 | **0.701** |
| average | 45 | 3,486 | 0.663 | 0.655 | 0.567 | 0.565 |
| declining | 24 | 2,086 | 0.651 | 0.657 | 0.589 | 0.583 |
| struggling | 26 | 1,951 | 0.649 | 0.643 | 0.334 | **0.469** |
| grinder | 18 | 2,667 | 0.649 | 0.637 | 0.424 | **0.507** |
| disengaged | 23 | 733 | 0.611 | 0.601 | 0.402 | **0.518** |
| coaster | 11 | 463 | 0.574 | 0.572 | 0.605 | 0.580 |

| Engagement | Students | Answers | AUC | Observed | Predicted |
|---|---|---|---|---|---|
| high (≥ 0.65) | 75 | 10,084 | 0.722 | 0.639 | 0.615 |
| mid | 82 | 6,623 | 0.683 | 0.514 | 0.544 |
| low (< 0.35) | 43 | 1,560 | 0.630 | 0.459 | 0.528 |

The two cross-cases:
- **Grinders** (high effort, low ability) get credit they haven't earned: predicted 0.51 vs 0.42 observed.
  Their topic ranking is the best recovered of any group (0.65), because they generate lots of
  evidence. It's the overall level that is too high.
- **Coasters** (able but disengaged) have the lowest AUC (0.57) and recovery (0.26). They average 42
  answers, so the model knows little about them, and their low activity drags their estimate under
  their true level (0.56 vs 0.70).

The logit model beats extended BKT in 7 of 8 archetypes. The exception is declining students
(0.651 vs 0.657).

## 6. Forgetting detection

This covers the first answer of each new sitting (more than 6 hours after the topic's previous
interaction): 934 answers.

| Days since the topic was last practised | Answers | Observed correct | Predicted, with forgetting | Predicted, without |
|---|---|---|---|---|
| 0.25-1 | 115 | 0.713 | 0.631 | 0.635 |
| 1-3 | 215 | 0.544 | 0.555 | 0.569 |
| 3-7 | 192 | 0.615 | 0.519 | 0.528 |
| 7-14 | 207 | 0.527 | 0.542 | 0.544 |
| 14+ | 205 | 0.537 | 0.550 | 0.551 |

![Forgetting](figures/forgetting.png)

- **Does the predicted drop line up with reality?** Regressing the no-forgetting model's residual
  on the drop that forgetting adds gives **slope 1.16**, where 1 means the drop is exactly the right
  size and 0 means no signal. The correlation is r = 0.084 (p = 0.010).
- **Post-gap log loss improves** from 0.6021 to 0.5999.
- **But the effect is small.** The average predicted drop is 0.6 points. The observed accuracy by
  gap is noisy and not monotone, because each bin mixes different students and topics.
- **The fitted shape is not the simulator's.** The model finds a fast, partial fade: per-fold rates
  of 0.9-3.0/day, with 66-77% of a boost kept. The simulator fades the whole practice gain at about
  0.086/day. The fade rate is poorly identified (one fold sits on the 3.0 bound), while the share
  kept is stable. Verdict: **weak but real**, as expected.

## 7. Face validity

For each archetype, the chart shows the student with the median amount of activity, so these are
typical students, not hand-picked ones. Each line is a topic. Faint purple lines mark study
sessions. The red band is weak (< 50) and the green band is strong (≥ 80).

![Strong](figures/trajectory_strong.png)
![Struggling](figures/trajectory_struggling.png)
![Coaster](figures/trajectory_coaster.png)
![Improving](figures/trajectory_improving.png)

- **What reads right:** knowledge jumps when the student practises, fades over the next day and then
  levels off. Struggling students' topics mostly sit in or near the weak band. The coaster has few,
  flat lines because there is little evidence.
- **What doesn't:** the fade finishes within about a day, so a week-long gap looks the same as a
  two-day one. And because of the shrinkage, many topics cluster at 45-60 whatever the student's
  true level.

## 8. Robustness

**Cold start.** A student with no history gets each topic's population level, 37-48 depending on
the topic, and every topic is marked "unassessed". The two real students in the DB (ids 93 and 94,
0 answers each) go through the same code path without errors.

**Few answers.** Here is answer-level AUC by how many answers the student had already given:

| Answers before | Answers scored | AUC | Accuracy | BKT AUC |
|---|---|---|---|---|
| 0-9 | 1,990 | 0.621 | 0.598 | 0.567 |
| 10-24 | 2,935 | 0.632 | 0.588 | 0.585 |
| 25-49 | 4,331 | 0.701 | 0.658 | 0.646 |
| 50-99 | 5,892 | 0.722 | 0.674 | 0.664 |
| 100+ | 3,119 | 0.778 | 0.729 | 0.722 |

Latent recovery by answers on the topic: 1-5 answers 0.23 (595 pairs), 6-15 answers 0.64 (1,259),
16+ answers 0.79 (264). The model degrades gracefully with less data and beats BKT at every
history length, but estimates from fewer than about 6 answers on a topic should be shown as
tentative.

**Determinism.** Refitting fold 1 from scratch reproduces every parameter exactly (max difference
0.0), and re-running predictions gives identical output. L-BFGS-B from a fixed start, plus a
seeded fold split, makes the whole pipeline deterministic.

## Future improvements

1. **Student-wide ability, shared across topics (recommended next).** Each topic's ability
   currently starts at 0, so every new topic starts at the population average. That is the
   shrinkage behind checks 3-5. I tested the fix with the same 5-fold protocol, outside the shipped
   code: one extra student-level Elo term (2 parameters, about 20 lines).
   - AUC rises from **0.707 to 0.736 ± 0.015**, better in every fold, and accuracy from 0.656 to 0.683.
   - Per-segment bias mostly disappears: struggling 0.38 predicted vs 0.33 observed (was 0.47),
     grinder 0.44 vs 0.42 (was 0.51), coaster 0.61 vs 0.61.
   - The forgetting fit becomes more stable: rate 0.5-1.1/day, about 50% kept.

   This is not applied, because it is a model change rather than a quick fix. It is ready to apply
   with a retrain and a re-run of this suite.
2. **Stronger forget-signal data.** Even with forgetting in the simulator, it moves the answers by
   only slightly: under 1% of log-likelihood, even scored with the simulator's own true model. Options:
   - more spaced retests without restudying, a longer timeline and more students;
   - or a weakly-informative prior on the fade rate, so it stops sliding to the bound.
   Real usage data will settle it.
3. **Hierarchical / Bayesian fit.** Partial pooling across students and topics, with credible
   intervals on each knowledge estimate. This would make few-answer estimates honest (show "≈ 45 ±
   15") and would steady the poorly-identified fade rate.
4. **Multi-skill and prerequisite structure.** Share evidence between related topics (for example
   SQL → Normalization) and across the two subjects. Item 1 is the simplest version of this.
5. **Richer question features.** Per-question difficulty (IRT-style, from the answer data instead of
   the easy/medium/hard tag) and per-type guessing floors (MCQ about 25%, fill-in about 2%).
6. **Deep KT (DKT, SAKT, LPKT proper).** A worthwhile benchmark once there are thousands of
   students. With 200 synthetic students, a neural model would mostly learn the simulator.
7. **Band thresholds checked against the truth.** After item 1, re-run check 4. If weak topics are
   still under-reported, tune the "Topics to strengthen" cut-off on held-out data rather than reusing
   the 50/80 mastery bands.
8. **Analytic gradients.** Fits currently use finite differences (30-120 s each, about 10 minutes
   for this suite). Closed-form gradients would make retraining near-instant.
