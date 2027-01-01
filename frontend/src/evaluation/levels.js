// Level of the evaluation test -> bars of the picture, and which story lesson belongs to a topic. At which level a story lesson
// starts is not decided here: the server says it (GET /subject-evaluation/story).
export const BARS = { dont_know: 0, average: 1, strong: 2 };
export const STORY_OF = { 'SQL and Relational Algebra': ['join', 'INNER and LEFT JOIN'], 'Problem Solving and Search': ['search', 'BFS and DFS'] };

/** A tap on something. Where the question asks for one thing, the new one takes the place of the old one. A second tap takes it back. */
export const pickOne = (q, answer = [], id) => (answer.includes(id) ? answer.filter((x) => x !== id) : q?.visual.count === 1 ? [id] : [...answer, id]);
/** Is there an answer to send? */
export function isReady(q, a) {
  if (q.mode === 'slider') return typeof a === 'number';
  if (q.mode === 'place') return q.visual.cards.every((c) => a?.[c.id]);
  return Array.isArray(a) && a.length > 0 && (!q.visual.count || a.length === q.visual.count);
}
