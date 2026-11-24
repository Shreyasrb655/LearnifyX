import { MASTERY_STYLES } from './masteryStyles';

const fmtScore = (n) => `${Math.round(Number(n) * 10) / 10}%`;

/** State pill; pass score (the mastery score) to show it with the band, e.g. "Strong · 100%".
 *  tone="scene" uses the light scene palette (inside the teaching block).
 *  prefix names which number this is (e.g. "Test score"), where another estimate is on screen. */
export function MasteryBadge({ state, score = null, className = '', tone = 'app', prefix = null }) {
  const s = MASTERY_STYLES[state] ?? MASTERY_STYLES.unassessed;
  const showScore = score !== null && score !== undefined && state !== 'unassessed';
  return (
    <span className={`inline-flex px-2.5 py-0.5 rounded-full text-xs font-semibold tabular-nums ${tone === 'scene' ? s.sceneBadge : s.badge} ${className}`}>
      {prefix && `${prefix}: `}{s.label}{showScore && ` · ${fmtScore(score)}`}
    </span>
  );
}
