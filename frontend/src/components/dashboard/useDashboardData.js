import { useEvaluationGate } from '../evaluation/evaluationGateContext';
import { useEffect, useState } from 'react';
import { knowledgeService } from '../../services/knowledgeService';
import { rewardService } from '../../services/rewardService';
import { LEVEL_STYLES, fmtKnowledge } from '../knowledge/knowledgeUtils';
import { summarizeKnowledge, topicKnowledge } from '../knowledge/useMyKnowledge';
import { shortWhy } from './topicReason';
import { buildUpNext, currentSubjects } from './upNext';

export const levelStyle = (level) => LEVEL_STYLES.student[level] ?? LEVEL_STYLES.student.unassessed;

/** "Knowledge 54 · Weak", or "Not assessed" (no number) while there is no answer on the topic. */
export const knowledgeLabel = (knowledge, level) =>
  level === 'unassessed' || knowledge == null ? 'Not assessed' : `Knowledge ${fmtKnowledge(knowledge)} · ${levelStyle(level).label}`;

export const STRONG_AT = 80;
export const isStrong = (t) => t.level !== 'unassessed' && t.knowledge != null && t.knowledge >= STRONG_AT;
export const isAllStrong = (topics) => topics.length > 0 && topics.every(isStrong);

// Today's lesson + 3 "Up next" + the rest behind "See full roadmap".
const UP_NEXT = 10;

// One short line for a roadmap topic (topicReason.js, so node tests can read it).
export { shortWhy };

// Phase 15 Part 2: what the dashboard shows, from data the old dashboard already used:
// GET /assessments/mastery (passed in, for the subjects, topics and the evaluation gate), the
// knowledge estimate per topic (passed in, see useMyKnowledge), the KNN roadmap (GET /ml/reco/me)
// and rewards (GET /rewards). Every per-topic number is the knowledge estimate.
// reco/rewards: undefined = loading, null = unavailable.
export function useDashboardData(mastery, k) {
  const gate = useEvaluationGate().status;
  const [reco, setReco] = useState(undefined);
  const [rewards, setRewards] = useState(undefined);

  useEffect(() => {
    let alive = true;
    knowledgeService.myRecommendations(UP_NEXT)
      .then((r) => { if (alive) setReco(r.status === 'ok' && r.recommendations.length ? r : null); })
      .catch(() => { if (alive) setReco(null); });
    rewardService.get()
      .then((r) => { if (alive) setRewards(r); })
      .catch(() => { if (alive) setRewards(null); });
    return () => { alive = false; };
  }, []);

  // eval-gate: students exempted for their history, and those whose branch/semester has no
  // evaluation yet, get their path as if they had taken it (the gate let them through).
  const evalDone = (mastery?.tests_completed?.evaluation ?? 0) > 0 || gate?.reason === 'exempt' || gate?.reason === 'no_content';
  // Phase 1 corrections: only the student's current topics. Those of an earlier semester are on Progress.
  const subjects = (currentSubjects(mastery) ?? []).map((s) => {
    const topics = [...s.topics]
      .sort((a, b) => (a.order_index ?? 0) - (b.order_index ?? 0))
      .map((t) => ({ ...t, ...topicKnowledge(k, t.topic_id) }));
    const sum = summarizeKnowledge(topics, k); // same average as the Subjects pages
    return { id: s.subject_id, name: s.subject, topics, practised: sum.started, strong: sum.strong, avg: sum.avg };
  });
  const all = subjects.flatMap((s) => s.topics.map((t) => ({ ...t, subject: s.name, subject_id: s.id })));

  // logic-fixes 2.5: "every topic is strong" only when every topic really is (>= 80).
  const allStrong = isAllStrong(all);
  // Phase 1B: Up next is the student's current topics with the KNN roadmap's rank and reasons, ranked by
  // the one policy (weak, then developing, then not assessed; the KNN order inside a level) on the page's
  // own final levels, then cut to the limit. The same function covers "ML unavailable" and "empty roadmap".
  // The roadmap's own knowledge is the same model; read it from the page's one estimate anyway, so the
  // roadmap, path nodes and today's lesson can never disagree.
  const upNext = reco === undefined || allStrong ? [] : buildUpNext({
    reco, topics: all, limit: UP_NEXT,
    levelOf: (id, r) => (k ? topicKnowledge(k, id) : { level: r.level, knowledge: r.knowledge }),
  });

  return {
    allStrong,
    loading: reco === undefined,
    evalDone,
    gateNotice: gate?.reason === 'no_content' ? gate.notice : null,
    stale: Boolean(k?.stale),
    subjects,
    topics: all,
    upNext,
    next: upNext[0] ?? null,
    neighbours: reco?.neighbours?.k ?? null,
    rewards,
  };
}
