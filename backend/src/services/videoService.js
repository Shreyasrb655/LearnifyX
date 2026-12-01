import db from '../config/database.js';
import { ApiError } from '../utils/ApiError.js';
import { mlRequest } from './mlService.js';
import { learnerTypeFor } from './learnerType.js';
import { rankVideos, whyLine, TYPE_LABEL } from './videoRanking.js';
import { youtubeFallback, CACHE_DAYS } from './youtubeVideos.js';

const SHOW = 3;

// KNN neighbours (ml-service /reco), cached briefly; [] when the service is down or the student has no profile.
const knnCache = new Map();
const KNN_TTL_MS = 5 * 60 * 1000;
async function knnNeighbourIds(userId) {
  const hit = knnCache.get(userId);
  if (hit && Date.now() - hit.at < KNN_TTL_MS) return hit.ids;
  let ids = null;
  try {
    const r = await mlRequest(`/reco/student/${userId}`, { query: { limit: 1 }, timeoutMs: 5000 });
    ids = r?.status === 'ok' && Array.isArray(r.neighbours?.ids) ? r.neighbours.ids : [];
  } catch {
    ids = null;
  }
  if (ids) knnCache.set(userId, { at: Date.now(), ids });
  return ids || [];
}

const publicVideo = (v) => ({
  id: v.id,
  youtubeId: v.youtube_id,
  title: v.title,
  channel: v.channel,
  durationSec: v.duration_sec,
  kind: v.kind,
  level: v.level,
  source: v.source,
  thumbnail: `https://i.ytimg.com/vi/${v.youtube_id}/mqdefault.jpg`,
});

/**
 * GET /api/students/me/videos?topicId=
 * { learnerType, learnerLabel, reason, topic, videos[3] (each with whyLine), neighbours, youtube }
 */
export async function videosForStudent(userId, topicId) {
  const lt = await learnerTypeFor(userId, topicId);
  if (!lt) throw ApiError.notFound('Topic not found');
  const type = lt.type;

  let [videos] = await db.query(
    `SELECT id, topic_id, youtube_id, title, channel, duration_sec, level, kind, source, fetched_at
       FROM videos
      WHERE topic_id = ? AND approved = 1
        AND (source = 'curated' OR fetched_at > NOW() - INTERVAL ${CACHE_DAYS} DAY)`, [topicId]);

  // Step 5: ask YouTube (cached 7 days) only when curated matches for this type run short.
  const yt = await youtubeFallback({ topicId, topicName: lt.topic.name, type, videos });
  if (yt.added.length) videos = videos.concat(yt.added);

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

  const ranked = rankVideos(videos, type, { feedback, knn }).slice(0, SHOW);
  return {
    learnerType: type,
    learnerLabel: TYPE_LABEL[type],
    reason: lt.reason,
    signals: lt.signals,
    topic: lt.topic,
    atRisk: lt.atRisk, // null = ml-service unavailable, DB mastery only
    neighbours: neighbourIds.length,
    youtube: yt.status,
    videos: ranked.map((v) => ({
      ...publicVideo(v),
      score: v.score,
      whyLine: whyLine(v, type, lt.topic.name, { knn: knn.get(v.id), neighbours: neighbourIds.length }),
      myFeedback: feedback.has(v.id) ? { helpful: feedback.get(v.id).helpful, watched: feedback.get(v.id).watched } : null,
    })),
  };
}

/** POST /api/students/me/videos/:id/feedback { helpful: true|false } or { watched: true } */
export async function recordFeedback(userId, videoId, body = {}) {
  const [[video]] = await db.query('SELECT id FROM videos WHERE id = ?', [videoId]);
  if (!video) throw ApiError.notFound('Video not found');
  const hasHelpful = typeof body.helpful === 'boolean';
  const watched = body.watched === true;
  if (!hasHelpful && !watched) throw ApiError.badRequest('Send { helpful: true|false } or { watched: true }');
  await db.query(
    `INSERT INTO video_feedback (student_id, video_id, helpful, watched_at)
     VALUES (?, ?, ?, ${watched ? 'NOW()' : 'NULL'})
     ON DUPLICATE KEY UPDATE
       helpful = ${hasHelpful ? 'VALUES(helpful)' : 'helpful'},
       watched_at = ${watched ? 'COALESCE(watched_at, NOW())' : 'watched_at'}`,
    [userId, videoId, hasHelpful ? (body.helpful ? 1 : 0) : null]);
  const [[row]] = await db.query('SELECT helpful, watched_at FROM video_feedback WHERE student_id = ? AND video_id = ?', [userId, videoId]);
  return { videoId, helpful: row.helpful, watched: Boolean(row.watched_at) };
}

// ---- Phase 10 step 7: admin review ----

/** Topics that have videos, with counts (admin topic picker). */
export async function adminVideoTopics() {
  const [rows] = await db.query(
    `SELECT t.id, t.name, COUNT(v.id) AS total, SUM(v.approved = 1) AS approved, SUM(v.source = 'youtube') AS youtube
       FROM videos v JOIN topics t ON t.id = v.topic_id GROUP BY t.id, t.name ORDER BY t.id`);
  return rows.map((r) => ({ id: r.id, name: r.name, total: Number(r.total), approved: Number(r.approved), youtube: Number(r.youtube) }));
}

/** Every video for a topic (approved or not) with feedback counts. */
export async function adminVideosForTopic(topicId) {
  const [rows] = await db.query(
    `SELECT v.*, SUM(f.helpful = 1) AS helpful, SUM(f.helpful = 0) AS not_helpful, SUM(f.watched_at IS NOT NULL) AS watched
       FROM videos v LEFT JOIN video_feedback f ON f.video_id = v.id
      WHERE v.topic_id = ? GROUP BY v.id ORDER BY v.source, FIELD(v.kind, 'explainer','worked_example','deep_dive','recap','motivation'), v.id`, [topicId]);
  return rows.map((v) => ({
    ...publicVideo(v), approved: Boolean(v.approved), fetchedAt: v.fetched_at,
    helpful: Number(v.helpful) || 0, notHelpful: Number(v.not_helpful) || 0, watched: Number(v.watched) || 0,
  }));
}

/** Approve (approved=1) or remove (approved=0) a video. Removal is reversible; the row is kept. */
export async function adminSetApproved(videoId, approved) {
  const [r] = await db.query('UPDATE videos SET approved = ? WHERE id = ?', [approved ? 1 : 0, videoId]);
  if (!r.affectedRows) throw ApiError.notFound('Video not found');
  return { id: videoId, approved: Boolean(approved) };
}
