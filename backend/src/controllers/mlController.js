import { mlRequest, STUDENT_ML_WAIT_MS } from '../services/mlService.js';
import { cachedMl } from '../services/monitorService.js';
import { ApiError } from '../utils/ApiError.js';
import { evaluationStarts } from '../services/personalise/personaliseService.js';
import { ktStateOrFallback } from '../services/ktStateStore.js';
import { eligibleTopics, resolveRoadmap } from '../services/roadmapService.js';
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

const RECO_DEFAULT_LIMIT = 5; // the ML service's own default
const RECO_ALL = 11; // ml-service reco/api.py MAX_LIMIT: always ask for every candidate, the limit is applied here

/**
 * Phase 1B: the KNN roadmap of one student, the same for the student and the teacher. Every topic's level
 * is resolved first (the knowledge state the pages show, evaluation starts included), topics the model did
 * not list are added from the student's catalogue, one policy ranks them (weak, developing, not assessed)
 * and the limit comes last. The KNN model and its order inside a level are unchanged. Not cached, so a
 * teacher sees the student's own order right after a test (as with the knowledge state).
 * A slow ML service answers 503 in STUDENT_ML_WAIT_MS; the dashboard then ranks the topics itself.
 */
async function roadmap(id, req) {
  const limit = Number(req.query.limit) > 0 ? Number(req.query.limit) : RECO_DEFAULT_LIMIT;
  const wait = { timeoutMs: STUDENT_ML_WAIT_MS };
  const [data, state, starts, eligible] = await Promise.all([
    mlRequest(`/reco/student/${id}`, { query: { limit: RECO_ALL }, ...wait }),
    ktStateOrFallback(id, () => mlRequest(`/kt/student/${id}/state`, wait)).catch(() => null),
    evaluationStarts(id).catch(() => new Map()),
    // Without the catalogue the model's own rows are still ranked; the dashboard adds the missing topics itself.
    eligibleTopics(id).catch((err) => { console.error('[roadmap] catalogue unavailable:', err.message); return []; }),
  ]);
  const current = Array.isArray(state?.topics) ? new Map(state.topics.map((t) => [Number(t.topic_id), t])) : null;
  return resolveRoadmap(data, { current, starts, eligible, limit });
}

/**
 * GET /api/ml/reco/student/:studentId?limit=5
 * KNN next-topic recommendations for any student, each with a reason (admin).
 */
export const getStudentRecommendations = async (req, res) => {
  res.json({ success: true, data: await roadmap(studentId(req), req) });
};

/** GET /api/ml/reco/me: the signed-in student's own next-topic recommendations. */
export const getMyRecommendations = async (req, res) => {
  res.json({ success: true, data: await roadmap(req.user.id, req) });
};

/** GET /api/ml/reco/metrics: the recommender's held-out evaluation (#14). */
export const getRecoMetrics = async (req, res) => {
  const data = await mlRequest('/reco/metrics');
  res.json({ success: true, data });
};
