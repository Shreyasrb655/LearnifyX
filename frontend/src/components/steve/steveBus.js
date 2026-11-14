/**
 * Steve's event bus. Any part of the app can fire into it (it's a plain module, so firing works
 * outside React and is a no-op when no companion is mounted, e.g. on admin pages).
 * SteveProvider subscribes and turns events into animations and speech bubbles.
 */
const listeners = new Set();

export function emitSteve(type, payload = {}) {
  for (const listener of listeners) listener({ type, ...payload });
}

export function subscribeSteve(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export const steveEvents = {
  onAnswerCorrect: (detail = {}) => emitSteve('answerCorrect', detail),
  onAnswerWrong: (detail = {}) => emitSteve('answerWrong', detail),
  /** score: 0-100 overall percentage. */
  onTestComplete: (score, detail = {}) => emitSteve('testComplete', { score: Number(score), ...detail }),
  onBadgeEarned: (badge) => emitSteve('badgeEarned', { badge }),
  onLevelUp: (level) => emitSteve('levelUp', { level }),
  /** A lesson widget changed in a way worth narrating: { line, mood? }. Canned, so no AI call. */
  onWidget: (detail) => emitSteve('widget', detail),
  onRouteChange: (pathname) => emitSteve('routeChange', { pathname }),
  /** A lesson-flow step loaded: { line, point? }. Steve says the line and leans toward the step if point. */
  onStep: (detail) => emitSteve('step', detail),
  /** The "Why?" walkthrough moved: 'open' | 'yes' | 'no'. Body language only, never a bubble. */
  onExplain: (beat) => emitSteve('explain', { beat }),
  // An AI request (chat or hint) started / finished; Steve "thinks" while any are in flight.
  thinkStart: () => emitSteve('thinkStart'),
  thinkEnd: () => emitSteve('thinkEnd'),
  replied: () => emitSteve('replied'),
  aiUnavailable: () => emitSteve('aiUnavailable'),
  // XP, badges or the selected skin may have changed: reload them.
  rewardsChanged: () => emitSteve('rewardsChanged'),
  /** Queue unlock reveals (see steveReveals.js); played one at a time by SteveRevealModal. */
  reveal: (items) => emitSteve('reveal', { items }),
};

/** True when a failed AI call means the assistant is down (503 or no response), not a bad request. */
export const isAiUnavailable = (err) => !err?.response || err.response.status === 503;
