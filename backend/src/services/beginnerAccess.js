import { neededAnswers } from '../tasks/logic/meaningful.js';

/**
 * Phase 1C: a student who honestly says "I don't know this yet" is not kept out of the lessons for ever. After this many
 * qualifying evaluations the lessons open provisionally. Nothing is stored about it: it is read from the attempts each
 * time (evaluationGate.js), so an accepted evaluation always comes first.
 */
export const BEGINNER_ATTEMPTS = 2;

/**
 * Does this evaluation count toward it? Handed in by the student (or by their own timer), not by a teacher; not
 * accepted; and at least the share of its questions an accepted one needs was dealt with: a real attempt, or "I don't
 * know this yet" (addressed_count, saved with the hand-in; NULL when nobody said "unsure").
 */
export function qualifies(a) {
  return a.kind === 'evaluation' && a.status === 'abandoned' && a.ended_reason === 'not_accepted' && a.ended_by == null
    && a.completed_at != null && Number(a.total_questions) > 0 && a.addressed_count != null
    && Number(a.addressed_count) >= neededAnswers(Number(a.total_questions));
}

/** { count, since }: how many of these evaluations qualify, and when the one that opened the lessons ended (or null). */
export function beginnerProgress(attempts) {
  const good = attempts.filter(qualifies).sort((x, y) => new Date(x.completed_at) - new Date(y.completed_at) || x.id - y.id);
  return { count: good.length, since: good[BEGINNER_ATTEMPTS - 1]?.completed_at ?? null };
}
