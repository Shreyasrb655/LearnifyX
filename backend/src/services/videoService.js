import db from '../config/database.js';
import { ApiError } from '../utils/ApiError.js';
import { mlRequest } from './mlService.js';
import { currentApproach } from './personalise/personaliseService.js';
import { rankVideos, whyLine, APPROACH_LABEL, APPROACH_RULES, minutes } from './videoRanking.js';
import { youtubeFallback, CACHE_DAYS, fetchDetails } from './youtubeVideos.js';
import { verifyOembed, parseYoutubeId } from './oembed.js';

// Phase 12: personalised videos. The ranking key is the student's current Phase 11 approach for the
// topic (read-only: approach_choices is never written here). Grading, scoring and the ML models are
// only read.

const SHOW = 3;
const KINDS = ['explainer', 'worked_example', 'deep_dive', 'recap', 'motivation'];
const LEVELS = ['basic', 'intermediate', 'advanced'];
const CONTEXTS = ['topic', 'complete', 'results'];

// Short names for why-lines ("Your approach for Bayes is ...").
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

const json = (v) => (v == null ? null : typeof v === 'string' ? JSON.parse(v) : v);

async function topicInfo(topicId) {
  const [[t]] = await db.query(
    `SELECT t.id, t.name, l.approaches FROM topics t
       LEFT JOIN lessons l ON l.topic_id = t.id AND l.is_published = 1 WHERE t.id = ?`, [topicId]);
  if (!t) throw ApiError.notFound('Topic not found');
  let misconceptions = {};
  try { misconceptions = json(t.approaches)?.misconceptions ?? {}; } catch { misconceptions = {}; }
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
  misconceptionId: v.misconception_id || null,
  source: v.source,
  thumbnail: `https://i.ytimg.com/vi/${v.youtube_id}/mqdefault.jpg`,
});

const VIDEO_COLS = 'id, topic_id, youtube_id, title, channel, duration_sec, level, kind, misconception_id, source, fetched_at';

/**
 * GET /api/students/me/videos?topicId=&limit=
 * { approach, approachLabel, topic, firedMisconceptions, neighbours, youtube, videos[] (each with whyLine) }
 */
export async function videosForStudent(userId, topicId, { limit = SHOW } = {}) {
  const topic = await topicInfo(topicId);
  const approach = await currentApproach(userId, topicId);

  let [videos] = await db.query(
    `SELECT ${VIDEO_COLS} FROM videos
      WHERE topic_id = ? AND approved = 1
        AND (source <> 'youtube' OR fetched_at > NOW() - INTERVAL ${CACHE_DAYS} DAY)`, [topicId]);

  // Ask YouTube (cached 7 days) only when the catalogue runs short for this approach.
  const yt = await youtubeFallback({ topicId, topicName: topic.name, approach, videos });
  if (yt.added.length) videos = videos.concat(yt.added);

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
  const ranked = rankVideos(videos, approach, { feedback, knn, fired }).slice(0, n);
  return {
    approach,
    approachLabel: APPROACH_LABEL[approach] || APPROACH_LABEL.discovery,
    topic: { id: topic.id, name: topic.name, short: topic.short },
    firedMisconceptions: [...fired],
    neighbours: neighbourIds.length,
    youtube: yt.status,
    videos: ranked.map((v) => ({
      ...publicVideo(v),
      score: v.score,
      parts: v.parts,
      forMisconception: v.parts.misconception > 0,
      fitsApproach: (APPROACH_RULES[approach] || APPROACH_RULES.discovery).kinds.includes(v.kind),
      whyLine: whyLine(v, approach, topic.short, {
        knn: knn.get(v.id), neighbours: neighbourIds.length,
        misconceptionLabel: topic.misconceptions[v.misconception_id]?.label,
      }),
      myFeedback: feedback.has(v.id) ? feedback.get(v.id) : null,
    })),
  };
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
    approach = await currentApproach(userId, video.topic_id);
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
    `SELECT v.*, SUM(f.helpful = 1) AS helpful, SUM(f.helpful = 0) AS not_helpful, SUM(f.watched_at IS NOT NULL) AS watched
       FROM videos v LEFT JOIN video_feedback f ON f.video_id = v.id
      WHERE v.topic_id = ? GROUP BY v.id
      ORDER BY FIELD(v.source, 'curated', 'admin', 'youtube'), FIELD(v.kind, 'explainer','worked_example','deep_dive','recap','motivation'), v.id`, [topicId]);
  const [effects] = await db.query(
    `SELECT f.video_id, f.score_before, ${AFTER_SQL} AS score_after
       FROM video_feedback f JOIN videos v ON v.id = f.video_id
      WHERE v.topic_id = ? AND f.watched_at IS NOT NULL`, [topicId]);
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
        ...publicVideo(v), approved: Boolean(v.approved), fetchedAt: v.fetched_at,
        helpful: Number(v.helpful) || 0, notHelpful: Number(v.not_helpful) || 0, watched: Number(v.watched) || 0,
        measured: g?.n || 0, avgChange: g ? Math.round((g.sum / g.n) * 10) / 10 : null,
      };
    }),
  };
}

