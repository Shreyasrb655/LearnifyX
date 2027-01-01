// Level of the evaluation test -> level of a story lesson (0, 1, 2), and which topic a story lesson belongs to.
export const STORY_LEVEL = { dont_know: 0, average: 1, strong: 2 };
export const STORY_OF = { 'SQL and Relational Algebra': ['join', 'INNER and LEFT JOIN'], 'Problem Solving and Search': ['search', 'BFS and DFS'] };
/** overview of the server -> { join: {level, name}, search: {...} } for the subjects that are finished. */
export function storyLevels(overview) {
  const out = {};
  for (const t of (overview?.subjects ?? []).flatMap((s) => s.result?.topics ?? [])) if (STORY_OF[t.name]) out[STORY_OF[t.name][0]] = { level: STORY_LEVEL[t.level], name: t.level_name };
  return out;
}
/** Is there anything to send? */
export const isReady = (q, a) => (q.mode === 'slider' ? typeof a === 'number' : q.mode === 'place' ? q.visual.cards.every((c) => a?.[c.id]) : Array.isArray(a) && a.length > 0);
