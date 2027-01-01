import pool from '../../config/database.js';
import { withTransaction } from '../../utils/transaction.js';
import { ktState } from '../ktRequests.js';
import { evaluationStartsOf } from '../evaluationStarts.js';
import { ktStateOrFallback } from '../ktStateStore.js';
import { requireStudent } from '../userService.js';
import { evaluationGateStatus } from '../evaluationGate.js';
import { teachingLevel } from '../subjectEvaluationService.js';
import { ApiError } from '../../utils/ApiError.js';
import {
  APPROACHES, APPROACH_LABEL, STEVE_ROLE, REMEDIATE_AFTER, PACE_MIN_MISSIONS,
  approachLabel, bandOf, knowledgeFrom, paceFrom, misconceptionsFrom, engagementFrom, effectivenessFrom, episodesFrom, selectApproach, approachSummary,
} from './profileRules.js';
import { ideasOf, nextIdea } from './conceptRules.js';
import { resultsOpen } from '../classTestTimes.js';

// Phase 11 personalisation: gathers a student's signals for one topic, builds the learner profile
// (profileRules.js, pure), saves it to learner_profiles, picks the approach and logs every choice in
// approach_choices. Also records mission and misconception events from the scene lesson.
// Grading, scoring, topic_mastery and the ML models are only read, never written.

const KT_TIMEOUT_MS = 2500;
const MAX_MISSION_MS = 15 * 60 * 1000;
const json = (v) => (v == null ? null : typeof v === 'string' ? JSON.parse(v) : v);

async function topicRow(topicId) {
  const [[t]] = await pool.execute(
    `SELECT t.id, t.name, l.approaches FROM topics t LEFT JOIN lessons l ON l.topic_id = t.id AND l.is_published = 1 WHERE t.id = ?`,
    [topicId],
  );
  if (!t) throw new ApiError(404, 'Topic not found');
  const content = json(t.approaches) ?? {};
  const available = ['discovery', ...APPROACHES.filter((a) => a !== 'discovery' && content.approaches?.[a])];
  return { id: t.id, name: t.name, content, available };
}

/** This topic's KT row, null when ml-service is unreachable, undefined when it has no row. */
async function ktFor(userId, topicId) {
  try {
    // Final pass A3: the last saved state when ml-service is asleep, so the lesson's level matches the dashboard.
    const state = await ktStateOrFallback(userId, () => ktState(userId, { timeoutMs: KT_TIMEOUT_MS }));
    return state.topics?.find((t) => Number(t.topic_id) === Number(topicId)) ?? undefined;
  } catch {
    return null;
  }
}

async function cohortDurations(userId, missionIds) {
  if (!missionIds.length) return {};
  const [rows] = await pool.query(
    `SELECT mission_id, duration_ms FROM mission_events
     WHERE outcome = 'completed' AND user_id <> ? AND mission_id IN (?) ORDER BY id DESC LIMIT 5000`,
    [userId, missionIds],
  );
  const out = {};
  for (const r of rows) (out[r.mission_id] ??= []).push(Number(r.duration_ms));
  return out;
}

