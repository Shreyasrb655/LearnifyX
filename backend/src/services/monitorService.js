import pool from '../config/database.js';
import { mlRequest } from './mlService.js';

// Engagement = share of the last ENGAGEMENT_DAYS days with any learning activity
// (a completed assessment or a study session). Observed behaviour only, never sim_labels.
const ENGAGEMENT_DAYS = 14;
// A topic needs attention when at least this share of the students assessed on it are weak in it.
const ATTENTION_WEAK_SHARE = 2 / 3;

/**
 * Per-student activity stats for the admin monitoring hub. One row per student;
 * `userIds` narrows it to those ids.
 */
async function activityStats({ includeSynthetic = true, excludeUserId = null, userIds = null } = {}) {
  const where = ["u.role = 'STUDENT'"];
  const params = []; // ENGAGEMENT_DAYS is a constant, inlined below (TiDB audit: no bound INTERVAL values)
  if (!includeSynthetic) where.push('u.is_synthetic = 0');
  if (excludeUserId) {
    where.push('u.id <> ?');
    params.push(excludeUserId);
  }
  if (userIds) {
    where.push('u.id IN (?)');
    params.push(userIds);
  }
  const [rows] = await pool.query(
    `SELECT u.id, u.name, u.email, u.usn, u.branch, u.semester, u.is_synthetic, u.created_at,
            COALESCE(t.tests, 0) AS tests,
            COALESCE(t.evaluations, 0) AS evaluations,
            COALESCE(s.study_seconds, 0) AS study_seconds,
            COALESCE(s.sessions, 0) AS study_sessions,
            GREATEST(COALESCE(t.last_test, '1970-01-01'), COALESCE(s.last_study, '1970-01-01')) AS last_active,
            COALESCE(a.active_days, 0) AS active_days,
            r.current_streak, r.longest_streak, r.total_xp
     FROM users u
     LEFT JOIN (SELECT user_id, SUM(kind = 'topic') AS tests, SUM(kind = 'evaluation') AS evaluations,
                       MAX(completed_at) AS last_test
                FROM assessment_attempts WHERE status = 'completed' GROUP BY user_id) t ON t.user_id = u.id
     LEFT JOIN (SELECT user_id, SUM(duration) AS study_seconds, COUNT(*) AS sessions, MAX(ended_at) AS last_study
                FROM learning_sessions GROUP BY user_id) s ON s.user_id = u.id
     LEFT JOIN (SELECT user_id, COUNT(DISTINCT d) AS active_days FROM (
                  SELECT user_id, DATE(completed_at) AS d FROM assessment_attempts
                  WHERE status = 'completed' AND completed_at >= CURDATE() - INTERVAL ${Number(ENGAGEMENT_DAYS)} DAY
                  UNION ALL
                  SELECT user_id, DATE(started_at) FROM learning_sessions
                  WHERE started_at >= CURDATE() - INTERVAL ${Number(ENGAGEMENT_DAYS)} DAY) x
                GROUP BY user_id) a ON a.user_id = u.id
     LEFT JOIN user_rewards r ON r.user_id = u.id
     WHERE ${where.join(' AND ')}
     ORDER BY u.name, u.id`,
    params
  );
  return rows.map((r) => ({
    id: r.id,
    name: r.name,
    email: r.email,
    usn: r.usn,
    branch: r.branch,
    semester: r.semester,
    is_synthetic: Boolean(r.is_synthetic),
    joined_at: r.created_at,
    tests: Number(r.tests),
    evaluations: Number(r.evaluations),
    study_minutes: Math.round(Number(r.study_seconds) / 60),
    study_sessions: Number(r.study_sessions),
    last_active: new Date(r.last_active).getFullYear() > 1970 ? new Date(r.last_active) : null,
    engagement: Math.round((100 * Number(r.active_days)) / ENGAGEMENT_DAYS),
    current_streak: r.current_streak ?? 0,
    longest_streak: r.longest_streak ?? 0,
    total_xp: r.total_xp ?? 0,
  }));
}

// The ML calls behind the admin pages recompute from the database: about 3 s for the cohort, about 6 s for one
// student's detail page. A result is reused while fresh and served while stale as it refreshes in the background.
// Activity stats stay live, and a student's own pages don't go through this.
const ML_FRESH_MS = 60 * 1000;
const ML_STALE_MS = 5 * 60 * 1000;
const mlResults = new Map();

