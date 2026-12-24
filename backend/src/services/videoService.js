import { readFileSync } from 'node:fs';
import db from '../config/database.js';
import { ApiError } from '../utils/ApiError.js';
import { requireStudent } from './userService.js';
import { mlRequest } from './mlService.js';
import { gatherSignals, buildProfile, onBeginnerAccess } from './personalise/personaliseService.js';
import { selectApproach } from './personalise/profileRules.js';
import { rankVideos, whyLine, APPROACH_LABEL, APPROACH_VARIANT_LABEL, APPROACH_KINDS, LEVELS, minutes } from './videoRanking.js';
import { youtubeFallback, CACHE_DAYS, fetchDetails } from './youtubeVideos.js';
import { verifyOembed, parseYoutubeId } from './oembed.js';
import { classifyVideo } from './videoClassify.js';
import { isDenied, isShort, isReputable } from './videoSources.js';

// Phase 12: personalised videos. Level comes from the Phase 11 knowledge band, pace from the Phase 11
// pace signal, style from the student's current approach (all read-only: gatherSignals + buildProfile,
// never computeProfile, so viewing videos writes no profile rows). Grading, scoring and the ML models
// are only read.

const SHOW = 3;
const KINDS = ['explainer', 'worked_example', 'deep_dive', 'recap', 'motivation'];
const PACES = ['slow', 'normal', 'dense'];
const CONTEXTS = ['topic', 'complete', 'results'];

// Short names for why-lines ("You're still building Bayes ...") and YouTube searches.
export const TOPIC_SHORT = {
  40: 'DBMS basics', 41: 'ER modelling', 42: 'SQL', 43: 'Normalization', 44: 'Transactions',
  45: 'Agents', 46: 'Search', 47: 'Heuristic search', 48: 'Logic', 49: 'Bayes', 50: 'Machine learning',
};

// KNN neighbours (ml-service /reco), cached briefly; [] when the service is down or the student has no profile.
const knnCache = new Map();
const KNN_TTL_MS = 5 * 60 * 1000;
async function knnNeighbourIds(userId) {
  const hit = knnCache.get(userId);
  if (hit && Date.now() - hit.at < KNN_TTL_MS) return hit.ids;
  let ids = null;
  try {
    const r = await mlRequest(`/reco/student/${userId}`, { query: { limit: 1 }, timeoutMs: 3000 });
    ids = r?.status === 'ok' && Array.isArray(r.neighbours?.ids) ? r.neighbours.ids.filter((id) => id !== userId) : [];
  } catch {
    ids = null; // ml-service off: no boost, not cached so it is retried
  }
  if (ids) knnCache.set(userId, { at: Date.now(), ids });
  return ids || [];
}

const json = (v) => {
  if (v == null) return null;
  if (typeof v !== 'string') return v;
  try { return JSON.parse(v); } catch { return null; }
};

async function topicInfo(topicId) {
  const [[t]] = await db.query(
    `SELECT t.id, t.name, l.approaches FROM topics t
       LEFT JOIN lessons l ON l.topic_id = t.id AND l.is_published = 1 WHERE t.id = ?`, [topicId]);
  if (!t) throw ApiError.notFound('Topic not found');
  const misconceptions = json(t.approaches)?.misconceptions ?? {};
  return { id: t.id, name: t.name, short: TOPIC_SHORT[t.id] || t.name, misconceptions };
}

const publicVideo = (v) => ({
  id: v.id,
  youtubeId: v.youtube_id,
  title: v.title,
  channel: v.channel,
  durationSec: v.duration_sec,
  minutes: minutes(v.duration_sec),
  kind: v.kind,
  level: v.level,
  pace: v.pace,
  concepts: v.concepts ?? [],
  prerequisites: v.prerequisites ?? [],
  misconceptionId: v.misconception_id || null,
  source: v.source,
  thumbnail: `https://i.ytimg.com/vi/${v.youtube_id}/mqdefault.jpg`,
});

