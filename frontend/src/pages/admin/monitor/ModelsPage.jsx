import { useCallback } from 'react';
import { Brain, CheckCircle2, Info } from 'lucide-react';
import { knowledgeService } from '../../../services/knowledgeService';
import { Loading, MonitorError, Panel } from '../../../components/admin/monitor/MonitorUI';
import { useLoad } from '../../../hooks/useLoad';
import { AtRiskModelPanel, FeatureSelectionPanel } from './RiskModels';
import { RecoModelPanel } from './RecoModel';
import StackTable from '../../../components/common/StackTable.jsx';

// Rows of the comparison table, in display order; keys match the training report's variants.
const VARIANTS = [
  { key: 'logit', name: 'Knowledge tracing (in use)', note: 'Student-wide + per-topic ability, fading practice boost, difficulty, fast-answer weighting' },
  { key: 'logit_no_forgetting', name: 'Same, without forgetting', note: 'Ablation: practice boost never fades' },
  { key: 'logit_per_topic_only', name: 'Same, per-topic ability only', note: 'Previous version, no student-wide ability' },
  { key: 'bkt_extended', name: 'BKT, extended', note: 'Bayesian Knowledge Tracing + difficulty, study, forgetting, fast answers' },
  { key: 'bkt', name: 'BKT, classic', note: 'Per-topic prior, one learn / slip / guess' },
  { key: 'topic_difficulty_rate', name: 'Topic × difficulty correct rate', note: 'No tracing: average for that topic and difficulty' },
  { key: 'topic_rate', name: 'Topic correct rate', note: 'No tracing: average for that topic' },
];

// From the held-out validation suite (ml-service/eval/REPORT.md). Kept as text: they come from a
// separate evaluation run, not from the live model file.
const LIMITATIONS = [
  'Forgetting is weak in this data. It points the right way and helps in all 5 folds, but adds only +0.002 AUC and its post-gap effect is not significant (p = 0.08). Treat fades on the chart as approximate.',
  'Coasters and other low-data students are less certain: AUC 0.60 for coasters, and estimates from 1-5 answers on a topic agree with the true level only moderately (Spearman 0.49, vs 0.82 with 16+ answers).',
  'Declining students are overestimated: the model still weighs their stronger early answers.',
  'The weak band (below 62) was tuned to catch weak topics: it finds 89% of truly weak ones, at the cost of also flagging some developing topics.',
  'Trained and validated on 200 synthetic students; real-student behaviour may differ, so re-check once real usage data exists.',
];

const pct = (v) => (v === null || v === undefined ? '—' : v.toFixed(3));

