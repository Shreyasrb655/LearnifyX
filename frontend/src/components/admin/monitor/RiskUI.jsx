// At-risk model (#4) pieces for the admin monitoring hub: the risk badge and the factors list.

const RISK_STYLES = {
  high: { label: 'High', pill: 'bg-red-100 text-red-700 dark:bg-red-500/20 dark:text-red-300' },
  elevated: { label: 'At risk', pill: 'bg-amber-100 text-amber-800 dark:bg-amber-500/20 dark:text-amber-200' },
  low: { label: 'Low', pill: 'bg-emerald-50 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300' },
};

export const riskPct = (p) => `${Math.round(100 * p)}%`;

/** "High · 84%" style badge; a dash when there is no prediction. */
export function RiskBadge({ risk, showProbability = true }) {
  if (!risk) return <span className="text-slate-300 dark:text-slate-600">—</span>;
  // decision #5: registered under 7 days ago -> no risk level
  if (risk.too_new) {
    return (
      <span title={`Registered less than ${risk.too_new_days ?? 7} days ago: too little activity to judge risk`}
        className="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-semibold whitespace-nowrap bg-slate-100 text-slate-600 dark:bg-slate-700 dark:text-slate-300">
        Too new to tell
      </span>
    );
  }
  const s = RISK_STYLES[risk.level] ?? RISK_STYLES.low;
  return (
    <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-semibold whitespace-nowrap tabular-nums ${s.pill}`}>
      {s.label}{showProbability && <span className="font-normal opacity-80">· {riskPct(risk.probability)}</span>}
    </span>
  );
}

/** A feature value in its unit, for the factors list. */
export function fmtFeature(value, unit) {
  if (value === null || value === undefined) return 'no data';
  switch (unit) {
    case '%': return `${Math.round(value)}%`;
    case 'min': return value >= 60 ? `${Math.floor(value / 60)}h ${Math.round(value % 60)}m` : `${Math.round(value)}m`;
    case '0-1': return value.toFixed(2);
    case '0-100': return Math.round(value).toString();
    case 'pts/week': return `${value > 0 ? '+' : ''}${value.toFixed(1)} pts/wk`;
    case 'days': return `${value.toFixed(value < 10 ? 1 : 0)} d`;
    case 's': return `${Math.round(value)} s`;
    default: return `${Math.round(value * 10) / 10} ${unit}`;
  }
}

/** Every selected signal: the student's value vs typical, and how far it moves the risk. */
export function RiskFactors({ factors }) {
  const max = Math.max(0.05, ...factors.map((f) => Math.abs(f.contribution)));
  return (
    <ul className="space-y-3">
      {factors.map((f) => {
        const up = f.contribution > 0.005;
        const down = f.contribution < -0.005;
        return (
          <li key={f.feature}>
            <div className="flex items-baseline justify-between gap-3 text-sm">
              <span className="font-medium text-slate-900 dark:text-white">{f.label}</span>
              <span className={`tabular-nums text-xs font-semibold ${up ? 'text-red-600 dark:text-red-400' : down ? 'text-emerald-600 dark:text-emerald-400' : 'text-slate-500 dark:text-slate-400'}`}>
                {f.contribution > 0 ? '+' : ''}{Math.round(100 * f.contribution)} pts
              </span>
            </div>
            <div className="mt-1 grid grid-cols-2 gap-1 items-center">
              {/* left half = lowers risk, right half = raises it */}
              <div className="flex justify-end h-1.5 rounded-l-full bg-slate-100 dark:bg-slate-700">
                {down && <div className="h-full rounded-l-full bg-emerald-500" style={{ width: `${(100 * -f.contribution) / max}%` }} />}
              </div>
              <div className="h-1.5 rounded-r-full bg-slate-100 dark:bg-slate-700">
                {up && <div className="h-full rounded-r-full bg-red-500" style={{ width: `${(100 * f.contribution) / max}%` }} />}
              </div>
            </div>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              {fmtFeature(f.value, f.unit)} <span className="text-slate-500 dark:text-slate-400">· typical {fmtFeature(f.typical, f.unit)}</span>
            </p>
          </li>
        );
      })}
    </ul>
  );
}