const VIDEO_COLS = `id, topic_id, youtube_id, title, channel, duration_sec, level, pace, kind, misconception_id,
  concepts, prerequisites, class_reason, classified_by, source, approved, fetched_at`;
const parseRow = (v) => ({ ...v, concepts: json(v.concepts) ?? [], prerequisites: json(v.prerequisites) ?? [] });

async function topicVideos(topicId) {
  const [rows] = await db.query(
    `SELECT ${VIDEO_COLS} FROM videos
      WHERE topic_id = ? AND approved = 1 AND pace IS NOT NULL
        AND (source <> 'youtube' OR fetched_at > NOW() - INTERVAL ${CACHE_DAYS} DAY)`, [topicId]);
  // Cached YouTube rows must still pass today's source rules (no Shorts, no re-upload channels).
  return rows.map(parseRow)
    .filter((v) => v.source !== 'youtube' || (!isShort(v.duration_sec, v.title) && !isDenied(v.channel, v.title)))
    .map((v) => ({ ...v, reputable: isReputable(v.channel) }));
}

/** The student's level/pace/style inputs for a topic, read-only. */
export async function learnerFor(userId, topicId) {
  const signals = await gatherSignals(userId, topicId);
  const profile = buildProfile(signals);
  // The stored approach for this topic; with none yet, the one the Phase 11 selector WOULD pick
  // (selectApproach is pure, so nothing is written).
  // Oldest first, last row: see lastChoice in personaliseService.
  const [choices] = await db.query('SELECT approach, rule FROM approach_choices WHERE user_id = ? AND topic_id = ? ORDER BY created_at, id', [userId, topicId]);
  const c = choices.at(-1);
  // Phase 1C: like the lesson itself. A stored beginner choice ends with the beginner access.
  const beginner = !c || c.rule === 'beginner' ? await onBeginnerAccess(userId, profile) : false;
  const stored = c && (c.rule !== 'beginner' || beginner);
  const picked = stored ? { approach: c.approach, variant: c.rule === 'weak_guided' ? 'guided' : null }
    : selectApproach(profile, { beginner, available: signals.topic.available });
  // personalise-fixes 1: tier = 'basics' (< 45) / 'guided' (45-61) inside Weak, the same rule the lesson uses.
  return { band: profile.knowledge.band, tier: profile.knowledge.tier ?? null, knowledge: profile.knowledge, pace: profile.pace.pace, paceReason: profile.pace.reason,
    approach: picked.approach, variant: picked.variant ?? null, approachStored: Boolean(stored) };
}

async function lastCheckFor(userId, topicId) {
  const [[c]] = await db.query(
    'SELECT video_id, video_level, passed, correct, total FROM video_checks WHERE student_id = ? AND topic_id = ? ORDER BY id DESC LIMIT 1',
    [userId, topicId]);
  return c ? { videoId: c.video_id, level: c.video_level, passed: Boolean(c.passed), correct: c.correct, total: c.total } : null;
}

/**
 * GET /api/students/me/videos?topicId=&limit=
 * { learner, approach, approachLabel, gate, topic, firedMisconceptions, lastCheck, neighbours, youtube, videos[] }
 */
