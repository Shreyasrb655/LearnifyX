import { useEvaluationGate, useNoScore } from '../evaluation/evaluationGateContext';
import { useEffect, useState } from 'react';
import { rewardService } from '../../services/rewardService';
import { LEVEL_STYLES, fmtKnowledge } from '../knowledge/knowledgeUtils';
import { summarizeKnowledge, topicKnowledge } from '../knowledge/useMyKnowledge';
import { shortWhy } from './topicReason';
import { buildUpNext, currentSubjects, shownLessons } from './upNext';

export const levelStyle = (level) => LEVEL_STYLES.student[level] ?? LEVEL_STYLES.student.unassessed;

/** "Knowledge 54 · Weak", or "Not assessed" (no number) while there is no answer on the topic. */
export const knowledgeLabel = (knowledge, level, none = 'Not assessed') =>
  level === 'unassessed' || knowledge == null ? none : `Knowledge ${fmtKnowledge(knowledge)} · ${levelStyle(level).label}`;

export const STRONG_AT = 80;
export const isStrong = (t) => t.level !== 'unassessed' && t.knowledge != null && t.knowledge >= STRONG_AT;
export const isAllStrong = (topics) => topics.length > 0 && topics.every(isStrong);

// Today's lesson + 3 "Up next" + the rest behind "See full roadmap".
export const UP_NEXT = 10;

// One short line for a roadmap topic (topicReason.js, so node tests can read it).
export { shortWhy };

// Phase 15 Part 2: what the dashboard shows, from data the old dashboard already used:
// GET /assessments/mastery (passed in, for the subjects, topics and the evaluation gate), the
// knowledge estimate per topic (passed in, see useMyKnowledge), the KNN roadmap (GET /ml/reco/me, passed in)
// and rewards (GET /rewards). Every per-topic number is the knowledge estimate.
// reco/rewards: undefined = loading, null = unavailable.
//
// Saved knowledge (k.stale) means the ML service is slow or down, so the page does not wait for the roadmap:
// its own ranking shows at once, and a roadmap that arrives later adds reasons and reorders the rest, but the
// lessons already on screen stay until the next load. mastery and k do not change while this is mounted.
export function useDashboardData(mastery, k, reco) {
  const gate = useEvaluationGate().status;
  const noScore = useNoScore();
  const [early] = useState(reco === undefined && Boolean(k?.stale)); // shown before the roadmap arrived
  const [rewards, setRewards] = useState(undefined);

  useEffect(() => {
    let alive = true;
    rewardService.get()
      .then((r) => { if (alive) setRewards(r); })
      .catch(() => { if (alive) setRewards(null); });
    return () => { alive = false; };
  }, []);

  // eval-gate: students exempted for their history, and those whose branch/semester has no
  // evaluation yet, get their path as if they had taken it (the gate let them through).
  const evalDone = (mastery?.tests_completed?.evaluation ?? 0) > 0 || gate?.reason === 'exempt' || gate?.reason === 'no_content'
    || (Boolean(gate?.subject_tests) && gate?.reason === 'done'); // the new evaluation: one finished subject opens the lessons
  // Phase 1C: a beginner may learn without it. The evaluation stays open for them, so evalDone stays false.
  const beginner = !evalDone && gate?.reason === 'beginner';
  const canLearn = evalDone || beginner;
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
  const loading = reco === undefined && !early;
  const rank = (from, keep, limit = UP_NEXT) => buildUpNext({
    reco: from, topics: all, limit, keep,
    levelOf: (id, r) => (k ? topicKnowledge(k, id) : { level: r.level, knowledge: r.knowledge }),
  });
  const upNext = loading || allStrong ? [] : rank(reco ?? null, early ? shownLessons(rank(null, [], null)) : []);

  // The new evaluation: the reason says the level of the test where there is no learning score yet.
  const withLevel = (t) => (gate?.subject_tests && t.knowledge == null ? { ...t, short: noScore(t.topic_id), reason: gate.topic_levels?.[t.topic_id] ? 'From your evaluation test. Steve teaches this topic for your level.' : 'There is no score for this topic yet.' } : t);
  return {
    allStrong,
    loading,
    evalDone,
    beginner,
    canLearn,
    gateNotice: gate?.reason === 'no_content' ? gate.notice : null,
    stale: Boolean(k?.stale),
    subjects,
    topics: all,
    upNext,
    withLevel,
    next: upNext[0] ?? null,
    neighbours: reco?.neighbours?.k ?? null,
    rewards,
  };
}