/** Everything the profile needs, from the DB (+ KT). opts.kt lets tests inject a KT row. */
export async function gatherSignals(userId, topicId, opts = {}) {
  const topic = opts.topic ?? await topicRow(topicId);
  const kt = 'kt' in opts ? opts.kt : await ktFor(userId, topicId);
  const [[mastery]] = await pool.execute('SELECT state, mastery_score, evaluation_score FROM topic_mastery WHERE user_id = ? AND topic_id = ?', [userId, topicId]);
  // Phase 13 B: the evaluation's score on this topic and how many evaluation answers KT has seen here.
  const [[evalRow]] = await pool.execute(
    `SELECT COUNT(*) AS n FROM assessment_answers a JOIN assessment_attempts at ON at.id = a.attempt_id
     WHERE at.user_id = ? AND at.kind = 'evaluation' AND at.status = 'completed' AND a.topic_id = ? AND a.response IS NOT NULL`,
    [userId, topicId],
  );
  const evaluation = mastery?.evaluation_score == null ? null : { score: Number(mastery.evaluation_score), answers: Number(evalRow.n) };

  // Pace: this topic's finished missions, else all topics.
  const [ownTopic] = await pool.execute(
    `SELECT mission_id, duration_ms, wrong_moves FROM mission_events WHERE user_id = ? AND topic_id = ? AND outcome = 'completed' ORDER BY id DESC LIMIT 20`,
    [userId, topicId],
  );
  let own = ownTopic;
  let scope = 'topic';
  if (own.length < PACE_MIN_MISSIONS) {
    const [all] = await pool.execute(
      `SELECT mission_id, duration_ms, wrong_moves FROM mission_events WHERE user_id = ? AND outcome = 'completed' ORDER BY id DESC LIMIT 20`,
      [userId],
    );
    own = all;
    scope = 'all';
  }
  const cohort = await cohortDurations(userId, [...new Set(own.map((m) => m.mission_id))]);

  const [mcEvents] = await pool.execute(
    'SELECT misconception_id, event, created_at FROM misconception_events WHERE user_id = ? AND topic_id = ? ORDER BY id',
    [userId, topicId],
  );

  // Engagement. Last activity: a mission event, a topic test or a study session (any topic).
  const [[act]] = await pool.execute(
    `SELECT GREATEST(
        COALESCE((SELECT MAX(created_at) FROM mission_events WHERE user_id = ?), '1970-01-02'),
        COALESCE((SELECT MAX(COALESCE(completed_at, started_at)) FROM assessment_attempts WHERE user_id = ?), '1970-01-02'),
        COALESCE((SELECT MAX(started_at) FROM learning_sessions WHERE user_id = ?), '1970-01-02')) AS last_at,
       CURDATE() + 0 AS today_n, NOW() AS now_at`,
    [userId, userId, userId],
  );
  const lastActivity = new Date(act.last_at).getFullYear() > 1970 ? new Date(act.last_at) : null;
  const t = String(act.today_n);
  const today = `${t.slice(0, 4)}-${t.slice(4, 6)}-${t.slice(6, 8)}`;
  const [dayRows] = await pool.execute(
    `SELECT DISTINCT DATE_FORMAT(d, '%Y-%m-%d') AS d FROM (
        SELECT DATE(created_at) AS d FROM mission_events WHERE user_id = ? AND created_at >= NOW() - INTERVAL 60 DAY
        UNION SELECT DATE(COALESCE(completed_at, started_at)) FROM assessment_attempts WHERE user_id = ? AND started_at >= NOW() - INTERVAL 60 DAY) x`,
    [userId, userId],
  );
  // Abandoned: left unfinished in this topic and not finished since.
  const [[ab]] = await pool.execute(
    `SELECT COUNT(DISTINCT a.mission_id) AS n FROM mission_events a
     WHERE a.user_id = ? AND a.topic_id = ? AND a.outcome = 'abandoned'
       AND NOT EXISTS (SELECT 1 FROM mission_events c WHERE c.user_id = a.user_id AND c.mission_id = a.mission_id
                       AND c.outcome = 'completed' AND c.id > a.id)`,
    [userId, topicId],
  );

  // Effectiveness, across all topics.
  const [stats] = await pool.execute(
    `SELECT approach, SUM(outcome = 'completed') AS completed, SUM(outcome = 'abandoned') AS abandoned
     FROM mission_events WHERE user_id = ? GROUP BY approach`,
    [userId],
  );
  const missionStats = Object.fromEntries(stats.map((r) => [r.approach, { completed: Number(r.completed), abandoned: Number(r.abandoned) }]));
  const [choices] = await pool.execute(
    `SELECT c.topic_id, tp.name AS topic_name, c.approach, c.mastery_at_choice,
            NULLIF(JSON_UNQUOTE(JSON_EXTRACT(c.profile, '$.knowledge.score')), 'null') AS profile_score, c.created_at
     FROM approach_choices c JOIN topics tp ON tp.id = c.topic_id WHERE c.user_id = ? ORDER BY c.created_at, c.id`,
    [userId],
  );
  const [tests] = await pool.execute(
    `SELECT topic_id, score_pct, completed_at FROM assessment_attempts
     WHERE user_id = ? AND kind = 'topic' AND status = 'completed' AND completed_at IS NOT NULL ORDER BY completed_at, id`,
    [userId],
  );

  const taught = await teachingLevel(userId, topicId); // null unless the new evaluation is switched on and done

  return {
    taught,
    topic, kt, mastery: mastery ?? null, evaluation, own, scope, cohort, mcEvents,
    lastActivity, today, now: new Date(act.now_at), activityDays: dayRows.map((r) => r.d), abandoned: Number(ab.n),
    missionStats, episodes: episodesFrom(choices, tests),
  };
}

