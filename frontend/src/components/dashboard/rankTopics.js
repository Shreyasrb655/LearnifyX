// Phase 1B: the one ranking policy for "what to learn next" (the API roadmap, the dashboard and its
// fallbacks). Pure, no imports: scripts/sync_task_logic.mjs copies this file to the frontend
// (frontend/src/components/dashboard/rankTopics.js) and the copies must stay identical.
//
// Order of operations (the caller has already resolved every topic's CURRENT level):
//   1. one entry per topic id (the first one wins),
//   2. group by level: Weak (< 62), then Developing (62 to < 80), then Not assessed (no evidence);
//      Strong (>= 80) is left out. A known 0 is Weak; no evidence is never read as 0.
//   3. inside a group: the KNN order (`knn_rank`), unranked topics after ranked ones, ties and unranked
//      by lower knowledge, then by topic id,
//   4. the limit last, ranks renumbered from 1.

export const RANK_WEAK_BELOW = 62; // profileRules.KT_WEAK_BELOW
export const RANK_STRONG_FROM = 80; // profileRules.KT_STRONG_FROM
const GROUP = { weak: 0, developing: 1, unassessed: 2 };

const known = (v) => v !== null && v !== undefined && v !== '' && Number.isFinite(Number(v));

/** 'weak' | 'developing' | 'unassessed' | 'strong' from a resolved topic ({ knowledge, level }). */
export function rankLevel(t) {
  if (t?.level === 'unassessed' || !known(t?.knowledge)) return 'unassessed';
  const k = Number(t.knowledge);
  return k >= RANK_STRONG_FROM ? 'strong' : k >= RANK_WEAK_BELOW ? 'developing' : 'weak';
}

/**
 * topics: [{ topic_id, knowledge (number or null), level?, knn_rank? (1 = the model's first), ...any }]
 * Returns the kept topics in order, each with `group` and a new `rank` (1..n); other fields are kept.
 */
export function rankTopics(topics, { limit = null } = {}) {
  const seen = new Set();
  const rows = [];
  for (const t of topics ?? []) {
    const id = Number(t?.topic_id);
    if (!Number.isInteger(id) || seen.has(id)) continue;
    seen.add(id);
    const group = rankLevel(t);
    if (group === 'strong') continue;
    const r = Number(t.knn_rank);
    rows.push({ t, id, group, knn: t.knn_rank != null && Number.isFinite(r) ? r : null, k: known(t.knowledge) ? Number(t.knowledge) : null });
  }
  rows.sort((a, b) => GROUP[a.group] - GROUP[b.group]
    || (a.knn === null) - (b.knn === null)
    || (a.knn ?? 0) - (b.knn ?? 0)
    || (a.k ?? Infinity) - (b.k ?? Infinity)
    || a.id - b.id);
  const kept = Number(limit) > 0 ? rows.slice(0, Number(limit)) : rows;
  return kept.map(({ t, group }, i) => ({ ...t, group, rank: i + 1 }));
}