export async function videosForStudent(userId, topicId, { limit = SHOW } = {}) {
  const topic = await topicInfo(topicId);
  const learner = await learnerFor(userId, topicId);
  const lastCheck = await lastCheckFor(userId, topicId);

  const [firedRows] = await db.query(
    `SELECT DISTINCT misconception_id FROM misconception_events WHERE user_id = ? AND topic_id = ? AND event = 'fired'`,
    [userId, topicId]);
  const fired = new Set(firedRows.map((r) => r.misconception_id));

  const [mineRows] = await db.query(
    `SELECT f.video_id, f.helpful, f.watched_at FROM video_feedback f JOIN videos v ON v.id = f.video_id
      WHERE f.student_id = ? AND v.topic_id = ?`, [userId, topicId]);
  const feedback = new Map(mineRows.map((r) => [r.video_id, { helpful: r.helpful, watched: Boolean(r.watched_at) }]));

  const neighbourIds = await knnNeighbourIds(userId);
  const knn = new Map();
  if (neighbourIds.length) {
    const [rows] = await db.query(
      `SELECT f.video_id, SUM(f.helpful = 1) AS helpful, SUM(f.helpful = 0) AS not_helpful
         FROM video_feedback f JOIN videos v ON v.id = f.video_id
        WHERE v.topic_id = ? AND f.student_id IN (?) GROUP BY f.video_id`, [topicId, neighbourIds]);
    for (const r of rows) knn.set(r.video_id, { helpful: Number(r.helpful) || 0, notHelpful: Number(r.not_helpful) || 0 });
  }

  const n = Math.max(1, Math.min(SHOW, Number(limit) || SHOW));
  const extra = { fired, feedback, knn, lastCheck };
  let videos = await topicVideos(topicId);
  let ranked = rankVideos(videos, learner, extra, SHOW);
  // Fewer than 3 catalogue videos pass the gates: ask YouTube (cached 7 days) for the same level and
  // pace; its results must pass the same gates, else the student sees fewer.
  const yt = await youtubeFallback({ topicId, topicName: topic.short, level: ranked.gate.primary, paces: ranked.paces, gated: ranked.gated });
  if (yt.status === 'fetched') {
    videos = await topicVideos(topicId);
    ranked = rankVideos(videos, learner, extra, SHOW);
  }
  const picks = ranked.picks.slice(0, n);
  return {
    learner: { band: learner.band, tier: learner.tier, knowledge: learner.knowledge, pace: learner.pace },
    approach: learner.approach,
    variant: learner.variant,
    approachLabel: (learner.approach === 'worked_example' && APPROACH_VARIANT_LABEL[learner.variant]) || APPROACH_LABEL[learner.approach] || APPROACH_LABEL.discovery,
    gate: { ...ranked.gate, paces: ranked.paces, passed: ranked.passed },
    topic: { id: topic.id, name: topic.name, short: topic.short },
    firedMisconceptions: [...fired],
    lastCheck,
    neighbours: neighbourIds.length,
    youtube: yt.status,
    videos: picks.map((v) => ({
      ...publicVideo(v),
      score: v.score,
      parts: v.parts,
      forMisconception: v.parts.misconception > 0,
      stepUp: v.level === ranked.gate.stepUp,
      fitsApproach: (APPROACH_KINDS[learner.approach] || APPROACH_KINDS.discovery).includes(v.kind),
      whyLine: whyLine(v, learner, topic.short, {
        knn: knn.get(v.id), neighbours: neighbourIds.length, gate: ranked.gate, lastCheck,
        misconceptionLabel: topic.misconceptions[v.misconception_id]?.label,
      }),
      myFeedback: feedback.has(v.id) ? feedback.get(v.id) : null,
    })),
  };
}

// ---- Understanding check (2 ungraded questions after a watched video) ----

const CHECKS = JSON.parse(readFileSync(new URL('../../scripts/content/video_checks_ise4.json', import.meta.url), 'utf8')).topics;
export const CHECK_SIZE = 2;

/** The 2 questions for a video: its level first (then nearest), not answered before, most shared concepts. */
export function pickCheckQuestions(video, seenIds = new Set()) {
  const pool = CHECKS[video.topic_id] ?? [];
  const li = LEVELS.indexOf(video.level);
  const concepts = new Set(video.concepts ?? []);
  return [...pool]
    .map((q) => ({ q, dl: Math.abs(LEVELS.indexOf(q.level) - li), shared: q.concepts.filter((c) => concepts.has(c)).length, seen: seenIds.has(q.id) ? 1 : 0 }))
    .sort((a, b) => a.dl - b.dl || a.seen - b.seen || b.shared - a.shared || a.q.id.localeCompare(b.q.id))
    .slice(0, CHECK_SIZE)
    .map((x) => x.q);
}

