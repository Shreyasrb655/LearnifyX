import { useState } from 'react';
import { CheckCircle2, Filter, Info, ShieldAlert } from 'lucide-react';
import { Panel } from '../../../components/admin/monitor/MonitorUI';
import StackTable from '../../../components/common/StackTable.jsx';

// Models page blocks for the at-risk early-warning model (#4) and adaptive feature selection (#8).
// Everything shown comes from the training report (GET /api/ml/atrisk/metrics).

const CLF_NAMES = { KNN: 'K-nearest neighbours', RF: 'Random forest', SVM: 'SVM (RBF)' };
const CLF_COLORS = { KNN: '#7c3aed', RF: '#0891b2', SVM: '#f59e0b' };
const METRICS = [
  ['accuracy', 'Accuracy'], ['precision', 'Precision'], ['recall', 'Recall'], ['f1', 'F1'], ['roc_auc', 'ROC-AUC'],
];
const METHOD_NAMES = { mutual_info: 'MI', chi2: 'χ²', gini: 'Gini', rfe: 'RFE' };

const f3 = (v) => (v === null || v === undefined ? '—' : v.toFixed(3));
const signed = (v) => `${v >= 0 ? '+' : ''}${v.toFixed(3)}`;

function Tabs({ value, onChange, options }) {
  return (
    <div className="inline-flex rounded-lg border border-slate-200 dark:border-slate-600 p-0.5 text-xs font-medium">
      {options.map(([key, label]) => (
        <button key={key} type="button" onClick={() => onChange(key)}
          className={`px-3 py-1.5 rounded-md ${value === key ? 'bg-brand-600 text-white' : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'}`}>
          {label}
        </button>
      ))}
    </div>
  );
}

function Confusion({ c, name }) {
  const cell = (v, good, label) => (
    <div className={`rounded-lg p-3 text-center ${good ? 'bg-emerald-50 dark:bg-emerald-500/10' : 'bg-red-50 dark:bg-red-500/10'}`}>
      <p className={`text-2xl font-bold tabular-nums ${good ? 'text-emerald-700 dark:text-emerald-300' : 'text-red-700 dark:text-red-300'}`}>{v}</p>
      <p className="text-[11px] text-slate-500 dark:text-slate-400">{label}</p>
    </div>
  );
  return (
    <div>
      <p className="text-sm font-semibold text-slate-900 dark:text-white mb-2">Confusion matrix · {name}</p>
      <div className="grid grid-cols-[auto_1fr_1fr] gap-2 items-center text-xs text-slate-500 dark:text-slate-400">
        <span />
        <span className="text-center">Predicted not at risk</span>
        <span className="text-center">Predicted at risk</span>
        <span className="text-right pr-1">Actually not</span>
        {cell(c.tn, true, 'true negatives')}
        {cell(c.fp, false, 'false alarms')}
        <span className="text-right pr-1">Actually at risk</span>
        {cell(c.fn, false, 'missed')}
        {cell(c.tp, true, 'caught')}
      </div>
      <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">Out-of-fold predictions, every student once (repeat 1), threshold 0.5.</p>
    </div>
  );
}

