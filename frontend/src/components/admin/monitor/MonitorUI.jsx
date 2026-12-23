import { Clock } from 'lucide-react';
import { LEVEL_STYLES } from '../../knowledge/knowledgeUtils';
import { GradTile, Section } from '../AdminGame';

// Small building blocks shared by the admin monitoring hub (Overview / Students / Models).

// Phase 15 Part 2: Panel and Kpi take the game look from AdminGame.jsx (chunky section card with a
// gradient icon header; KPI tiles on topic gradients), so every monitoring page follows.
export function Panel({ title, subtitle, action, icon, tone, children, className = '' }) {
  return (
    <Section title={title} subtitle={subtitle} action={action} icon={icon} tone={tone} className={className}>
      {children}
    </Section>
  );
}

const ACCENT_TONE = { blue: 'blue', violet: 'violet', red: 'red', cyan: 'teal', green: 'green', amber: 'amber', pink: 'pink' };

export function Kpi({ label, value, hint, icon, accent = 'blue', to, testid }) {
  return <GradTile label={label} value={value} hint={hint} icon={icon} tone={ACCENT_TONE[accent] ?? 'blue'} to={to} testid={testid} />;
}

/** A clearly-labelled slot for a feature that isn't built yet. Never shows made-up data. */
export function Placeholder({ title, feature, children, compact = false }) {
  return (
    <div className={`rounded-2xl border border-dashed border-slate-300 dark:border-slate-600 bg-slate-50/60 dark:bg-slate-900/30 ${compact ? 'p-4' : 'p-5 sm:p-6'}`}>
      <div className="flex items-center gap-2">
        <Clock className="w-4 h-4 text-slate-500 dark:text-slate-400" />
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
