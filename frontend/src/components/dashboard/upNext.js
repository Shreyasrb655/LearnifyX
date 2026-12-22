// Phase 1B: the dashboard's "today's lesson" and "Up next", for every path (the KNN roadmap answered,
// the ML service did not, or its roadmap was empty). Levels are the page's own knowledge estimate, then
// the one ranking policy (rankTopics.js, the same file as the server's), then the limit. Pure, so
// tests/unit/rank-topics.test.mjs runs it in node.
import { rankTopics } from './rankTopics.js';
import { roadmapReason, shortWhy, topicReason } from './topicReason.js';

/**
 * reco: the API roadmap ({ recommendations, fallback }) or null when it is unavailable.
 * topics: every topic of the student's subjects, with its final { knowledge, level } already set.
 * levelOf(topicId, rec): the final { knowledge, level } of a roadmap topic (the page's estimate).
 */
export function buildUpNext({ reco, topics, levelOf, limit }) {
  // Rows the server added from the profile have no KNN rank; the page's own topics below cover them.
  const fromReco = (reco?.recommendations ?? []).filter((r) => r.source !== 'profile').map((r) => ({
    ...r, ...levelOf(r.topic_id, r), knn_rank: reco.fallback ? null : r.knn_rank ?? r.rank, fromReco: true,
  }));
  const rest = topics.map((t) => ({ ...t, knn_rank: null, fromReco: false }));
  return rankTopics([...fromReco, ...rest], { limit }).map((t) => (t.fromReco ? {
    short: shortWhy(t, reco.fallback),
    topic_id: t.topic_id, name: t.topic_name, subject: t.subject_name, subject_id: t.subject_id,
    reason: roadmapReason(t, t.reason, { fallback: Boolean(reco.fallback) }),
    level: t.level, knowledge: t.knowledge,
  } : {
    topic_id: t.topic_id, name: t.name, subject: t.subject, subject_id: t.subject_id, level: t.level, knowledge: t.knowledge,
    short: shortWhy(t, true),
    reason: topicReason(t).reason,
  }));
}