function Roc({ classifiers }) {
  const W = 220;
  const pt = (x, y) => `${(x * W).toFixed(1)},${((1 - y) * W).toFixed(1)}`;
  return (
    <div>
      <p className="text-sm font-semibold text-slate-900 dark:text-white mb-2">ROC curves</p>
      <div className="flex items-start gap-4">
        <svg viewBox={`-28 -6 ${W + 34} ${W + 34}`} className="w-56 h-56 shrink-0" role="img" aria-label="ROC curves">
          <rect x="0" y="0" width={W} height={W} className="fill-slate-50 dark:fill-slate-900/40 stroke-slate-200 dark:stroke-slate-700" />
          <line x1="0" y1={W} x2={W} y2="0" strokeDasharray="4 4" className="stroke-slate-300 dark:stroke-slate-600" />
          {Object.entries(classifiers).map(([name, r]) => (
            <polyline key={name} fill="none" stroke={CLF_COLORS[name]} strokeWidth="2"
              points={r.roc.fpr.map((x, i) => pt(x, r.roc.tpr[i])).join(' ')} />
          ))}
          <text x={W / 2} y={W + 22} textAnchor="middle" className="fill-slate-500 text-[10px]">False positive rate</text>
          <text x="-16" y={W / 2} textAnchor="middle" transform={`rotate(-90 -16 ${W / 2})`} className="fill-slate-500 text-[10px]">True positive rate</text>
        </svg>
        <ul className="space-y-1.5 text-xs">
          {Object.entries(classifiers).map(([name, r]) => (
            <li key={name} className="flex items-center gap-2 text-slate-600 dark:text-slate-300">
              <span className="h-0.5 w-4 rounded" style={{ background: CLF_COLORS[name] }} />
              {name} <span className="tabular-nums text-slate-500 dark:text-slate-400">AUC {f3(r.roc.auc)}</span>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

export function AtRiskModelPanel({ m }) {
  const early = m.early_days;
  const [setting, setSetting] = useState('full');
  const [picked, setPicked] = useState(m.shipped);
  const ev = setting === 'full' ? m.full : m.early_warning[setting];
  const settings = [['full', 'Full timeline'], ...Object.keys(m.early_warning).map((d) => [d, `First ${d} days`])];
  const fullF1 = m.full.classifiers[m.shipped].metrics.f1.mean;
  const earlyF1 = m.early_warning[early].classifiers[m.shipped].metrics.f1.mean;
  const bestEarly = Object.entries(m.early_warning[early].classifiers)
    .sort((a, b) => b[1].metrics.f1.mean - a[1].metrics.f1.mean)[0];

  return (
    <Panel
      title={<span className="inline-flex items-center gap-2"><ShieldAlert className="w-5 h-5 text-red-500" /> At-risk early warning (#4)</span>}
      subtitle={`Trained ${new Date(m.trained_at).toLocaleString()} on ${m.students} synthetic students (${m.at_risk} at risk) · in use: ${CLF_NAMES[m.shipped]} on ${m.features.length} selected features`}
      action={<Tabs value={setting} onChange={setSetting} options={settings} />}
    >
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="rounded-xl bg-gradient-to-br from-red-500 to-rose-600 p-5 text-white">
          <p className="text-sm font-medium text-white/80">{m.shipped} F1, full timeline</p>
          <p className="text-4xl font-extrabold tabular-nums mt-1">{f3(fullF1)}</p>
          <p className="text-xs text-white/80 mt-1">AUC {f3(m.full.classifiers[m.shipped].metrics.roc_auc.mean)} · held out</p>
        </div>
        <div className="rounded-xl border border-slate-200 dark:border-slate-700 p-5">
          <p className="text-sm font-medium text-slate-500 dark:text-slate-400">Early warning: first {early} days → final status</p>
          <p className="text-4xl font-extrabold tabular-nums mt-1 text-slate-900 dark:text-white">{f3(earlyF1)}</p>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            {m.shipped} F1 · best here {bestEarly[0]} {f3(bestEarly[1].metrics.f1.mean)} · AUC {f3(bestEarly[1].metrics.roc_auc.mean)}
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 dark:border-slate-700 p-5 text-sm text-slate-600 dark:text-slate-300">
          <p className="font-semibold text-slate-900 dark:text-white mb-1">How it was measured</p>
          <p className="text-xs leading-relaxed">{m.protocol}. Base rate {Math.round(100 * ev.baseline.prevalence)}% at risk.</p>
        </div>
      </div>

      <h3 className="mt-6 mb-2 text-sm font-semibold text-slate-900 dark:text-white">
        {setting === 'full' ? 'Full timeline (features as of the end of the data)' : `Early warning (features from each student's first ${setting} days only, predicting their final status)`}
      </h3>
      <StackTable className="overflow-x-auto -mx-5 sm:-mx-6">
        <table className="w-full text-sm text-left">
          <thead>
            <tr className="border-y border-slate-200 dark:border-slate-700 text-xs uppercase tracking-wide text-slate-500 dark:text-slate-400">
              <th className="px-4 pl-5 sm:pl-6 py-2 font-semibold">Classifier</th>
              {METRICS.map(([k, l]) => <th key={k} className="px-4 py-2 font-semibold text-right last:pr-5 sm:last:pr-6">{l}</th>)}
            </tr>
          </thead>
          <tbody>
            {Object.entries(ev.classifiers).map(([name, r]) => (
              <tr key={name} onClick={() => setPicked(name)}
                className={`border-b border-slate-100 dark:border-slate-700/60 cursor-pointer ${picked === name ? 'bg-brand-50/60 dark:bg-brand-500/10' : 'hover:bg-slate-50 dark:hover:bg-slate-700/30'}`}>
                <td className="px-4 pl-5 sm:pl-6 py-2.5">
                  <p className="font-medium text-slate-900 dark:text-white flex items-center gap-1.5">
                    <span className="h-2 w-2 rounded-full" style={{ background: CLF_COLORS[name] }} />
                    {CLF_NAMES[name]}
                    {name === m.shipped && <CheckCircle2 className="w-4 h-4 text-brand-600 dark:text-brand-400" title="In use" />}
                  </p>
                </td>
                {METRICS.map(([k]) => (
                  <td key={k} className="px-4 py-2.5 text-right tabular-nums whitespace-nowrap last:pr-5 sm:last:pr-6">
                    <span className={`font-semibold ${k === 'f1' ? 'text-slate-900 dark:text-white' : 'text-slate-700 dark:text-slate-200'}`}>{f3(r.metrics[k].mean)}</span>
                    <span className="text-xs text-slate-500 dark:text-slate-400"> ± {r.metrics[k].sd.toFixed(2)}</span>
                  </td>
                ))}
              </tr>
            ))}
            <tr className="text-xs text-slate-500 dark:text-slate-400">
              <td className="px-4 pl-5 sm:pl-6 py-2">Baselines: always "at risk" / always the majority class</td>
              <td className="px-4 py-2 text-right tabular-nums">{f3(ev.baseline.majority_accuracy)}</td>
              <td /><td />
              <td className="px-4 py-2 text-right tabular-nums">{f3(ev.baseline.always_at_risk_f1)}</td>
              <td className="px-4 py-2 pr-5 sm:pr-6 text-right tabular-nums">0.500</td>
            </tr>
          </tbody>
        </table>
      </StackTable>
      <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">Mean ± SD over 15 held-out folds. Click a row for its confusion matrix.</p>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 mt-6">
        <Confusion c={ev.classifiers[picked].confusion} name={`${picked}, ${setting === 'full' ? 'full timeline' : `first ${setting} days`}`} />
        <Roc classifiers={ev.classifiers} />
      </div>

      <div className="mt-6 rounded-xl bg-amber-50 dark:bg-amber-500/10 border border-amber-200 dark:border-amber-500/30 p-5">
        <h3 className="text-sm font-semibold text-amber-900 dark:text-amber-200 flex items-center gap-2"><Info className="w-4 h-4" /> Reading these numbers honestly</h3>
        <ul className="mt-2 space-y-1.5 text-sm text-amber-900/90 dark:text-amber-100/90 list-disc pl-5">
          <li>The label is the simulator's at_risk flag (low performance, low engagement or declining). It is derived from the same hidden traits that drive scores and activity, so the full-timeline figures are the easy case.</li>
          <li>The early-warning check is the honest one: only each student's first {early} days are used, and the target is their status at the end. F1 drops from {f3(fullF1)} to {f3(earlyF1)} for {m.shipped}.</li>
          <li>Feature selection is redone inside every training fold, so no held-out student influences which signals are used.</li>
          <li>Trained on {m.students} synthetic students. Real students get predictions but have no label, so their accuracy is unknown until real outcomes exist.</li>
        </ul>
      </div>
    </Panel>
  );
}

function KCurve({ curve, k }) {
  const W = 260; const H = 80;
  const lo = Math.min(...curve) - 0.01; const hi = Math.max(...curve) + 0.01;
  const x = (i) => (i / (curve.length - 1)) * W;
  const y = (v) => H - ((v - lo) / (hi - lo)) * H;
  return (
    <svg viewBox={`-4 -8 ${W + 8} ${H + 26}`} className="w-full max-w-xs" role="img" aria-label="F1 by number of features kept">
      <polyline fill="none" strokeWidth="2" className="stroke-violet-500" points={curve.map((v, i) => `${x(i)},${y(v)}`).join(' ')} />
      {curve.map((v, i) => (
        <circle key={i} cx={x(i)} cy={y(v)} r={i === k - 1 ? 4 : 2}
          className={i === k - 1 ? 'fill-red-500' : 'fill-violet-500'} />
      ))}
      <text x={x(k - 1)} y={y(curve[k - 1]) - 8} textAnchor="middle" className="fill-red-600 text-[10px] font-semibold">k = {k}</text>
      <text x="0" y={H + 16} className="fill-slate-500 text-[10px]">1</text>
      <text x={W} y={H + 16} textAnchor="end" className="fill-slate-500 text-[10px]">{curve.length} features</text>
    </svg>
  );
}

export function FeatureSelectionPanel({ m }) {
  const s = m.selection;
  const p = s.payoff;
  const meta = m.feature_meta;
  return (
    <Panel
      title={<span className="inline-flex items-center gap-2"><Filter className="w-5 h-5 text-violet-500" /> Adaptive feature selection (#8)</span>}
      subtitle={`${s.methods.map((x) => METHOD_NAMES[x]).join(', ')} rankings, ${s.combination}; ${s.adaptive_k.rule}`}
    >
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-1">
          <p className="text-sm font-semibold text-slate-900 dark:text-white">Selected: {s.adaptive_k.k} of {s.adaptive_k.of} signals</p>
          <div className="mt-2 flex flex-wrap gap-1.5">
            {s.selected.map((k) => (
              <span key={k} className="px-2 py-0.5 rounded-full text-xs font-medium bg-violet-50 text-violet-700 dark:bg-violet-500/15 dark:text-violet-300">{meta[k]?.label ?? k}</span>
            ))}
          </div>
          <p className="mt-4 text-xs font-medium text-slate-500 dark:text-slate-400">Inner-CV F1 (mean of DT, KNN, LR) by features kept</p>
          <KCurve curve={s.adaptive_k.curve} k={s.adaptive_k.k} />
        </div>

        <div className="lg:col-span-2">
          <p className="text-sm font-semibold text-slate-900 dark:text-white mb-2">Payoff: selected vs all features (same folds)</p>
          <StackTable className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead>
                <tr className="border-y border-slate-200 dark:border-slate-700 text-xs uppercase tracking-wide text-slate-500 dark:text-slate-400">
                  <th className="px-3 py-2 font-semibold">Base model</th>
                  <th className="px-3 py-2 font-semibold text-right">F1 selected</th>
                  <th className="px-3 py-2 font-semibold text-right">F1 all</th>
                  <th className="px-3 py-2 font-semibold text-right">Lift</th>
                  <th className="px-3 py-2 font-semibold text-right">Acc selected</th>
                  <th className="px-3 py-2 font-semibold text-right">Acc all</th>
                  <th className="px-3 py-2 font-semibold text-right">Lift</th>
                </tr>
              </thead>
              <tbody>
                {Object.entries(p.models).map(([name, r]) => (
                  <tr key={name} className="border-b border-slate-100 dark:border-slate-700/60 tabular-nums">
                    <td className="px-3 py-2 font-medium text-slate-900 dark:text-white">{name}</td>
                    <td className="px-3 py-2 text-right font-semibold text-slate-900 dark:text-white">{f3(r.selected.f1.mean)}</td>
                    <td className="px-3 py-2 text-right text-slate-600 dark:text-slate-300">{f3(r.all.f1.mean)}</td>
                    <td className={`px-3 py-2 text-right font-semibold ${r.f1_lift > 0.005 ? 'text-emerald-600 dark:text-emerald-400' : r.f1_lift < -0.005 ? 'text-red-600 dark:text-red-400' : 'text-slate-500 dark:text-slate-400'}`}>{signed(r.f1_lift)}</td>
                    <td className="px-3 py-2 text-right font-semibold text-slate-900 dark:text-white">{f3(r.selected.accuracy.mean)}</td>
                    <td className="px-3 py-2 text-right text-slate-600 dark:text-slate-300">{f3(r.all.accuracy.mean)}</td>
                    <td className={`px-3 py-2 text-right font-semibold ${r.accuracy_lift > 0.005 ? 'text-emerald-600 dark:text-emerald-400' : r.accuracy_lift < -0.005 ? 'text-red-600 dark:text-red-400' : 'text-slate-500 dark:text-slate-400'}`}>{signed(r.accuracy_lift)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </StackTable>
          <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">
            {p.protocol}; {p.folds} folds, k chosen per fold {p.k_per_fold.min}-{p.k_per_fold.max} (mean {p.k_per_fold.mean}).
            Lifts within ±0.005 are shown grey: no real difference.
          </p>
        </div>
      </div>

      <h3 className="mt-6 mb-2 text-sm font-semibold text-slate-900 dark:text-white">Ranking (all {s.adaptive_k.of} signals)</h3>
      <StackTable className="overflow-x-auto -mx-5 sm:-mx-6">
        <table className="w-full text-sm text-left">
          <thead>
            <tr className="border-y border-slate-200 dark:border-slate-700 text-xs uppercase tracking-wide text-slate-500 dark:text-slate-400">
              <th className="px-4 pl-5 sm:pl-6 py-2 font-semibold w-10">#</th>
              <th className="px-4 py-2 font-semibold">Signal</th>
              <th className="px-4 py-2 font-semibold w-1/3">Combined score</th>
              {s.methods.map((x) => <th key={x} className="px-3 py-2 font-semibold text-right">{METHOD_NAMES[x]} rank</th>)}
              <th className="px-4 pr-5 sm:pr-6 py-2 font-semibold text-right">Picked in folds</th>
            </tr>
          </thead>
          <tbody>
            {s.ranking.map((r) => (
              <tr key={r.feature} className={`border-b border-slate-100 dark:border-slate-700/60 ${r.selected ? 'bg-violet-50/50 dark:bg-violet-500/10' : ''}`}>
                <td className="px-4 pl-5 sm:pl-6 py-2 tabular-nums text-slate-500 dark:text-slate-400">{r.rank}</td>
                <td className="px-4 py-2 font-medium text-slate-900 dark:text-white">
                  <span className="inline-flex items-center gap-1.5">{r.selected && <CheckCircle2 className="w-4 h-4 text-violet-600 dark:text-violet-400" />}{r.label}</span>
                </td>
                <td className="px-4 py-2">
                  <div className="flex items-center gap-2">
                    <div className="flex-1 h-1.5 rounded-full bg-slate-100 dark:bg-slate-700">
                      <div className={`h-full rounded-full ${r.selected ? 'bg-violet-500' : 'bg-slate-400'}`} style={{ width: `${100 * r.combined}%` }} />
                    </div>
                    <span className="w-10 text-right text-xs tabular-nums text-slate-500 dark:text-slate-400">{r.combined.toFixed(2)}</span>
                  </div>
                </td>
                {s.methods.map((x) => <td key={x} className="px-3 py-2 text-right tabular-nums text-slate-600 dark:text-slate-300">{r.method_rank[x]}</td>)}
                <td className="px-4 pr-5 sm:pr-6 py-2 text-right tabular-nums text-slate-600 dark:text-slate-300">{Math.round(100 * p.selection_frequency[r.feature])}%</td>
              </tr>
            ))}
          </tbody>
        </table>
      </StackTable>
      <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">
        Ranked on all {m.students} labelled students. "Picked in folds" is how often the signal survived selection inside the {p.folds} training folds: a stability check.
      </p>
    </Panel>
  );
}
