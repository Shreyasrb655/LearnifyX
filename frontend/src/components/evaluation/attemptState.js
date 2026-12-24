// Phase 1A: one rule for the onboarding evaluation's dots, progress, coach, confirmation and hand-in.
// A question is 'untouched' (nothing entered), 'in_progress' (started, but not yet a real attempt by the
// server's rule; kept as a draft) or 'counted' (a real attempt, right or wrong). The rule itself is the
// shared file the server uses (tasks/logic/meaningful.js, copied by scripts/sync_task_logic.mjs).
// Phase 1C: 'unsure' is "I don't know this yet". Work already done on the question stays on this page only.
import { draftStillCounts, isAnswered, isOvertaken, itemKey, nothingNew } from '../assessment/assessmentUtils.js';
import { meaningfulAnswer, neededAnswers } from '../tasks/logic/meaningful.js';
import { MAX_MARKS, UNSURE, itemKind, itemMark } from '../tasks/logic/selfReport.js';

export { neededAnswers };

export function attemptState(question, value, unsure = false) {
  if (unsure) return 'unsure';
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

/**
 * What the page starts with: { answers, unsure } by question id. This device's draft wins, as in startingAnswers. An
 * "unsure" of the draft keeps the marks of the answers it takes the place of: when the server holds another real answer,
 * a second device gave it since, and that one stays. A draft that knows nothing of an "unsure" the server holds (another
 * device, or a page from before Phase 1C) wins over it only with a real attempt.
 * When the test went on somewhere else since, what the server holds counts, unless draftStillCounts.
 */
export function startingState(attempt, draft) {
  const answers = {}; const unsure = {};
  const saved = new Map((attempt.saved_answers ?? []).map((a) => [a.question_id, a]));
  const overtaken = isOvertaken(attempt, draft);
  for (const q of attempt.questions) {
    const id = q.question_id;
    const server = saved.get(id);
    const drafted = Object.hasOwn(draft?.answers ?? {}, id);
    const mine = draft?.answers?.[id] ?? undefined;
    const said = draft?.unsure?.[id]; // { marks } while chosen, null when taken back, undefined when never used
    if (overtaken) {
      const held = server ? server.self_report ?? itemKey(server.response) : 'null';
      const mineCounts = draftStillCounts(attempt, draft, id, Boolean(said), held);
      if (mineCounts ? said : server?.self_report === UNSURE) { unsure[id] = true; if (drafted) answers[id] = mine; }
      else answers[id] = mineCounts ? mine : server?.response;
    } else if (server && nothingNew(draft, id, Boolean(said))) { // the server knew all this device has: what it holds now is newer
      if (server.self_report === UNSURE) { unsure[id] = true; if (drafted) answers[id] = mine; } else answers[id] = server.response;
    } else if (said) {
      const newer = server && itemKind(q, server.response, server.self_report) === 'counted' && !(said.marks ?? []).includes(itemMark(server.response));
      if (newer) answers[id] = server.response;
      else { unsure[id] = true; if (drafted) answers[id] = mine; }
    } else if (server?.self_report === UNSURE) {
      if (drafted) answers[id] = mine;
      if (said === undefined && itemKind(q, mine) !== 'counted') unsure[id] = true;
    } else if (drafted) answers[id] = mine;
    else if (server) answers[id] = server.response;
    // Taken back here, and the server does not know yet: the draft of this page has to say so too, for the next time it is loaded.
    if (server?.self_report === UNSURE && !unsure[id]) unsure[id] = false;
  }
  return { answers, unsure };
}

/**
 * What the server may hold of one question, as this page knows: what it was given, and what it sent since the last
 * message the server confirmed. Entries are { n, mark }; n counts the page's messages.
 */
export const addMark = (list, n, mark) => { const all = [...list, { n, mark }]; return all.length > MAX_MARKS ? [all[0], ...all.slice(1 - MAX_MARKS)] : all; };
export const confirmMark = (list, n) => list.filter((e) => e.n >= n);

/** "4 attempted · 3 unsure · 4 remaining" */
export const countsText = ({ counted, unsure, total }) => `${counted} attempted · ${unsure} unsure · ${total - counted - unsure} remaining`;

/** "6 of 11 questions attempted. You need 7 to finish. One answer is still in progress. ..." */
export function shortfallText({ counted, total, inProgress, unsure = 0 }) {
  const need = neededAnswers(total);
  const parts = [`${counted} of ${total} questions attempted${unsure ? `, ${unsure} marked "I don't know this yet"` : ''}.`, `You need ${need} ${unsure ? 'attempted ' : ''}to finish.`];
  if (unsure && counted + unsure >= need) {
    if (inProgress) parts.push(inProgress === 1 ? 'One answer is still in progress.' : `${inProgress} answers are still in progress.`);
    parts.push('You can also hand it in like this. That does not complete the evaluation, but it counts toward starting from the basics.');
    return parts.join(' ');
  }
  if (inProgress === 1) parts.push('One answer is still in progress.');
  else if (inProgress > 1) parts.push(`${inProgress} answers are still in progress.`);
  parts.push(inProgress ? 'Return to it or try another question.' : 'Try another question.');
  if (inProgress > 1) parts[parts.length - 1] = 'Return to them or try another question.';
  return parts.join(' ');
}