/** Pure assembly of the profile from gathered signals. */
export function buildProfile(s) {
  // What the student has earned in tests and lessons: only this is ever saved as knowledge (saveProfile, slim).
  const earned = knowledgeFrom({ kt: s.kt, mastery: s.mastery, evaluation: s.evaluation ?? null, topicName: s.topic.name });
  // The new evaluation gives a level and no score: the lesson is taught for it, and the knowledge numbers stay as they are.
  const knowledge = s.taught
    ? { band: s.taught.band, score: null, tier: s.taught.band === 'weak' ? 'basics' : null, source: 'level_test', reason: `Evaluation test in ${s.topic.name}: ${s.taught.name}` }
    : earned;
  const pace = paceFrom({ own: s.own, cohort: s.cohort, scope: s.scope, topicName: s.topic.name });
  const misconceptions = misconceptionsFrom(s.mcEvents, s.topic.content?.misconceptions ?? {});
  const engagement = engagementFrom({ lastActivity: s.lastActivity, abandoned: s.abandoned, activityDays: s.activityDays, now: s.now, today: s.today });
  const effectiveness = effectivenessFrom({ missionStats: s.missionStats, episodes: s.episodes });
  const effReason = APPROACHES.filter((a) => effectiveness[a].completed + effectiveness[a].abandoned > 0 || effectiveness[a].topics.length)
    .map((a) => {
      const e = effectiveness[a];
      const rate = e.completionRate == null ? '' : `${Math.round(e.completionRate * 100)}% missions finished`;
      const gain = e.meanGain == null ? '' : `${e.meanGain >= 0 ? '+' : ''}${e.meanGain} test points`;
      return `${APPROACH_LABEL[a]}: ${[rate, gain].filter(Boolean).join(', ') || 'no data yet'}`;
    });
  return {
    topicId: s.topic.id,
    topicName: s.topic.name,
    knowledge,
    earned,
    pace,
    misconceptions,
    engagement,
    effectiveness,
    reasons: {
      knowledge: knowledge.reason,
      pace: pace.reason,
      engagement: engagement.reason,
      misconceptions: misconceptions.length ? misconceptions.map((m) => m.reason).join('; ') : 'No repeated misconceptions',
      effectiveness: effReason.length ? effReason.join('; ') : 'No approach history yet',
    },
  };
}

async function saveProfile(userId, p) {
  await pool.execute(
    `INSERT INTO learner_profiles (user_id, topic_id, knowledge, knowledge_score, knowledge_source, pace, pace_ratio, misconceptions, engagement, effectiveness, reasons)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON DUPLICATE KEY UPDATE knowledge = VALUES(knowledge), knowledge_score = VALUES(knowledge_score), knowledge_source = VALUES(knowledge_source),
       pace = VALUES(pace), pace_ratio = VALUES(pace_ratio), misconceptions = VALUES(misconceptions), engagement = VALUES(engagement),
       effectiveness = VALUES(effectiveness), reasons = VALUES(reasons), computed_at = CURRENT_TIMESTAMP`,
    [userId, p.topicId, p.earned.band, p.earned.score, p.earned.source, p.pace.pace, p.pace.ratio,
      JSON.stringify(p.misconceptions), JSON.stringify(p.engagement), JSON.stringify(p.effectiveness), JSON.stringify({ ...p.reasons, knowledge: p.earned.reason })],
  );
}

export async function computeProfile(userId, topicId, opts = {}) {
  const s = await gatherSignals(userId, topicId, opts);
  const profile = buildProfile(s);
  await saveProfile(userId, profile);
  return { profile, topic: s.topic, mastery: s.mastery };
}

