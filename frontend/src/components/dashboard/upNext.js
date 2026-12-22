// Phase 1B: the dashboard's "today's lesson" and "Up next", for every path (the KNN roadmap answered,
// the ML service did not, or its roadmap was empty). Levels are the page's own knowledge estimate, then
// the one ranking policy (rankTopics.js, the same file as the server's), then the limit. Pure, so
// tests/unit/rank-topics.test.mjs runs it in node.
import { rankTopics } from './rankTopics.js';
import { roadmapReason, shortWhy, topicReason } from './topicReason.js';

/**
 * The student's subjects with only their CURRENT topics. GET /assessments/mastery also returns the topics
 * of an earlier branch or semester (Progress shows them); `current_topic_ids` marks the ones to study now.
 * undefined = still loading, null = the answer has no such list (unavailable), [] = no topics yet.
 */
export function currentSubjects(mastery) {
  if (mastery === undefined) return undefined;
  if (!Array.isArray(mastery?.current_topic_ids)) return null;
  const now = new Set(mastery.current_topic_ids.map(Number));
  return (mastery.subjects ?? [])
    .map((s) => ({ ...s, topics: s.topics.filter((t) => now.has(Number(t.topic_id))) }))
    .filter((s) => s.topics.length > 0);
}

/** The ids of the lessons a list puts on screen: the first one, then the first of every other subject (its tab). */
export function shownLessons(upNext) {
  const bySubject = new Map();
  for (const t of upNext) if (!bySubject.has(t.subject_id)) bySubject.set(t.subject_id, t.topic_id);
  return [...bySubject.values()];
}

/**
 * reco: the API roadmap ({ recommendations, fallback }) or null when it is unavailable.
 * topics: the student's topics, with their final { knowledge, level } already set.
 * currentIds: the ids to study now (default: all of `topics`). Everything else, in the roadmap or in
 *   `topics`, is dropped before ranking, so a cached or unchecked roadmap row is never shown.
 * keep: topic ids that stay in front, in this order (the lessons already on screen when a late roadmap
 *   arrives): only their reasons and the rest of the list may change. A topic that is not listed is not added.
 * levelOf(topicId, rec): the final { knowledge, level } of a roadmap topic (the page's estimate).
 */
export function buildUpNext({ reco, topics, currentIds = topics.map((t) => t.topic_id), levelOf, limit, keep = [] }) {
  const now = new Set(currentIds.map(Number));
  const byId = new Map();
  for (const r of reco?.recommendations ?? []) {
    // Rows the server added from the profile have no KNN rank; the page's own topics cover them.
    if (r.source !== 'profile' && !byId.has(Number(r.topic_id))) byId.set(Number(r.topic_id), r);
  }
  const rows = topics.filter((t) => now.has(Number(t.topic_id))).map((t) => {
    const id = Number(t.topic_id); const r = byId.get(id);
    return r
      ? { ...r, ...levelOf(id, r), topic_id: id, page: t, knn_rank: reco.fallback ? null : r.knn_rank ?? r.rank, fromReco: true }
      : { ...t, topic_id: id, page: t, knn_rank: null, fromReco: false };
  });
  const ranked = rankTopics(rows);
  const kept = keep.map((id) => ranked.find((t) => t.topic_id === Number(id))).filter(Boolean);
  const list = [...kept, ...ranked.filter((t) => !kept.includes(t))];
  return (Number(limit) > 0 ? list.slice(0, Number(limit)) : list).map((t) => ({
    // Names and subjects are the page's own, never the roadmap's copy.
    topic_id: t.topic_id, name: t.page.name, subject: t.page.subject, subject_id: t.page.subject_id, level: t.level, knowledge: t.knowledge,
    short: shortWhy(t, t.fromReco ? reco.fallback : true),
    reason: t.fromReco ? roadmapReason(t, t.reason, { fallback: Boolean(reco.fallback) }) : topicReason(t).reason,
  }));
}
