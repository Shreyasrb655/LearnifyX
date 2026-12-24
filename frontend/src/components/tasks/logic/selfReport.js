// Phase 1C: "I don't know this yet" in the onboarding evaluation. Pure and shared: the frontend copy is made by
// scripts/sync_task_logic.mjs. Every path (page, live answers, hand-in, teacher's "End test") decides here.
import { meaningfulAnswer } from './meaningful.js';

/** The only thing a student can say about a question instead of answering it. */
export const UNSURE = 'unsure';

/** A value a request may carry as self_report: nothing, or exactly 'unsure'. */
export const validSelfReport = (v) => v === undefined || v === null || v === UNSURE;

/**
 * What one item of an evaluation is: 'counted' (a real attempt, right or wrong), 'unsure', or 'blank' (untouched, or a
 * fragment that is no evidence). A real attempt wins over "unsure" sent with it; "unsure" wins over a fragment.
 */
export function itemKind(question, response, selfReport) {
  if (meaningfulAnswer(question, response)) return 'counted';
  return selfReport === UNSURE ? 'unsure' : 'blank';
}

const sorted = (v) => (Array.isArray(v) ? v.map(sorted)
  : v && typeof v === 'object' ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, sorted(v[k])])) : v);

/**
 * A short name for a saved item, the same for the same answer whatever the order of its keys. The page says with it
 * which answer an "unsure" takes the place of, so a late "unsure" cannot remove an answer it never knew (mayReplace).
 */
export function itemMark(response, selfReport = null) {
  if (selfReport === UNSURE) return UNSURE;
  if (response === null || response === undefined) return 'none';
  let a = 0xdeadbeef; let b = 0x41c6ce57; // cyrb53
  for (const ch of JSON.stringify(sorted(response))) {
    const c = ch.codePointAt(0);
    a = Math.imul(a ^ c, 2654435761); b = Math.imul(b ^ c, 1597334677);
  }
  a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909);
  b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909);
  return `a${(4294967296 * (2097151 & b) + (a >>> 0)).toString(36)}`;
}

/** Marks sent with one item: at most this many. */
export const MAX_MARKS = 20;

/**
 * May an item that arrives take the place of the one the server holds? Both are { kind, mark }; `known` is the list of
 * marks the sending page has sent or was given for this question.
 * A real answer always may. "Unsure", an emptied answer or an unfinished one takes the place of a real answer or of an
 * "unsure" only when the page knew the one that is held: from a page that was away while another device went on, it is out
 * of date. A page from before Phase 1C sends no list: its emptied answer still counts, as it did.
 */
export function mayReplace(incoming, held, known) {
  if (incoming.kind === 'counted' || !held || held.kind === 'blank' || held.kind === incoming.kind) return true;
  if (!Array.isArray(known)) return incoming.kind === 'blank' && held.kind === 'counted';
  return known.slice(0, MAX_MARKS).includes(held.mark);
}