/** Approve (approved=1) or remove (approved=0) a video. Removal is reversible; the row is kept. */
export async function adminSetApproved(videoId, approved) {
  const [r] = await db.query('UPDATE videos SET approved = ? WHERE id = ?', [approved ? 1 : 0, videoId]);
  if (!r.affectedRows) throw ApiError.notFound('Video not found');
  return { id: videoId, approved: Boolean(approved) };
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
  const kind = KINDS.includes(body.kind) ? body.kind : null;
  const level = LEVELS.includes(body.level) ? body.level : null;
  if (!kind || !level) throw ApiError.badRequest('Pick a kind and a level');
  const meta = await verifyOembed(youtubeId);
  if (!meta.ok) throw ApiError.badRequest(meta.reason);
  let duration = null;
  const details = await fetchDetails([youtubeId]).catch(() => null);
  if (details?.[youtubeId]?.duration_sec) duration = details[youtubeId].duration_sec;
  else if (Number(body.minutes) > 0) duration = Math.round(Number(body.minutes) * 60);
  const mc = typeof body.misconceptionId === 'string' && body.misconceptionId.trim() ? body.misconceptionId.trim().slice(0, 64) : null;
  const [existing] = await db.query('SELECT id FROM videos WHERE topic_id = ? AND youtube_id = ?', [topicId, youtubeId]);
  if (existing.length) throw ApiError.badRequest('That video is already in this topic');
  const [r] = await db.query(
    `INSERT INTO videos (topic_id, youtube_id, title, channel, duration_sec, level, kind, misconception_id, source, approved)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'admin', 1)`,
    [topicId, youtubeId, meta.title.slice(0, 255), meta.channel.slice(0, 255), duration, level, kind, mc]);
  return { id: r.insertId, youtubeId, title: meta.title, channel: meta.channel, durationSec: duration };
}

/** Admin student detail: "Videos watched" (title, topic, date, helpful?, test score before/after). */
export async function adminStudentVideos(studentId) {
  const [rows] = await db.query(
    `SELECT f.video_id, v.title, v.channel, v.topic_id, t.name AS topic_name, f.watched_at, f.opened_at, f.helpful,
            f.watch_seconds, f.context, f.approach, f.score_before, ${AFTER_SQL} AS score_after
       FROM video_feedback f JOIN videos v ON v.id = f.video_id JOIN topics t ON t.id = v.topic_id
      WHERE f.student_id = ? AND (f.watched_at IS NOT NULL OR f.helpful IS NOT NULL)
      ORDER BY COALESCE(f.watched_at, f.opened_at, f.updated_at) DESC`, [studentId]);
  return rows.map((r) => ({
    videoId: r.video_id, title: r.title, channel: r.channel, topicId: r.topic_id, topicName: r.topic_name,
    watchedAt: r.watched_at, openedAt: r.opened_at, helpful: r.helpful == null ? null : Boolean(r.helpful),
    watchSeconds: r.watch_seconds, context: r.context, approach: r.approach,
    approachLabel: APPROACH_LABEL[r.approach] || null,
    scoreBefore: r.score_before == null ? null : Number(r.score_before),
    scoreAfter: r.score_after == null ? null : Number(r.score_after),
  }));
}