/** Phase 1C: on beginner access? Asked only for a topic without any evidence; no query for a student who is through the gate. */
export const onBeginnerAccess = async (userId, profile) => profile.knowledge.band === 'unknown' && (await evaluationGateStatus(userId)).reason === 'beginner';

// JSON fields are read with JSON_UNQUOTE(JSON_EXTRACT(...)), not JSON_VALUE: TiDB has no JSON_VALUE.
// The score of a choice is the earned one: it is the "before" when the effect of an approach is measured.
const slim = (p) => ({ knowledge: { ...p.knowledge, score: p.earned.score }, pace: { pace: p.pace.pace, ratio: p.pace.ratio, wrongPerMission: p.pace.wrongPerMission }, engagement: p.engagement });

// The newest choice is read oldest first and the last row is used (here, in currentApproach and in videoService's
// learnerFor). Read newest first, TiDB's test server fails with error 8133 when another choice is saved at that
// moment: docs/PHASE1_GITHUB_DATABASE_ERROR.md. A student has a handful of choices for a topic.
async function lastChoice(userId, topicId) {
  const [rows] = await pool.execute(
    `SELECT approach, source, rule, reason, created_at, NULLIF(JSON_UNQUOTE(JSON_EXTRACT(profile, '$.knowledge.band')), 'null') AS band,
            NULLIF(JSON_UNQUOTE(JSON_EXTRACT(profile, '$.knowledge.tier')), 'null') AS tier,
            (SELECT COUNT(*) FROM assessment_attempts a WHERE a.user_id = c.user_id AND a.topic_id = c.topic_id AND a.kind = 'topic'
               AND a.status = 'completed' AND a.completed_at >= c.created_at) AS tests_since
     FROM approach_choices c WHERE user_id = ? AND topic_id = ? ORDER BY created_at, id`,
    [userId, topicId],
  );
  return rows.at(-1) ?? null;
}

