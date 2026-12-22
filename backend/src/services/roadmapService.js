// Phase 1B: the KNN roadmap the API returns (student and admin alike). The levels are resolved first,
// from the same estimate the dashboard shows, then the one ranking policy (rankTopics.js) orders them,
// and the limit comes last. The KNN model, its ranking inside a level and its saved metrics are unchanged.
import pool from '../config/database.js';
import { rankTopics } from './personalise/rankTopics.js';

const BAND = { weak: 'Weak', developing: 'Developing', strong: 'Strong' };
// The ML service's level sentences (knn.level_sentence), replaced so the reason matches the final level.
const ML_LEVEL_TAIL = / ?It is (one of your weak topics|still developing|not assessed yet|already strong)\.$/;
const LEVEL_SENTENCE = {
  weak: 'It is one of your weak topics.',
  developing: 'It is still developing.',
  unassessed: 'It is not assessed yet.',
};

/** The topics of the student's own subjects: the dashboard's catalogue (assessmentService.getMasteryOverview). */
export async function eligibleTopics(userId, conn = pool) {
  const [[me]] = await conn.execute('SELECT branch, semester, cycle FROM users WHERE id = ?', [userId]);
  if (!me?.branch || !me?.semester) return [];
  const early = Number(me.semester) <= 2;
  const [rows] = await conn.execute(
    `SELECT t.id AS topic_id, t.name AS topic_name, s.id AS subject_id, s.name AS subject_name
       FROM topics t JOIN subjects s ON s.id = t.subject_id
      WHERE s.branch = ? AND ${early ? 's.semester IS NULL AND s.cycle = ?' : 's.semester = ? AND s.cycle IS NULL'}
      ORDER BY t.id`,
    [me.branch, early ? me.cycle : me.semester]);
  return rows.map((r) => ({ ...r, topic_id: Number(r.topic_id), subject_id: Number(r.subject_id) }));
}

/**
 * Pure. data: the ML service's /reco answer. Options:
 *   current:  Map(topicId -> { knowledge, level, source }) from the knowledge state the pages show (null if unknown)
 *   starts:   Map(topicId -> { score, band }) evaluation starting levels (used when `current` is null)
 *   eligible: the student's catalogue ([{ topic_id, topic_name, subject_id, subject_name }])
 *   limit:    applied last
 * A topic the model did not list (or listed past its own cap) is added from the profile, unranked, and its
 * reason never claims similar learners.
 */
export function resolveRoadmap(data, { current = null, starts = new Map(), eligible = [], limit = null } = {}) {
  // "no_profile" (too little evidence for KNN) stays empty: the dashboard then ranks the catalogue itself.
  if (!data || !Array.isArray(data.recommendations) || (data.status && data.status !== 'ok')) return data;
  const knnOrder = !data.fallback; // a weakest-first fallback is not a KNN order
  const levelOf = (id, own) => {
    if (current) {
      const t = current.get(id);
      // Not assessed keeps no number, even when the model holds a prior for it.
      return !t || t.level === 'unassessed' || t.knowledge == null ? { knowledge: null, level: 'unassessed' } : t;
    }
    const st = starts.get(id);
    if (st) return { knowledge: st.score, level: st.band, source: 'evaluation' };
    return own;
  };
  const rows = data.recommendations.map((r) => {
    const id = Number(r.topic_id);
    const lv = levelOf(id, { knowledge: r.knowledge, level: r.level });
    const fromEval = lv.source === 'evaluation';
    const base = String(r.reason ?? '').replace(ML_LEVEL_TAIL, '').replace(/ ?Your starting level here is \w+, from your evaluation test\.$/, '');
    const level = lv.level ?? 'unassessed';
    return {
      ...r, topic_id: id, knn_rank: knnOrder ? Number(r.rank) : null, knowledge: lv.knowledge ?? null, level,
      ...(fromEval ? { level_source: 'evaluation' } : {}),
      reason: fromEval && BAND[level] ? `${base} Your starting level here is ${BAND[level]}, from your evaluation test.` : `${base} ${LEVEL_SENTENCE[level] ?? ''}`.trim(),
    };
  });
  const listed = new Set(rows.map((r) => r.topic_id));
  for (const t of eligible) {
    if (listed.has(t.topic_id)) continue;
    const lv = levelOf(t.topic_id, { knowledge: null, level: 'unassessed' });
    const level = lv.level ?? 'unassessed';
    rows.push({
      ...t, knowledge: lv.knowledge ?? null, level, knn_rank: null, source: 'profile',
      practised_by: 0, improved_by: 0, k: data.neighbours?.k ?? 0, score: null, expected_gain: null, mean_gain: null, next_share: null,
      reason: `Not in the similar-learner roadmap yet. ${LEVEL_SENTENCE[level] ?? ''}`.trim(),
    });
  }
  return { ...data, recommendations: rankTopics(rows, { limit }).map(({ group, ...r }) => r) };
}
