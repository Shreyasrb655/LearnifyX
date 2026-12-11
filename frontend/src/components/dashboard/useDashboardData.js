import { useEvaluationGate } from '../evaluation/evaluationGateContext';
import { useEffect, useState } from 'react';
import { knowledgeService } from '../../services/knowledgeService';
import { rewardService } from '../../services/rewardService';
import { LEVEL_STYLES, fmtKnowledge } from '../knowledge/knowledgeUtils';
import { summarizeKnowledge, topicKnowledge } from '../knowledge/useMyKnowledge';

export const levelStyle = (level) => LEVEL_STYLES.student[level] ?? LEVEL_STYLES.student.unassessed;

/** "Knowledge 54 · Weak", or "Not assessed" (no number) while there is no answer on the topic. */
export const knowledgeLabel = (knowledge, level) =>
  level === 'unassessed' || knowledge == null ? 'Not assessed' : `Knowledge ${fmtKnowledge(knowledge)} · ${levelStyle(level).label}`;

export const STRONG_AT = 80;
export const isStrong = (t) => t.level !== 'unassessed' && t.knowledge != null && t.knowledge >= STRONG_AT;
export const isAllStrong = (topics) => topics.length > 0 && topics.every(isStrong);

// Today's lesson + 3 "Up next" + the rest behind "See full roadmap".
const UP_NEXT = 10;

/** One short line for a roadmap topic: "7 of 12 similar learners · +5 pts". */
export function shortWhy(r, fallback) {
  if (fallback || !r.practised_by) return r.knowledge == null || r.level === 'unassessed' ? 'Not assessed yet' : 'One of your weakest topics';
  const gain = r.mean_gain != null && r.mean_gain > 0 ? ` · +${Math.round(r.mean_gain)} pts` : '';
  return `${r.practised_by} of ${r.k} similar learners${gain}`;
}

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
  const subjects = (mastery?.subjects ?? []).map((s) => {
    const topics = [...s.topics]
      .sort((a, b) => (a.order_index ?? 0) - (b.order_index ?? 0))
      .map((t) => ({ ...t, ...topicKnowledge(k, t.topic_id) }));
    const sum = summarizeKnowledge(topics, k); // same average as the Subjects pages
    return { id: s.subject_id, name: s.subject, topics, practised: sum.started, strong: sum.strong, avg: sum.avg };
  });
  const all = subjects.flatMap((s) => s.topics.map((t) => ({ ...t, subject: s.name, subject_id: s.id })));

  // Up next: the KNN roadmap when it answered, else the weakest topics by knowledge (then the
  // ones not started yet).
  let upNext = [];
  if (reco) {
    // The roadmap's own knowledge is the same model; read it from the page's one estimate anyway
    // so the roadmap, path nodes and today's lesson can never disagree.
    upNext = reco.recommendations.slice(0, UP_NEXT).map((r) => ({
      short: shortWhy(r, reco.fallback),
      topic_id: r.topic_id, name: r.topic_name, subject: r.subject_name, subject_id: r.subject_id, reason: r.reason,
      ...(k ? topicKnowledge(k, r.topic_id) : { level: r.level, knowledge: r.knowledge }),
    }));
  } else if (reco === null) {
    upNext = all
      .filter((t) => t.level !== 'strong')
      .sort((a, b) => (a.knowledge ?? 101) - (b.knowledge ?? 101))
      .slice(0, UP_NEXT)
      .map((t) => ({
        topic_id: t.topic_id, name: t.name, subject: t.subject, subject_id: t.subject_id, level: t.level, knowledge: t.knowledge,
        short: shortWhy(t, true),
        reason: t.knowledge == null ? 'You have not started this topic yet.' : 'One of your weakest topics right now, so it comes first.',
      }));
  }

  // logic-fixes 2.5: "every topic is strong" only when every topic really is (>= 80).
  const allStrong = isAllStrong(all);
  // An empty roadmap (a new student, or nothing left in it) still gives next steps: the weakest topics.
  if (reco !== undefined && !upNext.length && !allStrong) {
    upNext = all
      .filter((t) => !isStrong(t))
      .sort((a, b) => (a.knowledge ?? 101) - (b.knowledge ?? 101))
      .slice(0, UP_NEXT)
      .map((t) => ({
        topic_id: t.topic_id, name: t.name, subject: t.subject, subject_id: t.subject_id, level: t.level, knowledge: t.knowledge,
        short: shortWhy(t, true),
        reason: t.knowledge == null ? 'You have not been assessed on this topic yet.' : 'One of your weakest topics right now, so it comes first.',
      }));
  }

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
