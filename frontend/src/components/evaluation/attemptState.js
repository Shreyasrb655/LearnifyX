// Phase 1A: one rule for the onboarding evaluation's dots, progress, coach, confirmation and hand-in.
// A question is 'untouched' (nothing entered), 'in_progress' (started, but not yet a real attempt by the
// server's rule; kept as a draft) or 'counted' (a real attempt, right or wrong). The rule itself is the
// shared file the server uses (tasks/logic/meaningful.js, copied by scripts/sync_task_logic.mjs).
import { isAnswered } from '../assessment/assessmentUtils.js';
import { meaningfulAnswer, neededAnswers } from '../tasks/logic/meaningful.js';

export { neededAnswers };

export function attemptState(question, value) {
  if (meaningfulAnswer(question, value)) return 'counted';
  return isAnswered(value) ? 'in_progress' : 'untouched';
}

/**
 * What an in-progress question still needs, said neutrally: it never says whether the work so far is
 * right, and never gives the answer.
 */
const HINTS = {
  sql_query: 'Not counted yet: write a SELECT from a table shown in this question.',
  normalise: 'Not counted yet: place every column in at least one table.',
  search_order: 'Not counted yet: expand at least two nodes.',
  agent_run: 'Not counted yet: add at least two actions.',
  tap_rows: 'Not counted yet: tap at least one row of the table.',
  join_pick: 'Not counted yet: tap at least one row of the table.',
  having_slider: 'Not counted yet: set the slider to a value on its scale.',
};
export const notCountedHint = (question) => HINTS[question?.presentation?.task ?? question?.presentation?.kind] ?? 'Not counted yet: finish this answer.';

/** "6 of 11 questions attempted. You need 7 to finish. One answer is still in progress. ..." */
export function shortfallText({ counted, total, inProgress }) {
  const need = neededAnswers(total);
  const parts = [`${counted} of ${total} questions attempted.`, `You need ${need} to finish.`];
  if (inProgress === 1) parts.push('One answer is still in progress.');
  else if (inProgress > 1) parts.push(`${inProgress} answers are still in progress.`);
  parts.push(inProgress ? 'Return to it or try another question.' : 'Try another question.');
  if (inProgress > 1) parts[parts.length - 1] = 'Return to them or try another question.';
  return parts.join(' ');
}
