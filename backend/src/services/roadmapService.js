// Phase 1B: the KNN roadmap the API returns (student and admin alike). The levels are resolved first,
// from the same estimate the dashboard shows, then the one ranking policy (rankTopics.js) orders them,
// and the limit comes last. The KNN model, its ranking inside a level and its saved metrics are unchanged.
import pool from '../config/database.js';
import { ApiError } from '../utils/ApiError.js';
import { rankLevel, rankTopics } from './personalise/rankTopics.js';

const BAND = { weak: 'Weak', developing: 'Developing', strong: 'Strong' };
// The ML service's level sentences (knn.level_sentence), replaced so the reason matches the final level.
const ML_LEVEL_TAIL = / ?It is (one of your weak topics|still developing|not assessed yet|already strong)\.$/;
const LEVEL_SENTENCE = {
  weak: 'It is one of your weak topics.',
  developing: 'It is still developing.',
  unassessed: 'It is not assessed yet.',
};

/**
 * The student's CURRENT topics (branch + semester, or cycle in semesters 1-2, as subjectService.getMine):
 * the one list for the roadmap and the dashboard (assessmentService.getMasteryOverview). An empty list is
 * an answer (no topics there yet); a failed lookup throws.
 */
export async function eligibleTopics(userId, conn = pool) {
  const [[me]] = await conn.execute('SELECT branch, semester, cycle FROM users WHERE id = ?', [userId]);
  if (!me?.branch || !me?.semester) return [];
  const early = Number(me.semester) <= 2;
  const [rows] = await conn.execute(
    `SELECT t.id AS topic_id, t.name AS topic_name, t.order_index, s.id AS subject_id, s.name AS subject_name
       FROM topics t JOIN subjects s ON s.id = t.subject_id
      WHERE s.branch = ? AND ${early ? 's.semester IS NULL AND s.cycle = ?' : 's.semester = ? AND s.cycle IS NULL'}
      ORDER BY t.id`,
    [me.branch, early ? me.cycle : me.semester]);
  return rows.map((r) => ({ ...r, topic_id: Number(r.topic_id), subject_id: Number(r.subject_id) }));
}

/**
 * Pure. data: the ML service's /reco answer. Options:
 *   eligible: the student's current topics ([{ topic_id, topic_name, subject_id, subject_name }]), required:
 *             without it (a failed lookup) nothing can be checked, so it throws the "unavailable" 503
 *   current:  Map(topicId -> { knowledge, level, source }) from the knowledge state the pages show (null if unknown)
 *   starts:   Map(topicId -> { score, band }) evaluation starting levels (used when `current` is null)
 *   limit:    applied last
 * The rows are the current topics, with the model's rank and reason attached where it has one. The model also
 * lists topics the student answered before a branch or semester change; those are dropped before ranking. A
 * topic the model did not list (or listed past its own cap) stays unranked, and its reason never claims
 * similar learners. `catalogue` tells an empty list apart: no current topics, or all of them strong.
 */
export function resolveRoadmap(data, { eligible = null, current = null, starts = new Map(), limit = null } = {}) {
  if (!data || !Array.isArray(data.recommendations)) return data;
  if (!Array.isArray(eligible)) throw new ApiError(503, 'Recommendations are unavailable right now. Try again in a minute.');
  const listed = new Map();
  for (const r of data.recommendations) if (!listed.has(Number(r.topic_id))) listed.set(Number(r.topic_id), r);
  const levelOf = (id, own) => {
    if (current) {
      const t = current.get(id);
      // Not assessed keeps no number, even when the model holds a prior for it.
      return !t || t.level === 'unassessed' || t.knowledge == null ? { knowledge: null, level: 'unassessed' } : t;
    }
    const st = starts.get(id);
    if (st) return { knowledge: st.score, level: st.band, source: 'evaluation' };
    return own ? { knowledge: own.knowledge, level: own.level } : { knowledge: null, level: 'unassessed' };
  };
  const topics = eligible.map(({ order_index, ...t }) => {
    const id = Number(t.topic_id);
    return { t: { ...t, topic_id: id }, r: listed.get(id) ?? null, lv: levelOf(id, listed.get(id)) };
  });
  const catalogue = { current: topics.length, strong: topics.filter(({ lv }) => rankLevel(lv) === 'strong').length };
  // "no_profile" (too little evidence for KNN) stays empty: the dashboard then ranks the current topics itself.
  if (data.status && data.status !== 'ok') return { ...data, catalogue };

  const knnOrder = !data.fallback; // a weakest-first fallback is not a KNN order
  const rows = topics.map(({ t, r, lv }) => {
    const level = lv.level ?? 'unassessed';
    if (!r) {
      return {
        ...t, knowledge: lv.knowledge ?? null, level, knn_rank: null, source: 'profile',
        practised_by: 0, improved_by: 0, k: data.neighbours?.k ?? 0, score: null, expected_gain: null, mean_gain: null, next_share: null,
        reason: `Not in the similar-learner roadmap yet. ${LEVEL_SENTENCE[level] ?? ''}`.trim(),
      };
    }
    const fromEval = lv.source === 'evaluation';
    const base = String(r.reason ?? '').replace(ML_LEVEL_TAIL, '').replace(/ ?Your starting level here is \w+, from your evaluation test\.$/, '');
    return {
      ...r, ...t, knn_rank: knnOrder ? Number(r.rank) : null, knowledge: lv.knowledge ?? null, level,
      ...(fromEval ? { level_source: 'evaluation' } : {}),
      reason: fromEval && BAND[level] ? `${base} Your starting level here is ${BAND[level]}, from your evaluation test.` : `${base} ${LEVEL_SENTENCE[level] ?? ''}`.trim(),
    };
  });
  return { ...data, catalogue, recommendations: rankTopics(rows, { limit }).map(({ group, ...r }) => r) };
}
