import { Clock } from 'lucide-react';
import { LEVEL_STYLES } from '../../knowledge/knowledgeUtils';

// Small building blocks shared by the admin monitoring hub (Overview / Students / Models).

export function Panel({ title, subtitle, action, children, className = '' }) {
  return (
    <section className={`bg-white dark:bg-slate-800 rounded-2xl border border-slate-200 dark:border-slate-700 p-5 sm:p-6 ${className}`}>
      {(title || action) && (
        <div className="flex items-start justify-between gap-4 mb-4">
          <div>
            {title && <h2 className="text-base font-bold text-slate-900 dark:text-white">{title}</h2>}
            {subtitle && <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">{subtitle}</p>}
          </div>
          {action}
        </div>
      )}
      {children}
    </section>
  );
}

export function Kpi({ label, value, hint, icon: Icon, accent = 'blue' }) {
  const tint = {
    blue: 'bg-brand-50 text-brand-600 dark:bg-brand-500/15 dark:text-brand-300',
    violet: 'bg-violet-50 text-violet-600 dark:bg-violet-500/15 dark:text-violet-300',
    red: 'bg-red-50 text-red-600 dark:bg-red-500/15 dark:text-red-300',
    cyan: 'bg-cyan-50 text-cyan-700 dark:bg-cyan-500/15 dark:text-cyan-300',
  }[accent];
  return (
    <div className="bg-white dark:bg-slate-800 p-5 rounded-2xl border border-slate-200 dark:border-slate-700">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-sm font-medium text-slate-500 dark:text-slate-400">{label}</p>
          <p className="text-3xl font-bold text-slate-900 dark:text-white mt-1 tabular-nums">{value}</p>
        </div>
        {Icon && <div className={`p-2.5 rounded-lg ${tint}`}><Icon className="w-5 h-5" /></div>}
      </div>
      {hint && <p className="text-xs text-slate-500 dark:text-slate-400 mt-2">{hint}</p>}
    </div>
  );
}

/** A clearly-labelled slot for a feature that isn't built yet. Never shows made-up data. */
export function Placeholder({ title, feature, children, compact = false }) {
  return (
    <div className={`rounded-2xl border border-dashed border-slate-300 dark:border-slate-600 bg-slate-50/60 dark:bg-slate-900/30 ${compact ? 'p-4' : 'p-5 sm:p-6'}`}>
      <div className="flex items-center gap-2">
        <Clock className="w-4 h-4 text-slate-400" />
        <p className="text-sm font-semibold text-slate-700 dark:text-slate-200">{title}</p>
      </div>
      <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
        Coming with {feature}. {children}
      </p>
    </div>
  );
}

export function LevelPill({ level }) {
  const s = LEVEL_STYLES.admin[level] ?? LEVEL_STYLES.admin.unassessed;
  return <span className={`inline-flex px-2 py-0.5 rounded-full text-xs font-semibold whitespace-nowrap ${s.pill}`}>{s.label}</span>;
}

export function MonitorError({ message, onRetry }) {
  return (
    <div className="p-8 text-center">
      <p className="text-red-600 dark:text-red-400 font-medium">{message}</p>
      {onRetry && (
        <button onClick={onRetry} className="mt-4 px-4 py-2 bg-brand-600 hover:bg-brand-700 text-white rounded-lg text-sm font-medium">
          Try again
        </button>
      )}
    </div>
  );
}

export const Loading = ({ label }) => (
  <div className="p-10 text-center text-slate-500 dark:text-slate-400 text-sm">Loading {label}…</div>
);
