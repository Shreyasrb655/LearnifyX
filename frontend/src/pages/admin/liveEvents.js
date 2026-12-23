// The one-line text of each event on the teacher's Live tests page (no React here, so node tests can read it).

const EVENT_LABEL = {
  started: 'Started the test',
  resumed: 'Reopened the test',
  connected: 'Connected',
  reconnected: 'Reconnected',
  disconnected: 'Disconnected',
  answered: 'Answered',
  focus_lost: 'Left the test window',
  focus_regained: 'Came back to the test',
  idle: 'Idle for 2 minutes',
  active: 'Active again',
  time_added: 'Time added',
  ended_by_admin: 'Ended by an admin',
  submitted: 'Submitted',
  time_up: 'Time up: submitted by the server',
  tab_switch: 'Left the test window',
  auto_submitted: 'Auto-submitted',
  warnings_reset: 'Warnings reset',
};

const lateText = (s) => (s >= 3600 ? `${Math.floor(s / 3600)} h ${Math.round((s % 3600) / 60)} min` : `${Math.max(1, Math.round(s / 60))} min`);

// Final pass A5: with partial marks, "0 right" next to a non-zero score was confusing.
// notChecked: SQL answers the server has saved but could not run yet; they are neither right nor wrong.
export const rightText = (full, partly, notChecked) => `${full ?? 0} fully right${partly ? `, ${partly} partly right` : ''}${notChecked ? `, ${notChecked} not checked yet` : ''}`;

// An evaluation with too few real attempts is not accepted and gets no score: the event then has
// score_pct null or, for "End test" and "time up", no score_pct at all (JSON drops undefined).
const hasScore = (p) => p.score_pct != null && Number.isFinite(Number(p.score_pct));
const outcome = (p) => (hasScore(p) ? `score ${p.score_pct}%` : 'not accepted: too few questions attempted');

export function eventText(e) {
  const p = e.payload ?? {};
  const base = EVENT_LABEL[e.type] ?? e.type;
  if (e.type === 'answered') return `${base} Q${(p.index ?? 0) + 1} (${p.answered}/${p.of} answered${p.unsure ? `, ${p.unsure} "I don't know"` : ''}, ${rightText(p.running_correct, p.running_partly, p.running_unchecked)} so far)`;
  if (e.type === 'focus_lost') return `${base}${p.via === 'visibility' ? ' (switched tab or app)' : ' (window lost focus)'}`;
  if (e.type === 'time_added') return `${base}: +${p.minutes} min by ${p.by}`;
  if (e.type === 'ended_by_admin') return `${base} (${p.by}), ${outcome(p)}`;
  if (e.type === 'submitted') return `${p.late ? `Submitted late (${lateText(p.late_by_seconds)} after the time ran out)` : base}, ${outcome(p)}`;
  if (e.type === 'tab_switch') return `${base} for ${p.seconds}s: warning ${p.count} of ${p.of}`;
  if (e.type === 'auto_submitted') return `${base} (left ${p.count} times), ${outcome(p)}`;
  if (e.type === 'time_up' && !hasScore(p)) return `${base}, ${outcome(p)}`;
  if (e.type === 'warnings_reset') return `${base} by ${p.by} (was ${p.from})`;
  return base;
}
