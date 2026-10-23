import { MASTERY_STYLES } from './masteryStyles';

export function MasteryBadge({ state, className = '' }) {
  const s = MASTERY_STYLES[state] ?? MASTERY_STYLES.unassessed;
  return <span className={`inline-flex px-2.5 py-0.5 rounded-full text-xs font-semibold ${s.badge} ${className}`}>{s.label}</span>;
}
