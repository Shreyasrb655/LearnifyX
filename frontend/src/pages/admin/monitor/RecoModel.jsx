import { CheckCircle2, Info, Route } from 'lucide-react';
import { Panel } from '../../../components/admin/monitor/MonitorUI';
import StackTable from '../../../components/common/StackTable.jsx';

// Models page block for the KNN learning-path recommender (#14).
// Everything shown comes from the held-out evaluation (GET /api/ml/reco/metrics).

const ROWS = [
  { key: 'knn_adaptive', name: 'KNN, adaptive k (in use)', note: 'Similar learners, what they improved in next' },
  { key: 'knn_fixed_best', name: 'KNN, best fixed k', note: 'Same, k chosen from 5 / 10 / 20 / 40 by the same tuning' },
  { key: 'ablation_gain_only', name: 'KNN, gain only', note: 'Ablation: ignore what neighbours turned to next' },
  { key: 'ablation_next_step_only', name: 'KNN, next step only', note: "Ablation: ignore neighbours' knowledge gains" },
  { key: 'ablation_no_stronger_bonus', name: 'KNN, no stronger-learner weight', note: 'Ablation: slightly stronger neighbours count the same' },
  { key: 'weakest_first', name: 'Weakest topic first', note: "The diagnostic roadmap's rule, on KT knowledge" },
  { key: 'popular_next', name: 'Most popular next topic', note: 'What learners overall turned to next most often' },
  { key: 'curriculum_order', name: 'Curriculum order', note: 'Next unpractised topic in syllabus order' },
  { key: 'random', name: 'Random', note: 'Expected value over the candidate topics' },
];

const f3 = (v) => (v === null || v === undefined ? '—' : v.toFixed(3));
const pct = (v) => (v === null || v === undefined ? '—' : `${(100 * v).toFixed(1)}%`);
const overlap = (a, b) => !a || !b || (a[0] <= b[1] && b[0] <= a[1]);

function limitations(m) {
  const r = m.results;
  const past = r.past_only_check;
  return [
    `The ground truth is what synthetic students did next, and the simulator picks their next topic by fixed rules (often a retake of their weakest tested topic, otherwise a fresh topic in a random subject). A hit means the recommender matched that behaviour, not that the topic was the best one to study, so these numbers say nothing about learning benefit.`,
    `Much of the next choice is random by design, so even a perfect model could not score near 100%. The meaningful part is the margin over weakest-first (${pct(r.weakest_first.hit_at_1)}); ${overlap(r.knn_adaptive.hit_at_1_ci95, r.weakest_first.hit_at_1_ci95) ? 'their 95% intervals overlap, so it is not established' : 'their 95% intervals do not overlap'}. At hit@3 and precision@3 the two are about level.`,
    `Adaptive k vs the best fixed k: ${f3(r.knn_adaptive.hit_at_1)} vs ${f3(r.knn_fixed_best?.hit_at_1)} hit@1. A small edge on ${m.data.students} learners, likely within noise; its practical value is not having to hand-pick k.`,
    m.config.stronger_bonus === 0
      ? 'Extra weight for slightly stronger neighbours did not help on held-out students, so tuning switched it off (1×). The "slightly stronger" count is still shown per student.'
      : null,
    past ? `Neighbours may come from the same calendar weeks as the target. Restricted to neighbours whose week had already ended (${past.targets} targets), hit@1 is ${f3(past.past_only.hit_at_1)} vs ${f3(past.all_neighbours.hit_at_1)} with all neighbours: some of the signal depends on having many neighbours.` : null,
    'Knowledge gains come from the KT model, which was trained on the same synthetic students, so they are estimates, not measured learning.',
    'Students with fewer than ' + m.data.min_answers + ' answers have no learner profile and get the diagnostic roadmap from their evaluation instead.',
  ].filter(Boolean);
}