async function checkContext(userId, videoId) {
  const [[v]] = await db.query(`SELECT ${VIDEO_COLS} FROM videos WHERE id = ?`, [videoId]);
  if (!v) throw ApiError.notFound('Video not found');
  const [[f]] = await db.query('SELECT watched_at FROM video_feedback WHERE student_id = ? AND video_id = ?', [userId, videoId]);
  if (!f?.watched_at) throw ApiError.badRequest('Watch the video first');
  const [prev] = await db.query('SELECT question_ids FROM video_checks WHERE student_id = ? AND topic_id = ?', [userId, v.topic_id]);
  const seen = new Set(prev.flatMap((r) => json(r.question_ids) ?? []));
  const video = parseRow(v);
  return { video, questions: pickCheckQuestions(video, seen) };
}

/** GET /api/students/me/videos/:id/check -> the 2 questions (no answers). */
export async function checkQuestions(userId, videoId) {
  const { video, questions } = await checkContext(userId, videoId);
  return {
    videoId, level: video.level,
    questions: questions.map((q) => ({ id: q.id, qtype: 'mcq', prompt: q.prompt, options: q.options })),
  };
}

/**
 * POST /api/students/me/videos/:id/check { answers: { [questionId]: key } }
 * Pass = both right. Logged in video_checks only (never in assessments or mastery).
 */