export default function ModelsPage() {
  // KT metrics are required; the at-risk and recommender reports are best-effort (they may not be built yet).
  const load = useCallback(async () => {
    const [kt, risk, reco] = await Promise.all([
      knowledgeService.metrics(),
      knowledgeService.riskMetrics().catch((err) => ({ error: err.response?.data?.message || 'The at-risk report is unavailable.' })),
      knowledgeService.recoMetrics().catch((err) => ({ error: err.response?.data?.message || 'The recommender report is unavailable.' })),
    ]);
    return { kt, risk, reco };
  }, []);
  const { data, error, reload } = useLoad(load);

  if (error) return <MonitorError message={error.response?.data?.message || 'Failed to load model metrics.'} onRetry={reload} />;
  if (!data) return <Loading label="model metrics" />;
  const { kt: m, risk, reco } = data;

  const ev = m.evaluation;
  const v = ev.variants;
  const forgetGain = v.logit && v.logit_no_forgetting ? v.logit.auc - v.logit_no_forgetting.auc : null;
  const best = v.logit?.auc;

  return (
    <div className="space-y-6">
      <Panel
        title={<span className="inline-flex items-center gap-2"><Brain className="w-5 h-5 text-violet-500" /> Knowledge tracing (#6)</span>}
        subtitle={`Trained ${new Date(m.trained_at).toLocaleString()} on ${m.data.students} ${m.data.source.startsWith('synthetic') ? 'synthetic ' : ''}students · ${m.data.answers.toLocaleString()} answers · ${m.data.topics} topics`}
      >
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div className="rounded-xl bg-gradient-to-br from-brand-600 to-violet-600 p-5 text-white">
            <p className="text-sm font-medium text-white/80">Held-out AUC</p>
            <p className="text-4xl font-extrabold tabular-nums mt-1">{pct(ev.metrics.auc)}</p>
            <p className="text-xs text-white/80 mt-1">± {ev.metrics.auc_sd.toFixed(3)} across 5 folds</p>
          </div>
          <div className="rounded-xl border border-slate-200 dark:border-slate-700 p-5">
            <p className="text-sm font-medium text-slate-500 dark:text-slate-400">Held-out accuracy</p>
            <p className="text-4xl font-extrabold tabular-nums mt-1 text-slate-900 dark:text-white">{pct(ev.metrics.accuracy)}</p>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">± {ev.metrics.accuracy_sd.toFixed(3)} · threshold 0.5</p>
          </div>
          <div className="rounded-xl border border-slate-200 dark:border-slate-700 p-5 text-sm text-slate-600 dark:text-slate-300">
            <p className="font-semibold text-slate-900 dark:text-white mb-1">How it was measured</p>
            <p className="text-xs leading-relaxed">{ev.protocol}.</p>
          </div>
        </div>

        <h3 className="mt-6 mb-2 text-sm font-semibold text-slate-900 dark:text-white">Compared with simpler models (same folds)</h3>
        <StackTable className="overflow-x-auto -mx-5 sm:-mx-6">
          <table className="w-full text-sm text-left">
            <thead>
              <tr className="border-y border-slate-200 dark:border-slate-700 text-xs uppercase tracking-wide text-slate-500 dark:text-slate-400">
                <th className="px-4 pl-5 sm:pl-6 py-2 font-semibold">Model</th>
                <th className="px-4 py-2 font-semibold text-right">AUC</th>
                <th className="px-4 py-2 font-semibold text-right">Accuracy</th>
                <th className="px-4 pr-5 sm:pr-6 py-2 font-semibold w-1/3">vs model in use</th>
              </tr>
            </thead>
            <tbody>
              {VARIANTS.filter((r) => v[r.key]).map((r) => {
                const row = v[r.key];
                const shipped = r.key === 'logit';
                return (
                  <tr key={r.key} className={`border-b border-slate-100 dark:border-slate-700/60 ${shipped ? 'bg-brand-50/60 dark:bg-brand-500/10' : ''}`}>
                    <td className="px-4 pl-5 sm:pl-6 py-2.5">
                      <p className="font-medium text-slate-900 dark:text-white flex items-center gap-1.5">
                        {shipped && <CheckCircle2 className="w-4 h-4 text-brand-600 dark:text-brand-400" />}{r.name}
                      </p>
                      <p className="text-xs text-slate-500 dark:text-slate-400">{r.note}</p>
                    </td>
                    <td className="px-4 py-2.5 text-right tabular-nums font-semibold text-slate-900 dark:text-white whitespace-nowrap">
                      {pct(row.auc)} <span className="text-xs font-normal text-slate-500 dark:text-slate-400">± {row.auc_sd.toFixed(3)}</span>
                    </td>
                    <td className="px-4 py-2.5 text-right tabular-nums text-slate-700 dark:text-slate-200">{pct(row.accuracy)}</td>
                    <td className="px-4 pr-5 sm:pr-6 py-2.5">
                      <div className="flex items-center gap-2">
                        <div className="flex-1 h-1.5 rounded-full bg-slate-100 dark:bg-slate-700">
                          <div className={`h-full rounded-full ${shipped ? 'bg-brand-600' : 'bg-slate-400'}`} style={{ width: `${Math.max(0, ((row.auc - 0.5) / (best - 0.5)) * 100)}%` }} />
                        </div>
                        <span className="w-14 text-right text-xs tabular-nums text-slate-500 dark:text-slate-400">
                          {shipped ? '—' : `${(row.auc - best).toFixed(3)}`}
                        </span>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </StackTable>
        <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">Bars show AUC above chance (0.5), relative to the model in use.</p>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 mt-6">
          <div className="rounded-xl border border-slate-200 dark:border-slate-700 p-5">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white">Forgetting ablation</h3>
            <p className="mt-2 text-sm text-slate-600 dark:text-slate-300">
              With forgetting: <strong className="tabular-nums">{pct(v.logit?.auc)}</strong> · without: <strong className="tabular-nums">{pct(v.logit_no_forgetting?.auc)}</strong>
              {forgetGain !== null && <> · difference <strong className="tabular-nums">{forgetGain >= 0 ? '+' : ''}{forgetGain.toFixed(4)}</strong></>}
            </p>
            <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">
              Fitted fade: {Math.round(100 * (1 - m.params.retain))}% of a practice boost fades, with a half-life of
              {' '}{m.forget_half_life_days ?? '—'} days; the other {Math.round(100 * m.params.retain)}% is kept long-term.
            </p>
          </div>
          <div className="rounded-xl border border-slate-200 dark:border-slate-700 p-5">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white">Agreement with the true level</h3>
            <p className="mt-2 text-sm text-slate-600 dark:text-slate-300">
              Spearman <strong className="tabular-nums">{ev.ground_truth?.spearman_vs_latent_ability?.toFixed(2) ?? '—'}</strong> between each
              student's estimated knowledge and the simulator's hidden ability, over {ev.ground_truth?.pairs?.toLocaleString() ?? '—'} student × topic pairs.
            </p>
            <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">Bands: weak below {m.bands.weak_below}, strong from {m.bands.strong_from}.</p>
          </div>
        </div>

        <div className="mt-6 rounded-xl bg-amber-50 dark:bg-amber-500/10 border border-amber-200 dark:border-amber-500/30 p-5">
          <h3 className="text-sm font-semibold text-amber-900 dark:text-amber-200 flex items-center gap-2"><Info className="w-4 h-4" /> Limitations</h3>
          <ul className="mt-2 space-y-1.5 text-sm text-amber-900/90 dark:text-amber-100/90 list-disc pl-5">
            {LIMITATIONS.map((l) => <li key={l}>{l}</li>)}
          </ul>
          <p className="mt-3 text-xs text-amber-800/80 dark:text-amber-200/70">Full validation: ml-service/eval/REPORT.md.</p>
        </div>
      </Panel>

      {risk.error ? (
        <div className="rounded-xl border border-amber-300 bg-amber-50 dark:bg-amber-500/10 dark:border-amber-500/40 p-4 text-sm text-amber-800 dark:text-amber-200">
          At-risk model (#4) and feature selection (#8): {risk.error}
        </div>
      ) : (
        <>
          <AtRiskModelPanel m={risk} />
          <FeatureSelectionPanel m={risk} />
        </>
      )}

      {reco.error ? (
        <div className="rounded-xl border border-amber-300 bg-amber-50 dark:bg-amber-500/10 dark:border-amber-500/40 p-4 text-sm text-amber-800 dark:text-amber-200">
          Path recommendations (#14): {reco.error}
        </div>
      ) : <RecoModelPanel m={reco} />}
    </div>
  );
}
