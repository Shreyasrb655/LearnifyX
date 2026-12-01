import db from '../config/database.js';
import { TYPE_RULES, matchesType } from './videoRanking.js';

/**
 * Phase 10 step 5: YouTube Data API fallback.
 * When a topic has fewer than MIN_MATCHES approved curated videos that fit the learner type, search
 * YouTube once (search.list + videos.list for durations) and cache the results in `videos` with
 * source='youtube'. A cached search is reused for CACHE_DAYS, so the API is never called on every page
 * load. Missing key, exceeded quota or a network failure -> silently curated only.
 * The key is read from process.env (backend/.env) and never leaves the server.
 */

export const MIN_MATCHES = 3;
export const CACHE_DAYS = 7;
const PER_SEARCH = 6;
const API = 'https://www.googleapis.com/youtube/v3';

// What to search for, per learner type: keywords, the API's duration bucket, and the kind/level stored.
export const TYPE_SEARCH = {
  struggling: { words: 'explained for beginners', duration: 'medium', kind: 'explainer', level: 'basic' },
  rushing: { words: 'recap in 5 minutes', duration: 'short', kind: 'recap', level: 'basic' },
  disengaged: { words: 'why it matters introduction', duration: 'short', kind: 'motivation', level: 'basic' },
  developing: { words: 'worked example step by step', duration: 'medium', kind: 'worked_example', level: 'intermediate' },
  strong: { words: 'in depth lecture', duration: 'long', kind: 'deep_dive', level: 'advanced' },
};

// In-memory guards: a search that ran (even with 0 results) is not repeated for CACHE_DAYS, and a quota
// error stops all calls for QUOTA_BACKOFF_MS. Quota units used since the server started are counted.
const searched = new Map(); // `${topicId}:${type}` -> time
const QUOTA_BACKOFF_MS = 6 * 60 * 60 * 1000;
let quotaBlockedUntil = 0;
export const quota = { units: 0, searches: 0, videoLists: 0 };

/** ISO 8601 duration (PT1H2M3S) -> seconds. */
export function isoDurationSec(s) {
  const m = /^P(?:(\d+)D)?T?(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$/.exec(s || '');
  if (!m) return null;
  return (+m[1] || 0) * 86400 + (+m[2] || 0) * 3600 + (+m[3] || 0) * 60 + (+m[4] || 0);
}

const decode = (s) => String(s || '').replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>');

async function api(path, params, key) {
  const url = new URL(`${API}/${path}`);
  for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v);
  url.searchParams.set('key', key);
  const res = await fetch(url, { signal: AbortSignal.timeout(6000) });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const reason = data?.error?.errors?.[0]?.reason || '';
    const err = new Error(`YouTube API ${res.status} ${reason}`);
    err.quota = res.status === 403 && /quota|rateLimit|dailyLimit/i.test(reason);
    throw err;
  }
  return data;
}

/** Search YouTube for one topic + type and upsert the results. Returns the inserted/updated rows. */
async function searchAndCache(topicId, topicName, type, key) {
  const t = TYPE_SEARCH[type] || TYPE_SEARCH.developing;
  const search = await api('search', {
    part: 'snippet', type: 'video', maxResults: String(PER_SEARCH), q: `${topicName} ${t.words}`,
    safeSearch: 'strict', relevanceLanguage: 'en', videoEmbeddable: 'true', videoDuration: t.duration,
  }, key);
  quota.units += 100; quota.searches += 1;
  const ids = (search.items || []).map((i) => i.id?.videoId).filter(Boolean);
  if (!ids.length) return [];
  const list = await api('videos', { part: 'contentDetails,snippet,status', id: ids.join(',') }, key);
  quota.units += 1; quota.videoLists += 1;
  const rows = [];
  for (const v of list.items || []) {
    if (v.status?.embeddable === false) continue;
    const row = {
      topic_id: topicId, youtube_id: v.id, title: decode(v.snippet?.title).slice(0, 255),
      channel: decode(v.snippet?.channelTitle).slice(0, 255), duration_sec: isoDurationSec(v.contentDetails?.duration),
      level: t.level, kind: t.kind,
    };
    if (!row.title || !row.channel) continue;
    // Never overwrite a curated row with the same id; refresh a cached YouTube row's details and time.
    await db.query(
      `INSERT INTO videos (topic_id, youtube_id, title, channel, duration_sec, level, kind, source, approved, fetched_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, 'youtube', 1, NOW())
       ON DUPLICATE KEY UPDATE
         title = IF(source = 'youtube', VALUES(title), title),
         channel = IF(source = 'youtube', VALUES(channel), channel),
         duration_sec = IF(source = 'youtube', VALUES(duration_sec), duration_sec),
         fetched_at = IF(source = 'youtube', NOW(), fetched_at)`,
      [row.topic_id, row.youtube_id, row.title, row.channel, row.duration_sec, row.level, row.kind]);
    rows.push(row);
  }
  return rows;
}

/**
 * videos = the topic's approved rows already loaded (curated + any cached YouTube rows).
 * Returns { status, added } where added are fresh YouTube rows to rank alongside, and status is one of
 *   not_needed | cached | fetched | no_key | quota | error
 */
export async function youtubeFallback({ topicId, topicName, type, videos }) {
  const curatedMatches = videos.filter((v) => v.source === 'curated' && matchesType(v, type)).length;
  if (curatedMatches >= MIN_MATCHES) return { status: 'not_needed', added: [] };

  const fresh = (v) => v.source === 'youtube' && Date.now() - new Date(v.fetched_at).getTime() < CACHE_DAYS * 86400000;
  const cachedForType = videos.some((v) => fresh(v) && TYPE_RULES[type]?.kinds.includes(v.kind));
  const k = `${topicId}:${type}`;
  const recentlySearched = searched.has(k) && Date.now() - searched.get(k) < CACHE_DAYS * 86400000;
  if (cachedForType || recentlySearched) return { status: 'cached', added: [] };

  const key = (process.env.YOUTUBE_API_KEY || '').trim();
  if (!key) return { status: 'no_key', added: [] };
  if (Date.now() < quotaBlockedUntil) return { status: 'quota', added: [] };

  try {
    await searchAndCache(topicId, topicName, type, key);
    searched.set(k, Date.now());
    const [rows] = await db.query(
      `SELECT id, topic_id, youtube_id, title, channel, duration_sec, level, kind, source, fetched_at
         FROM videos WHERE topic_id = ? AND approved = 1 AND source = 'youtube'
          AND fetched_at > NOW() - INTERVAL ${CACHE_DAYS} DAY`, [topicId]);
    const have = new Set(videos.map((v) => v.id));
    return { status: 'fetched', added: rows.filter((r) => !have.has(r.id)) };
  } catch (e) {
    if (e.quota) quotaBlockedUntil = Date.now() + QUOTA_BACKOFF_MS;
    else searched.set(k, Date.now() - (CACHE_DAYS * 86400000) + 10 * 60 * 1000); // retry a failed network call after 10 min
    console.warn(`[videos] YouTube fallback skipped for topic ${topicId} (${type}): ${e.quota ? 'quota exceeded' : e.message}`);
    return { status: e.quota ? 'quota' : 'error', added: [] };
  }
}
