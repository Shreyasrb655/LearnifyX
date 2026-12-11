import { MASTERY_STYLES } from './masteryStyles';

const fmtScore = (n) => `${Math.round(Number(n) * 10) / 10}%`;

/** A topic's best topic-test score as a number only, e.g. "Score 55%" (decision #6: level words
 *  such as Weak or Strong describe knowledge, never a test score). No test yet: "No topic test yet".
 *  tone="scene" uses the light scene palette (inside the teaching block).
 *  prefix replaces "Score" where another number is on screen (e.g. "Test score 55%"). */
export function MasteryBadge({ state, score = null, className = '', tone = 'app', prefix = null }) {
  const s = MASTERY_STYLES.unassessed;
  const tested = state && state !== 'unassessed' && score !== null && score !== undefined;
  return (
    <span className={`inline-flex px-2.5 py-0.5 rounded-full text-xs font-semibold tabular-nums ${tone === 'scene' ? s.sceneBadge : s.badge} ${className}`}>
      {tested ? `${prefix ?? 'Score'} ${fmtScore(score)}` : 'No topic test yet'}
    </span>
  );
}