export function RecoModelPanel({ m }) {
  const r = m.results;
  const best = r.knn_adaptive.hit_at_1;
  const ak = m.adaptive_k;
  return (
    <Panel
      title={<span className="inline-flex items-center gap-2"><Route className="w-5 h-5 text-emerald-500" /> Path recommendations (#14)</span>}
      subtitle={`Evaluated ${new Date(m.trained_at).toLocaleString()} on ${m.data.students} synthetic students · ${m.data.snapshots.toLocaleString()} snapshots · ${m.data.topics} topics`}
    >
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="rounded-xl bg-gradient-to-br from-emerald-600 to-cyan-600 p-5 text-white">
          <p className="text-sm font-medium text-white/80">Held-out hit@1</p>
          <p className="text-4xl font-extrabold tabular-nums mt-1">{pct(best)}</p>
          <p className="text-xs text-white/80 mt-1">
            95% CI {pct(r.knn_adaptive.hit_at_1_ci95?.[0])}–{pct(r.knn_adaptive.hit_at_1_ci95?.[1])} · weakest-first {pct(r.weakest_first.hit_at_1)} · random {pct(r.random.hit_at_1)}
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 dark:border-slate-700 p-5">
          <p className="text-sm font-medium text-slate-500 dark:text-slate-400">Hit@3 · precision@3</p>
          <p className="text-4xl font-extrabold tabular-nums mt-1 text-slate-900 dark:text-white">{pct(r.knn_adaptive.hit_at_3)}</p>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            precision@3 {pct(r.knn_adaptive.precision_at_3)} · {r.knn_adaptive.n_next} next-step targets
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 dark:border-slate-700 p-5 text-sm text-slate-600 dark:text-slate-300">
          <p className="font-semibold text-slate-900 dark:text-white mb-1">How it was measured</p>
          <p className="text-xs leading-relaxed">
            Every student is a target in turn, at a snapshot every {m.data.step_days} days. Neighbours come only from other
            students. Hit@1: the top pick is the topic the student practised next and improved on (within {m.data.window_days} days).
            Settings tuned by nested 2-fold cross-validation over students.
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 mt-6">
        <div className="rounded-xl border border-slate-200 dark:border-slate-700 p-5">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-white">Method</h3>
          <ul className="mt-2 space-y-1.5 text-sm text-slate-600 dark:text-slate-300 list-disc pl-5">
            <li>Learner profile: {m.profile.join(', ')}.</li>
            <li>Distance to other learners' past snapshots, weighted Euclidean (practised ×{m.distance_weights.practised}, overall ×{m.distance_weights.overall}, engagement ×{m.distance_weights.engagement}).</li>
            <li>One snapshot per learner, so k neighbours are k different learners. Neighbours up to {m.stronger_band} points ahead overall can get extra weight (tuned: {1 + m.config.stronger_bonus}×).</li>
            <li>Candidates are the student's not-yet-strong topics, ranked by the knowledge gain neighbours made on each over their next week, plus how often they turned to it next.</li>
          </ul>
        </div>
        <div className="rounded-xl border border-slate-200 dark:border-slate-700 p-5">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-white">Adaptive k</h3>
          <p className="mt-2 text-sm text-slate-600 dark:text-slate-300">
            k = every snapshot within <strong className="tabular-nums">{(1 + ak.tau).toFixed(2)}×</strong> the distance to the {ak.kmin}th nearest,
            clamped to {ak.kmin}–{ak.kmax}. Dense regions use more neighbours, unusual learners fewer.
          </p>
          <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">
            k used: median {ak.k_used.median}, mean {ak.k_used.mean}, range {ak.k_used.min}–{ak.k_used.max}. Tuned tau = {ak.tau}.
          </p>
        </div>
      </div>

      <h3 className="mt-6 mb-2 text-sm font-semibold text-slate-900 dark:text-white">Compared on the same snapshots</h3>
      <StackTable className="overflow-x-auto -mx-5 sm:-mx-6">
        <table className="w-full text-sm text-left">
          <thead>
            <tr className="border-y border-slate-200 dark:border-slate-700 text-xs uppercase tracking-wide text-slate-500 dark:text-slate-400">
              <th className="px-4 pl-5 sm:pl-6 py-2 font-semibold">Method</th>
              <th className="px-4 py-2 font-semibold text-right">Hit@1</th>
              <th className="px-4 py-2 font-semibold text-right">Hit@3</th>
              <th className="px-4 pr-5 sm:pr-6 py-2 font-semibold text-right">Precision@3</th>
            </tr>
          </thead>
          <tbody>
            {ROWS.filter((row) => r[row.key]).map((row) => {
              const v = r[row.key];
              const shipped = row.key === 'knn_adaptive';
              return (
                <tr key={row.key} className={`border-b border-slate-100 dark:border-slate-700/60 ${shipped ? 'bg-emerald-50/60 dark:bg-emerald-500/10' : ''}`}>
                  <td className="px-4 pl-5 sm:pl-6 py-2.5">
                    <p className="font-medium text-slate-900 dark:text-white flex items-center gap-1.5">
                      {shipped && <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />}{row.name}
                    </p>
                    <p className="text-xs text-slate-500 dark:text-slate-400">{row.note}</p>
                  </td>
                  <td className="px-4 py-2.5 text-right tabular-nums font-semibold text-slate-900 dark:text-white">{f3(v.hit_at_1)}</td>
                  <td className="px-4 py-2.5 text-right tabular-nums text-slate-700 dark:text-slate-200">{f3(v.hit_at_3)}</td>
                  <td className="px-4 pr-5 sm:pr-6 py-2.5 text-right tabular-nums text-slate-700 dark:text-slate-200">{f3(v.precision_at_3)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </StackTable>
      <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">Every KNN row is tuned by the same nested cross-validation, so no row saw its test students.</p>

      <div className="mt-6 rounded-xl bg-amber-50 dark:bg-amber-500/10 border border-amber-200 dark:border-amber-500/30 p-5">
        <h3 className="text-sm font-semibold text-amber-900 dark:text-amber-200 flex items-center gap-2"><Info className="w-4 h-4" /> Limits of validating on synthetic data</h3>
        <ul className="mt-2 space-y-1.5 text-sm text-amber-900/90 dark:text-amber-100/90 list-disc pl-5">
          {limitations(m).map((l) => <li key={l}>{l}</li>)}
        </ul>
        <p className="mt-3 text-xs text-amber-800/80 dark:text-amber-200/70">Re-run: cd ml-service; .venv\Scripts\python -m app.reco.evaluate</p>
      </div>
    </Panel>
  );
}