/** One ML call, shared by concurrent callers. A failed call is not kept. */
export function cachedMl(path, query) {
  const key = `${path}:${JSON.stringify(query ?? {})}`;
  const entry = mlResults.get(key) ?? {};
  mlResults.set(key, entry);
  const age = entry.at ? Date.now() - entry.at : Infinity;
  if (age < ML_FRESH_MS) return Promise.resolve(entry.data);
  entry.pending ??= mlRequest(path, { query })
    .then((data) => {
      entry.data = data;
      entry.at = Date.now();
      return data;
    })
    .finally(() => { entry.pending = null; });
  if (age < ML_STALE_MS) {
    entry.pending.catch(() => {});
    return Promise.resolve(entry.data);
  }
  return entry.pending;
}

/** KT cohort from the ML service, or null with the reason when it can't be reached. */
async function ktCohort(includeSynthetic) {
  try {
    return { kt: await cachedMl('/kt/cohort', { include_synthetic: includeSynthetic }), error: null };
  } catch (error) {
    return { kt: null, error: error.message };
  }
}

/** At-risk predictions from the ML service (#4), or null with the reason when unavailable. */
async function riskCohort(includeSynthetic) {
  try {
    return { risk: await cachedMl('/atrisk/cohort', { include_synthetic: includeSynthetic }), riskError: null };
  } catch (error) {
    return { risk: null, riskError: error.message };
  }
}

const average = (xs) => (xs.length ? Math.round((10 * xs.reduce((a, b) => a + b, 0)) / xs.length) / 10 : null);

const riskOf = (r) => (r ? {
  probability: r.probability,
  at_risk: r.at_risk,
  level: r.level,
  top_factors: r.top_factors,
  label: r.label,
} : null);

/**
 * Everything the Overview and Students pages need: one row per student (activity + KT),
 * cohort KPIs, the hardest topics and the cohort's strong/developing/weak distribution.
 */
export async function cohort({ includeSynthetic, adminId }) {
  const [stats, { kt, error }, { risk, riskError }] = await Promise.all([
    activityStats({ includeSynthetic, excludeUserId: adminId }),
    ktCohort(includeSynthetic),
    riskCohort(includeSynthetic),
  ]);
  const ktById = new Map((kt?.students ?? []).map((s) => [s.id, s]));
  const riskById = new Map((risk?.students ?? []).map((s) => [s.id, s]));
  const students = stats.map((s) => {
    const k = ktById.get(s.id);
    return {
      ...s,
      knowledge: k?.overall?.knowledge ?? null,
      knowledge_level: k?.overall?.level ?? null,
      weak_topics: k ? k.summary.weak : null,
      knowledge_summary: k?.summary ?? null,
      weakest_topics: k?.weakest ?? [],
      risk: riskOf(riskById.get(s.id)),
    };
  });
  const assessed = students.filter((s) => s.knowledge !== null);
  const topics = kt?.topics ?? [];
  return {
    kpis: {
      total_students: students.length,
      synthetic_students: students.filter((s) => s.is_synthetic).length,
      assessed_students: assessed.length,
      average_knowledge: average(assessed.map((s) => s.knowledge)),
      average_engagement: average(students.map((s) => s.engagement)),
      // a topic "needs attention" when at least two in three students assessed on it are weak in it
      topics_needing_attention: topics.filter((t) => (t.weak_share ?? 0) >= ATTENTION_WEAK_SHARE).length,
      topics_total: topics.length,
      at_risk: risk ? students.filter((s) => s.risk?.at_risk).length : null,
      at_risk_high: risk ? students.filter((s) => s.risk?.level === 'high').length : null,
    },
    students,
    topics,
    distribution: kt?.distribution ?? null,
    bands: kt?.bands ?? null,
    model: kt?.model ?? null,
    engagement_window_days: ENGAGEMENT_DAYS,
    attention_weak_share: ATTENTION_WEAK_SHARE,
    risk_model: risk?.model ?? null,
    ml_error: error,
    risk_error: riskError,
  };
}

/** One student's activity stats for the detail page (null if they aren't a student). */
export async function studentStats(id) {
  const [row] = await activityStats({ userIds: [id] });
  return row ?? null;
}

export const ENGAGEMENT_WINDOW_DAYS = ENGAGEMENT_DAYS;