export async function submitCheck(userId, videoId, body = {}) {
  const { video, questions } = await checkContext(userId, videoId);
  const answers = body.answers && typeof body.answers === 'object' ? body.answers : {};
  const results = questions.map((q) => ({ id: q.id, chosen: answers[q.id] ?? null, correctKey: q.correct, correct: answers[q.id] === q.correct, explanation: q.explanation }));
  const correct = results.filter((r) => r.correct).length;
  const passed = questions.length > 0 && correct === questions.length;
  await db.query(
    `INSERT INTO video_checks (student_id, video_id, topic_id, video_level, question_ids, answers, correct, total, passed)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [userId, videoId, video.topic_id, video.level, JSON.stringify(questions.map((q) => q.id)),
      JSON.stringify(Object.fromEntries(results.map((r) => [r.id, r.chosen]))), correct, questions.length, passed ? 1 : 0]);
  return {
    videoId, level: video.level, correct, total: questions.length, passed, results,
    next: passed ? (video.level === 'advanced' ? 'stay_top' : 'may_step_up') : 'same_level_new_explainer',
  };
}

/** PATCH /api/admin/videos/:id { level?, pace?, approved? }: an admin's level/pace sticks across reloads. */
export async function adminUpdateVideo(videoId, body = {}) {
  const sets = [];
  const vals = [];
  if (body.level !== undefined) {
    if (!LEVELS.includes(body.level)) throw ApiError.badRequest('Bad level');
    sets.push('level = ?'); vals.push(body.level);
  }
  if (body.pace !== undefined) {
    if (!PACES.includes(body.pace)) throw ApiError.badRequest('Bad pace');
    sets.push('pace = ?'); vals.push(body.pace);
  }
  if (sets.length) {
    sets.push("classified_by = 'admin'", "class_reason = CONCAT('Set by an admin; was: ', COALESCE(class_reason, ''))");
  }
  if (typeof body.approved === 'boolean') { sets.push('approved = ?'); vals.push(body.approved ? 1 : 0); }
  if (!sets.length) throw ApiError.badRequest('Send level, pace or approved');
  const [r] = await db.query(`UPDATE videos SET ${sets.join(', ')} WHERE id = ?`, [...vals, videoId]);
  if (!r.affectedRows) throw ApiError.notFound('Video not found');
  const [[v]] = await db.query(`SELECT ${VIDEO_COLS} FROM videos WHERE id = ?`, [videoId]);
  return { ...publicVideo(parseRow(v)), approved: Boolean(v.approved), classifiedBy: v.classified_by, reason: v.class_reason };
}

/**
 * POST /api/students/me/videos/:id/feedback
 *   { opened: true, context }               the modal opened
 *   { watched: true, seconds, context }     the modal stayed open 30 s+ (seconds = how long so far)
 *   { helpful: true|false }                 thumbs up / down
 * The first watch also stores the approach and the current topic test score (score_before).
 */
export async function recordFeedback(userId, videoId, body = {}) {
  const [[video]] = await db.query('SELECT id, topic_id FROM videos WHERE id = ?', [videoId]);
  if (!video) throw ApiError.notFound('Video not found');
  const hasHelpful = typeof body.helpful === 'boolean';
  const opened = body.opened === true;
  const watched = body.watched === true;
  if (!hasHelpful && !opened && !watched) throw ApiError.badRequest('Send { helpful: true|false }, { opened: true } or { watched: true }');
  const context = CONTEXTS.includes(body.context) ? body.context : null;
  const seconds = Number.isFinite(Number(body.seconds)) ? Math.max(0, Math.min(36000, Math.round(Number(body.seconds)))) : null;

  let approach = null;
  let scoreBefore = null;
  if (watched) {
    approach = (await learnerFor(userId, video.topic_id)).approach;
    const [[m]] = await db.query('SELECT last_topic_test_score FROM topic_mastery WHERE user_id = ? AND topic_id = ?', [userId, video.topic_id]);
    scoreBefore = m?.last_topic_test_score ?? null;
  }

  await db.query(
    `INSERT INTO video_feedback (student_id, video_id, helpful, opened_at, watched_at, watch_seconds, context, approach, score_before)
     VALUES (?, ?, ?, ${opened || watched ? 'NOW()' : 'NULL'}, ${watched ? 'NOW()' : 'NULL'}, ?, ?, ?, ?)
     ON DUPLICATE KEY UPDATE
       helpful = ${hasHelpful ? 'VALUES(helpful)' : 'helpful'},
       opened_at = ${opened || watched ? 'COALESCE(opened_at, NOW())' : 'opened_at'},
       watched_at = ${watched ? 'COALESCE(watched_at, NOW())' : 'watched_at'},
       watch_seconds = GREATEST(COALESCE(watch_seconds, 0), COALESCE(VALUES(watch_seconds), 0)),
       context = COALESCE(context, VALUES(context)),
       approach = IF(watched_at IS NULL OR approach IS NULL, COALESCE(VALUES(approach), approach), approach),
       score_before = IF(${watched ? 1 : 0} = 1 AND score_before IS NULL, VALUES(score_before), score_before)`,
    [userId, videoId, hasHelpful ? (body.helpful ? 1 : 0) : null, watched ? seconds : null, context, approach, scoreBefore]);
  const [[row]] = await db.query('SELECT helpful, watched_at FROM video_feedback WHERE student_id = ? AND video_id = ?', [userId, videoId]);
  return { videoId, helpful: row.helpful, watched: Boolean(row.watched_at) };
}

// ---- Admin ----

// The next topic test after a watch is the "after" score: no grader hook, read from assessment_attempts.
const AFTER_SQL = `(SELECT a.score_pct FROM assessment_attempts a
   WHERE a.user_id = f.student_id AND a.topic_id = v.topic_id AND a.kind = 'topic' AND a.status = 'completed'
     AND a.completed_at > f.watched_at ORDER BY a.completed_at, a.id LIMIT 1)`;

/** Topics with counts (admin topic picker). */
export async function adminVideoTopics() {
  const [rows] = await db.query(
    `SELECT t.id, t.name, COUNT(v.id) AS total, COALESCE(SUM(v.approved = 1), 0) AS approved,
            COALESCE(SUM(v.source = 'youtube'), 0) AS youtube
       FROM topics t LEFT JOIN videos v ON v.topic_id = t.id
      WHERE t.id IN (?) GROUP BY t.id, t.name ORDER BY t.id`, [Object.keys(TOPIC_SHORT).map(Number)]);
  return rows.map((r) => ({ id: r.id, name: r.name, total: Number(r.total), approved: Number(r.approved), youtube: Number(r.youtube) }));
}

/** Every video for a topic (approved or not) with feedback counts and the average score change after watching. */
export async function adminVideosForTopic(topicId) {
  const topic = await topicInfo(topicId);
  const [rows] = await db.query(
    // Feedback is aggregated in a derived table (not "v.* ... GROUP BY v.id"), so it also passes
    // ONLY_FULL_GROUP_BY on servers that don't infer functional dependence. No feedback: helpful NULL, watched 0, as before.
    `SELECT v.*, fa.helpful, fa.not_helpful, COALESCE(fa.watched, 0) AS watched
       FROM videos v
       LEFT JOIN (SELECT video_id, SUM(helpful = 1) AS helpful, SUM(helpful = 0) AS not_helpful, SUM(watched_at IS NOT NULL) AS watched
                    FROM video_feedback GROUP BY video_id) fa ON fa.video_id = v.id
      WHERE v.topic_id = ?
      ORDER BY FIELD(v.source, 'curated', 'admin', 'youtube'), FIELD(v.kind, 'explainer','worked_example','deep_dive','recap','motivation'), v.id`, [topicId]);
  const [effects] = await db.query(
    `SELECT f.video_id, f.score_before, ${AFTER_SQL} AS score_after
       FROM video_feedback f JOIN videos v ON v.id = f.video_id
      WHERE v.topic_id = ? AND f.watched_at IS NOT NULL`, [topicId]);
  const [checks] = await db.query(
    `SELECT c.video_id, COUNT(*) AS n, SUM(c.passed) AS passed FROM video_checks c JOIN videos v ON v.id = c.video_id
      WHERE v.topic_id = ? GROUP BY c.video_id`, [topicId]);
  const checkBy = new Map(checks.map((c) => [c.video_id, { n: Number(c.n), passed: Number(c.passed) }]));
  const gain = new Map();
  for (const e of effects) {
    if (e.score_before == null || e.score_after == null) continue;
    const g = gain.get(e.video_id) || { n: 0, sum: 0 };
    g.n += 1; g.sum += Number(e.score_after) - Number(e.score_before);
    gain.set(e.video_id, g);
  }
  return {
    topic: { id: topic.id, name: topic.name, misconceptions: Object.entries(topic.misconceptions).map(([id, m]) => ({ id, label: m.label })) },
    videos: rows.map((v) => {
      const g = gain.get(v.id);
      return {
        ...publicVideo(parseRow(v)), approved: Boolean(v.approved), fetchedAt: v.fetched_at,
        classifiedBy: v.classified_by, reason: v.class_reason,
        helpful: Number(v.helpful) || 0, notHelpful: Number(v.not_helpful) || 0, watched: Number(v.watched) || 0,
        measured: g?.n || 0, avgChange: g ? Math.round((g.sum / g.n) * 10) / 10 : null,
        checks: checkBy.get(v.id)?.n ?? 0, checksPassed: checkBy.get(v.id)?.passed ?? 0,
      };
    }),
  };
}

/**
 * Add a video by URL. The id is parsed from the URL, then verified with YouTube oEmbed (exists and
 * embeddable); the real title and channel come from oEmbed, never from the admin. Duration comes from
 * the Data API when a key is set, else from the admin's minutes, else it stays empty.
 */
export async function adminAddVideo(topicId, body = {}) {
  await topicInfo(topicId);
  const youtubeId = parseYoutubeId(body.url);
  if (!youtubeId) throw ApiError.badRequest('That is not a YouTube video link');
  const meta = await verifyOembed(youtubeId);
  if (!meta.ok) throw ApiError.badRequest(meta.reason);
  let duration = null;
  const details = await fetchDetails([youtubeId]).catch(() => null);
  if (details?.[youtubeId]?.duration_sec) duration = details[youtubeId].duration_sec;
  else if (Number(body.minutes) > 0) duration = Math.round(Number(body.minutes) * 60);
  // Classified like every catalogue video; the admin's level/kind/pace win when given.
  const k = classifyVideo({ title: meta.title, channel: meta.channel, duration_sec: duration, description: details?.[youtubeId]?.description ?? '' }, Number(topicId));
  const kind = KINDS.includes(body.kind) ? body.kind : k.kind;
  const level = LEVELS.includes(body.level) ? body.level : k.level;
  const pace = PACES.includes(body.pace) ? body.pace : k.pace;
  const byAdmin = LEVELS.includes(body.level) || PACES.includes(body.pace);
  const mc = typeof body.misconceptionId === 'string' && body.misconceptionId.trim() ? body.misconceptionId.trim().slice(0, 64) : null;
  const [existing] = await db.query('SELECT id FROM videos WHERE topic_id = ? AND youtube_id = ?', [topicId, youtubeId]);
  if (existing.length) throw ApiError.badRequest('That video is already in this topic');
  const [r] = await db.query(
    `INSERT INTO videos (topic_id, youtube_id, title, channel, duration_sec, level, pace, kind, misconception_id,
       concepts, prerequisites, class_reason, classified_by, source, approved)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'admin', 1)`,
    [topicId, youtubeId, meta.title.slice(0, 255), meta.channel.slice(0, 255), duration, level, pace, kind, mc ?? k.misconception_id,
      JSON.stringify(k.concepts), JSON.stringify(k.prerequisites), `Added by an admin; rules said: ${k.reason}`, byAdmin ? 'admin' : 'rules']);
  return { id: r.insertId, youtubeId, title: meta.title, channel: meta.channel, durationSec: duration, level, pace, kind, relevant: k.relevant };
}

/** Admin student detail: "Videos watched" (title, topic, date, helpful?, test score before/after). */
export async function adminStudentVideos(studentId) {
  await requireStudent(studentId);
  const [rows] = await db.query(
    `SELECT f.video_id, v.title, v.channel, v.topic_id, t.name AS topic_name, f.watched_at, f.opened_at, f.helpful,
            f.watch_seconds, f.context, f.approach, f.score_before, ${AFTER_SQL} AS score_after,
            (SELECT CONCAT(c.correct, '/', c.total, ':', c.passed) FROM video_checks c
              WHERE c.student_id = f.student_id AND c.video_id = f.video_id ORDER BY c.id DESC LIMIT 1) AS last_check
       FROM video_feedback f JOIN videos v ON v.id = f.video_id JOIN topics t ON t.id = v.topic_id
      WHERE f.student_id = ? AND (f.watched_at IS NOT NULL OR f.helpful IS NOT NULL)
      ORDER BY COALESCE(f.watched_at, f.opened_at, f.updated_at) DESC`, [studentId]);
  return rows.map((r) => ({
    videoId: r.video_id, title: r.title, channel: r.channel, topicId: r.topic_id, topicName: r.topic_name,
    watchedAt: r.watched_at, openedAt: r.opened_at, helpful: r.helpful == null ? null : Boolean(r.helpful),
    watchSeconds: r.watch_seconds, context: r.context, approach: r.approach,
    approachLabel: APPROACH_LABEL[r.approach] || null,
    check: r.last_check ? { score: r.last_check.split(':')[0], passed: r.last_check.endsWith(':1') } : null,
    scoreBefore: r.score_before == null ? null : Number(r.score_before),
    scoreAfter: r.score_after == null ? null : Number(r.score_after),
  }));
}