async function logChoice(userId, topicId, choice, profile, mastery) {
  await pool.execute(
    `INSERT INTO approach_choices (user_id, topic_id, approach, source, rule, reason, mastery_at_choice, profile) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    [userId, topicId, choice.approach, choice.source, choice.rule, choice.reason.slice(0, 500),
      mastery && mastery.state !== 'unassessed' ? mastery.mastery_score : null, JSON.stringify(slim(profile))],
  );
}

const describe = (approach, extra = {}) => ({ approach, label: approachLabel(approach, extra.variant), role: STEVE_ROLE[approach], ...extra });
// personalise-fixes 1: the guided variant is stored as its rule, so a kept choice keeps its variant.
const variantOfRule = (rule) => (rule === 'weak_guided' ? 'guided' : null);

/**
 * Lesson start: recompute the profile, pick the approach, log the choice when it changed.
 * A student's own switch sticks for that topic until they switch again. A rules choice also sticks
 * while the topic is in progress (so a lesson is not reshuffled between visits) until the knowledge
 * band changes or a topic test is taken; then the rules run again. The beginner support ends with the
 * beginner access itself (Phase 1C). The rules' current pick is always
 * returned as `recommended`.
 */
export async function startLesson(userId, topicId, { revision = false, kt } = {}) {
  const { profile, topic, mastery } = await computeProfile(userId, topicId, kt === undefined ? {} : { kt });
  const rec = selectApproach(profile, { revision, beginner: await onBeginnerAccess(userId, profile), available: topic.available });
  const last = await lastChoice(userId, topicId);
  let choice;
  // Turning on exam-revision mode is a fresh request: the rules run again over any sticky choice.
  if (!revision && last?.source === 'student' && topic.available.includes(last.approach)) {
    choice = describe(last.approach, { source: 'student', rule: 'student', reason: last.reason });
  } else if (!revision && last && topic.available.includes(last.approach) && last.band === profile.knowledge.band
    && (last.tier ?? null) === (profile.knowledge.tier ?? null) && Number(last.tests_since) === 0
    && (last.approach !== rec.approach || last.rule !== rec.rule) && !(last.rule === 'beginner' && rec.rule !== 'beginner')) {
    choice = describe(last.approach, { variant: variantOfRule(last.rule), source: last.source, rule: last.rule, reason: last.reason, kept: true });
  } else {
    choice = rec;
    if (!last || last.approach !== rec.approach || last.rule !== rec.rule) await logChoice(userId, topicId, rec, profile, mastery);
  }
  return { profile, choice, recommended: rec, available: topic.available.map((a) => describe(a)) };
}

// A story lesson has three amounts of help. An approach that the student chose decides where it names one (a story or a recap does not);
// otherwise the knowledge band of now, which is what the rules choose the approach from. Which approaches the other lesson has is no matter here.
const STORY_TOPICS = { join: 'SQL and Relational Algebra', search: 'Problem Solving and Search' };
const HELP = { worked_example: 0, discovery: 1, problem_first: 2 }; const HELP_OF_BAND = { weak: 0, developing: 1, strong: 2 };
const HELP_NAME = ["Doesn't know it yet", 'Average', 'Strong'];
/** { join: { level, name }, search: … } for the student's own topics, as it is now. Null while nothing is known about the topic. Only reads. */
export async function storyLevels(userId) {
  const [topics] = await pool.query(
    'SELECT t.id, t.name FROM users u JOIN subjects s ON s.branch = u.branch AND s.semester = u.semester JOIN topics t ON t.subject_id = s.id WHERE u.id = ? AND t.name IN (?)', [userId, Object.values(STORY_TOPICS)]);
  const out = {};
  for (const [lesson, name] of Object.entries(STORY_TOPICS)) {
    const t = topics.find((x) => x.name === name); out[lesson] = null;
    if (!t) continue;
    const signals = await gatherSignals(userId, t.id); const last = await lastChoice(userId, t.id);
    const own = last?.source === 'student' && signals.topic.available.includes(last.approach) ? HELP[last.approach] : undefined;
    const level = own ?? HELP_OF_BAND[buildProfile(signals).knowledge.band];
    if (level !== undefined) out[lesson] = { level, name: HELP_NAME[level] };
  }
  return out;
}

export async function switchApproach(userId, topicId, approach) {
  if (!APPROACHES.includes(approach)) throw new ApiError(400, `approach must be one of ${APPROACHES.join(', ')}`);
  const { profile, topic, mastery } = await computeProfile(userId, topicId);
  if (!topic.available.includes(approach)) throw new ApiError(400, `${APPROACH_LABEL[approach]} isn't available for this topic yet`);
  const choice = describe(approach, { source: 'student', rule: 'student', reason: `${APPROACH_LABEL[approach]}: you chose this approach yourself` });
  await logChoice(userId, topicId, choice, profile, mastery);
  return { profile, choice, recommended: selectApproach(profile, { beginner: await onBeginnerAccess(userId, profile), available: topic.available }), available: topic.available.map((a) => describe(a)) };
}

/** A mission finished or abandoned; the profile is recomputed after it. */
async function requireTopic(topicId) {
  const [[t]] = await pool.execute('SELECT id FROM topics WHERE id = ?', [topicId]);
  if (!t) throw new ApiError(404, 'Topic not found');
}

const EVENT_ID = /^[A-Za-z0-9._-]{8,64}$/;
/**
 * A step with an id is there once, however often and in whatever order the page's tries arrive: the unique index (user_id, event_id)
 * decides, not a look beforehand. Refused by it, the row that is there must be this very step; the id is compared too, because the
 * index may take upper and lower case for the same.
 */
async function addOnce(step) {
  try {
    await withTransaction((conn) => conn.execute(
      `INSERT INTO mission_events (user_id, topic_id, approach, chapter_id, mission_id, outcome, duration_ms, wrong_moves, hints, event_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`, Object.values(step)));
  } catch (err) {
    if (err?.code !== 'ER_DUP_ENTRY' || !/uq_me_user_event/.test(err.sqlMessage ?? err.message)) throw err;
    const [[there]] = await pool.execute(
      `SELECT user_id, topic_id, approach, chapter_id, mission_id, outcome, duration_ms, wrong_moves, hints, event_id FROM mission_events WHERE user_id = ? AND event_id = ?`, [step.user_id, step.event_id]);
    if (!there) throw err;
    if (Object.keys(step).some((k) => there[k] !== step[k])) throw new ApiError(409, 'This step was already saved with other values');
  }
}

export async function recordMission(userId, topicId, e) {
  if (!APPROACHES.includes(e.approach)) throw new ApiError(400, 'unknown approach');
  if (!['completed', 'abandoned'].includes(e.outcome)) throw new ApiError(400, 'outcome must be completed or abandoned');
  await requireTopic(topicId);
  const str = (v, n = 64) => String(v ?? '').slice(0, n);
  const int = (v, max) => Math.max(0, Math.min(max, Math.round(Number(v) || 0)));
  const step = { user_id: userId, topic_id: Number(topicId), approach: e.approach, chapter_id: str(e.chapter_id), mission_id: str(e.mission_id), outcome: e.outcome,
    duration_ms: int(e.duration_ms, MAX_MISSION_MS), wrong_moves: int(e.wrong_moves, 999), hints: int(e.hints, 999) };
  if (e.event_id === undefined) { // a page opened before the ids (migration 32): saved as it always was
    await pool.execute(
      `INSERT INTO mission_events (user_id, topic_id, approach, chapter_id, mission_id, outcome, duration_ms, wrong_moves, hints) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`, Object.values(step));
  } else {
    if (typeof e.event_id !== 'string' || !EVENT_ID.test(e.event_id)) throw new ApiError(400, 'event_id must be 8 to 64 characters of A-Z, a-z, 0-9, ".", "_" and "-"');
    await addOnce({ ...step, event_id: e.event_id });
  }
  const { profile } = await computeProfile(userId, topicId);
  return { profile };
}

/** A tagged wrong move. remediate = it has fired REMEDIATE_AFTER times since its last mini-lesson. */
export async function recordMisconception(userId, topicId, { misconception_id: id, mission_id: missionId, approach, event = 'fired' }) {
  if (!id || typeof id !== 'string' || id.length > 64) throw new ApiError(400, 'misconception_id is required');
  if (!['fired', 'remediated'].includes(event)) throw new ApiError(400, 'event must be fired or remediated');
  await requireTopic(topicId);
  await pool.execute(
    'INSERT INTO misconception_events (user_id, topic_id, misconception_id, event, approach, mission_id) VALUES (?, ?, ?, ?, ?, ?)',
    [userId, topicId, id, event, APPROACHES.includes(approach) ? approach : null, missionId ? String(missionId).slice(0, 64) : null],
  );
  const [[{ n }]] = await pool.execute(
    `SELECT COUNT(*) AS n FROM misconception_events WHERE user_id = ? AND topic_id = ? AND misconception_id = ? AND event = 'fired'
       AND id > COALESCE((SELECT MAX(id) FROM misconception_events WHERE user_id = ? AND topic_id = ? AND misconception_id = ? AND event = 'remediated'), 0)`,
    [userId, topicId, id, userId, topicId, id],
  );
  return { misconception_id: id, sinceRemedy: Number(n), remediate: event === 'fired' && Number(n) >= REMEDIATE_AFTER };
}

export async function getProfile(userId, topicId) {
  const { profile, topic } = await computeProfile(userId, topicId);
  return { profile, recommended: selectApproach(profile, { beginner: await onBeginnerAccess(userId, profile), available: topic.available }) };
}

/** The ideas (chapters) of a topic with what this student has shown of each, and the one to do next (conceptRules.js). */
export async function nextStep(userId, topicId) {
  const [[t]] = await pool.execute(
    `SELECT t.id, t.name, l.scene, l.approaches,
       (SELECT GROUP_CONCAT(q.task_key) FROM assessment_questions q WHERE q.topic_id = t.id AND q.is_active = 1 AND q.is_evaluation = 0 AND q.qtype = 'task' AND q.task_verified = 1) AS tasks
     FROM topics t LEFT JOIN lessons l ON l.topic_id = t.id AND l.is_published = 1 WHERE t.id = ?`,
    [topicId],
  );
  if (!t) throw new ApiError(404, 'Topic not found');
  const [found] = await pool.execute(
    `SELECT q.task_key, x.is_correct, x.partial_score, x.rubric, a.kind, a.completed_at AS done_at, ct.status, ct.starts_at, ct.duration_minutes
     FROM assessment_answers x JOIN assessment_attempts a ON a.id = x.attempt_id JOIN assessment_questions q ON q.id = x.question_id
       LEFT JOIN class_tests ct ON ct.id = a.class_test_id
     WHERE a.user_id = ? AND a.status = 'completed' AND q.topic_id = ? AND q.task_key IS NOT NULL AND x.response IS NOT NULL AND x.self_report IS NULL
     ORDER BY a.completed_at, a.id, x.position`,
    [userId, topicId],
  );
  // A class test counts once its results are open for everybody: before that, the advice would tell who handed in early what was wrong.
  const answers = found.filter((x) => x.kind !== 'class_test' || (x.starts_at && resultsOpen(x)));
  const [missions] = await pool.execute(
    `SELECT mission_id, wrong_moves, created_at AS done_at FROM mission_events WHERE user_id = ? AND topic_id = ? AND outcome = 'completed' ORDER BY id`,
    [userId, topicId],
  );
  const tasks = String(t.tasks ?? '').split(',').filter(Boolean);
  const dated = (rows) => rows.map(({ done_at: at, ...r }) => ({ ...r, at }));
  const ideas = ideasOf({ scene: json(t.scene), approaches: json(t.approaches)?.approaches, answers: dated(answers), missions: dated(missions) });
  return { topic_id: t.id, topic: t.name, has_test: tasks.length > 0, ideas: ideas.map(({ id, title, state }) => ({ id, title, state })), next: nextIdea(ideas, tasks) };
}

/** Admin: every profiled topic for a student, with the choice log (switch history). */
export async function studentOverview(userId) {
  await requireStudent(userId);
  const [profiles] = await pool.execute(
    `SELECT lp.*, t.name AS topic_name FROM learner_profiles lp JOIN topics t ON t.id = lp.topic_id WHERE lp.user_id = ? ORDER BY lp.computed_at DESC`,
    [userId],
  );
  const [choices] = await pool.execute(
    `SELECT c.id, c.topic_id, t.name AS topic_name, c.approach, c.source, c.rule, c.reason, c.mastery_at_choice, c.created_at
     FROM approach_choices c JOIN topics t ON t.id = c.topic_id WHERE c.user_id = ? ORDER BY c.created_at DESC, c.id DESC LIMIT 200`,
    [userId],
  );
  const [mastery] = await pool.execute('SELECT topic_id, state, mastery_score FROM topic_mastery WHERE user_id = ?', [userId]);
  const topics = approachSummary([...choices].reverse(), Object.fromEntries(mastery.map((m) => [m.topic_id, m])));
  return {
    topics,
    profiles: profiles.map((p) => ({
      topic_id: p.topic_id, topic_name: p.topic_name, knowledge: p.knowledge, knowledge_score: p.knowledge_score == null ? null : Number(p.knowledge_score),
      knowledge_source: p.knowledge_source, pace: p.pace, pace_ratio: p.pace_ratio == null ? null : Number(p.pace_ratio),
      misconceptions: json(p.misconceptions), engagement: json(p.engagement), effectiveness: json(p.effectiveness), reasons: json(p.reasons), computed_at: p.computed_at,
    })),
    choices,
  };
}

/** The approach a student is on for a topic (their latest choice), or discovery if none yet. */
export async function currentApproach(userId, topicId) {
  const [rows] = await pool.execute(
    'SELECT approach FROM approach_choices WHERE user_id = ? AND topic_id = ? ORDER BY created_at, id',
    [userId, topicId],
  );
  return rows.at(-1)?.approach ?? 'discovery';
}

/**
 * Topics whose knowledge still starts from the evaluation test, as Map(topic_id -> { score, band, ... }).
 * Final pass A2: the one rule lives in services/evaluationStarts.js; `score` here is the starting knowledge.
 */
export async function evaluationStarts(userId) {
  const starts = await evaluationStartsOf(userId);
  return new Map([...starts].map(([id, s]) => [id, { ...s, score: s.knowledge, band: s.level, evaluation_score: s.score }]));
}
