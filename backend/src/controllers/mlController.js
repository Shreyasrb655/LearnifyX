import { mlRequest, STUDENT_ML_WAIT_MS } from '../services/mlService.js';
import { cachedMl } from '../services/monitorService.js';
import { ApiError } from '../utils/ApiError.js';
import { evaluationStarts } from '../services/personalise/personaliseService.js';
import { ktStateOrFallback } from '../services/ktStateStore.js';
import { tooNewIds, tooNewRisk } from '../services/riskAge.js';

const studentId = (req) => {
  const id = Number(req.params.studentId);
  if (!Number.isInteger(id) || id < 1) throw ApiError.badRequest('Invalid student id');
  return id;
};

/**
 * GET /api/ml/health
 * Status of the internal ML service and its database connection.
 */
export const getMlHealth = async (req, res) => {
  const data = await mlRequest('/health');
  res.json({ success: true, data });
};

/**
 * GET /api/ml/kt/metrics
 * Knowledge-tracing model info and its held-out AUC/accuracy.
 */
export const getKtMetrics = async (req, res) => {
  const data = await mlRequest('/kt/metrics');
  res.json({ success: true, data });
};

// Final pass A3: with the ML service asleep, the last saved state comes back marked stale ("updating...").
// personalise-fixes 5: pages wait at most STUDENT_ML_WAIT_MS, then get the saved state marked stale.
const ktState = async (id, res) => {
  const data = await ktStateOrFallback(id, () => mlRequest(`/kt/student/${id}/state`, { timeoutMs: STUDENT_ML_WAIT_MS }));
  res.json({ success: true, data });
};

const ktTrajectory = async (id, req, res) => {
  const data = await mlRequest(`/kt/student/${id}/trajectory`, {
    query: { days: req.query.days, points_per_day: req.query.points_per_day },
  });
  res.json({ success: true, data });
};

/**
 * GET /api/ml/kt/students/:studentId/state
 * A student's current knowledge per topic (strong / developing / weak), weakest first.
 */
export const getKtState = async (req, res) => {
  const id = studentId(req);
  // Final pass B2: not the 1-5 minute cache, so the teacher sees the same knowledge as the student right after a test.
  const data = await ktStateOrFallback(id, () => mlRequest(`/kt/student/${id}/state`, { timeoutMs: STUDENT_ML_WAIT_MS }));
  res.json({ success: true, data });
};

/**
 * GET /api/ml/kt/students/:studentId/trajectory
 * A student's per-topic knowledge over time.
 */
export const getKtTrajectory = async (req, res) => {
  const data = await mlRequest(`/kt/student/${studentId(req)}/trajectory`, {
    query: { days: req.query.days, points_per_day: req.query.points_per_day },
  });
  res.json({ success: true, data });
};

/** GET /api/ml/kt/me/state: the signed-in student's own knowledge state. */
export const getMyKtState = (req, res) => ktState(req.user.id, res);

/** GET /api/ml/kt/me/trajectory: the signed-in student's own knowledge over time. */
export const getMyKtTrajectory = (req, res) => ktTrajectory(req.user.id, req, res);

/**
 * GET /api/ml/atrisk/metrics
 * At-risk model (#4) held-out metrics, early-warning check, and the feature-selection report (#8).
 */
export const getAtRiskMetrics = async (req, res) => {
  const data = await mlRequest('/atrisk/metrics');
  res.json({ success: true, data });
};

/**
 * GET /api/ml/atrisk/cohort?include_synthetic=1
 * Every student's risk probability and band, highest first, with their top risk factors.
 */
export const getAtRiskCohort = async (req, res) => {
  const data = await mlRequest('/atrisk/cohort', { query: { include_synthetic: req.query.include_synthetic } });
  // decision #5: students registered under 7 days ago read "Too new to tell" and are counted apart.
  const young = await tooNewIds((data?.students ?? []).map((s) => s.id));
  if (young.size) {
    data.students = data.students.map((s) => (young.has(s.id) ? { ...s, ...tooNewRisk(young.get(s.id)) } : s));
    const counted = data.students.filter((s) => !s.too_new);
    Object.assign(data.summary ?? (data.summary = {}), {
      at_risk: counted.filter((s) => s.at_risk).length,
      high: counted.filter((s) => s.level === 'high').length,
      real_at_risk: counted.filter((s) => s.at_risk && !s.is_synthetic).length,
    });
  }
  if (data) data.summary = { ...(data.summary ?? {}), too_new: young.size };
  res.json({ success: true, data });
};

