// Join a subject's topics with the user's mastery rows from /assessments/mastery.

// Weak-first: what needs work comes first, unassessed before strong so it gets picked up.
const STATE_ORDER = { weak: 0, developing: 1, unassessed: 2, strong: 3 };

/** topic_id -> mastery row, across every subject in a /assessments/mastery payload. */
export function masteryByTopic(mastery) {
  const map = new Map();
  for (const s of mastery?.subjects ?? []) for (const t of s.topics) map.set(t.topic_id, t);
  return map;
}

/** Topics with { state, mastery_score } attached; topics without a mastery row are unassessed. */
export function withMastery(topics, byTopic) {
  return topics.map((t) => {
    const m = byTopic.get(t.id);
    return { ...t, state: m?.state ?? 'unassessed', mastery_score: m && m.state !== 'unassessed' ? m.mastery_score : null };
  });
}

export function sortWeakFirst(topics) {
  return [...topics].sort(
    (a, b) =>
      STATE_ORDER[a.state] - STATE_ORDER[b.state] ||
      (a.mastery_score ?? 0) - (b.mastery_score ?? 0) ||
      a.order_index - b.order_index ||
      a.id - b.id
  );
}

/** Avg mastery over assessed topics (null when none are assessed) plus per-state counts. */
export function summarize(topics) {
  const assessed = topics.filter((t) => t.state !== 'unassessed');
  const count = (state) => topics.filter((t) => t.state === state).length;
  return {
    topicCount: topics.length,
    assessedCount: assessed.length,
    avgMastery: assessed.length ? Math.round(assessed.reduce((sum, t) => sum + t.mastery_score, 0) / assessed.length) : null,
    weak: count('weak'),
    developing: count('developing'),
    strong: count('strong'),
  };
}
