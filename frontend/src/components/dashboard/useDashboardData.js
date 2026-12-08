import { useEffect, useState } from 'react';
import { knowledgeService } from '../../services/knowledgeService';
import { rewardService } from '../../services/rewardService';
import { LEVEL_STYLES } from '../knowledge/knowledgeUtils';

export const levelStyle = (level) => LEVEL_STYLES.student[level] ?? LEVEL_STYLES.student.unassessed;

const UP_NEXT = 6;

// Phase 15 Part 2: what the redesigned dashboards show, from data the old dashboard already used:
// GET /assessments/mastery (passed in), the KNN roadmap (GET /ml/reco/me) and rewards (GET /rewards).
// Nothing new is computed on the server. reco/rewards: undefined = loading, null = unavailable.
export function useDashboardData(mastery) {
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

  const evalDone = (mastery?.tests_completed?.evaluation ?? 0) > 0;
  const subjects = (mastery?.subjects ?? []).map((s) => {
    const topics = [...s.topics].sort((a, b) => (a.order_index ?? 0) - (b.order_index ?? 0));
    const assessed = topics.filter((t) => t.state !== 'unassessed');
    return {
      id: s.subject_id,
      name: s.subject,
      topics,
      practised: assessed.length,
      strong: topics.filter((t) => t.state === 'strong').length,
      avg: assessed.length ? Math.round(assessed.reduce((n, t) => n + t.mastery_score, 0) / assessed.length) : null,
    };
  });
  const all = subjects.flatMap((s) => s.topics.map((t) => ({ ...t, subject: s.name, subject_id: s.id })));

  // Up next: the KNN roadmap when it answered, else the diagnostic roadmap (the same rule as the
  // roadmap card: not-yet-strong topics, weakest evaluation score first).
  let upNext = [];
  if (reco) {
    upNext = reco.recommendations.slice(0, UP_NEXT).map((r) => ({
      topic_id: r.topic_id, name: r.topic_name, subject: r.subject_name, level: r.level, knowledge: r.knowledge, reason: r.reason,
    }));
  } else if (reco === null) {
    const diag = (t) => t.evaluation_score ?? Infinity;
    upNext = all
      .filter((t) => t.state !== 'strong' && (t.evaluation_score !== null || t.state !== 'unassessed'))
      .sort((a, b) => diag(a) - diag(b) || a.mastery_score - b.mastery_score)
      .slice(0, UP_NEXT)
      .map((t) => ({
        topic_id: t.topic_id, name: t.name, subject: t.subject,
        level: t.state === 'unassessed' ? 'unassessed' : t.state, knowledge: t.state === 'unassessed' ? null : t.mastery_score,
        reason: 'Your weakest topic from the evaluation, so it comes first.',
      }));
  }

  return {
    loading: reco === undefined,
    evalDone,
    subjects,
    topics: all,
    upNext,
    next: upNext[0] ?? null,
    neighbours: reco?.neighbours?.k ?? null,
    rewards,
  };
}