/**
 * GET /api/ml/atrisk/students/:studentId
 * One student's risk and the signals behind it.
 */
export const getAtRiskStudent = async (req, res) => {
  const id = studentId(req);
  // decision #5: no risk level for a student registered under 7 days ago (the model is not asked).
  const young = await tooNewIds([id]);
  if (young.has(id)) return res.json({ success: true, data: tooNewRisk(young.get(id)) });
  const data = await cachedMl(`/atrisk/student/${id}`);
  res.json({ success: true, data });
};

/** POST /api/ml/atrisk/train: retrain feature selection + the at-risk model in the background. */
export const startAtRiskTraining = async (req, res) => {
  const data = await mlRequest('/atrisk/train', { method: 'POST' });
  res.status(202).json({ success: true, data });
};

/** GET /api/ml/atrisk/train: the background training job's status. */
export const getAtRiskTraining = async (req, res) => {
  const data = await mlRequest('/atrisk/train');
  res.json({ success: true, data });
};

const BAND = { weak: 'Weak', developing: 'Developing', strong: 'Strong' };

/**
 * Phase 13 B: right after the evaluation KT has only seen a couple of answers per topic, so its level
 * says little. Until a topic test (or more answers) arrives, each topic's level shown with the KNN
 * roadmap is the evaluation's starting estimate, and a topic the evaluation put at Strong is left off,
 * as the recommender itself leaves off strong topics. The KNN model and its ranking are unchanged.
 */
export function withEvaluationStarts(data, starts, limit) {
  if (!data || !Array.isArray(data.recommendations)) return data;
  const recs = [];
  for (const r of data.recommendations) {
    const st = starts.get(Number(r.topic_id));
    if (!st) { recs.push(r); continue; }
    if (st.band === 'strong') continue;
    // personalise-fixes 2: drop the ML level sentence; the evaluation's level replaces it.
    const base = String(r.reason ?? '').replace(/ ?It is (one of your weak topics|still developing|not assessed yet|already strong)\.$/, '');
    recs.push({
      ...r, knowledge: st.score, level: st.band, level_source: 'evaluation',
      reason: `${base} Your starting level here is ${BAND[st.band]}, from your evaluation test.`,
    });
  }
  const capped = limit ? recs.slice(0, limit) : recs;
  return { ...data, recommendations: capped.map((r, i) => ({ ...r, rank: i + 1 })) };
}

const recommendations = async (id, req, res) => {
  const limit = Number(req.query.limit) > 0 ? Number(req.query.limit) : null;
  // Ask for a few more, since evaluation-strong topics may drop out.
  // A slow ML service answers 503 in STUDENT_ML_WAIT_MS; the dashboard then orders topics by knowledge.
  const data = await mlRequest(`/reco/student/${id}`, { query: { limit: limit ? limit + 6 : undefined }, timeoutMs: STUDENT_ML_WAIT_MS });
  const starts = await evaluationStarts(id).catch(() => new Map());
  res.json({ success: true, data: withEvaluationStarts(data, starts, limit) });
};

/**
 * GET /api/ml/reco/student/:studentId?limit=5
 * KNN next-topic recommendations for any student, each with a reason (admin).
 */
export const getStudentRecommendations = async (req, res) => {
  const id = studentId(req);
  const limit = Number(req.query.limit) > 0 ? Number(req.query.limit) : null;
  const data = await cachedMl(`/reco/student/${id}`, { limit: limit ? limit + 6 : undefined });
  const starts = await evaluationStarts(id).catch(() => new Map());
  res.json({ success: true, data: withEvaluationStarts(data, starts, limit) });
};

/** GET /api/ml/reco/me: the signed-in student's own next-topic recommendations. */
export const getMyRecommendations = (req, res) => recommendations(req.user.id, req, res);

/** GET /api/ml/reco/metrics: the recommender's held-out evaluation (#14). */
export const getRecoMetrics = async (req, res) => {
  const data = await mlRequest('/reco/metrics');
  res.json({ success: true, data });
};
