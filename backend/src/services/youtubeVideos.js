import db from '../config/database.js';
import { APPROACH_RULES, suits } from './videoRanking.js';

/**
 * Phase 12 step 3: YouTube Data API fallback (first built in Phase 10, now keyed by the Phase 11 approach).
 * When a topic has fewer than MIN_MATCHES approved catalogue videos that suit the student's approach, search
 * YouTube once (search.list + videos.list for durations) and cache the results in `videos` with
 * source='youtube'. A cached search is reused for CACHE_DAYS, so the API is never called on every page
 * load. Missing key, exceeded quota or a network failure -> silently curated only.
 * The key is read from process.env (backend/.env) and never leaves the server.
 */

export const MIN_MATCHES = 3;
export const CACHE_DAYS = 7;
const PER_SEARCH = 6;
const API = 'https://www.googleapis.com/youtube/v3';

// What to search for, per approach: keywords, the API's duration bucket (short < 4 min, medium 4-20,
// long > 20), and the kind/level stored on the cached rows.
export const APPROACH_SEARCH = {
  worked_example: { words: 'explained step by step for beginners', duration: 'medium', kind: 'explainer', level: 'basic' },
  discovery: { words: 'worked example', duration: 'medium', kind: 'worked_example', level: 'intermediate' },
  problem_first: { words: 'in depth lecture', duration: 'long', kind: 'deep_dive', level: 'advanced' },
  story: { words: 'real world example', duration: 'short', kind: 'motivation', level: 'basic' },
  recap_drill: { words: 'quick revision', duration: 'short', kind: 'recap', level: 'basic' },
};

// In-memory guards: a search that ran (even with 0 results) is not repeated for CACHE_DAYS, and a quota
// error stops all calls for QUOTA_BACKOFF_MS. Quota units used since the server started are counted.
const searched = new Map(); // `${topicId}:${approach}` -> time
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

/**
 * Data API videos.list for up to 50 ids -> { id: { duration_sec, embeddable, title, channel } }.
 * Returns null without a key or during a quota backoff. 1 quota unit per call.
 */
export async function fetchDetails(ids) {
  const key = (process.env.YOUTUBE_API_KEY || '').trim();
  if (!key || !ids.length || Date.now() < quotaBlockedUntil) return null;
  try {
    const list = await api('videos', { part: 'contentDetails,snippet,status', id: ids.slice(0, 50).join(',') }, key);
    quota.units += 1; quota.videoLists += 1;
    const out = {};
    for (const v of list.items || []) {
      out[v.id] = { duration_sec: isoDurationSec(v.contentDetails?.duration), embeddable: v.status?.embeddable !== false,
        title: decode(v.snippet?.title), channel: decode(v.snippet?.channelTitle) };
    }
    return out;
  } catch (e) {
    if (e.quota) quotaBlockedUntil = Date.now() + QUOTA_BACKOFF_MS;
    return null;
  }
}

/** Search YouTube for one topic + approach and upsert the results. Returns the inserted/updated rows. */
async function searchAndCache(topicId, topicName, approach, key) {
  const t = APPROACH_SEARCH[approach] || APPROACH_SEARCH.discovery;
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
export async function youtubeFallback({ topicId, topicName, approach, videos }) {
  const curatedMatches = videos.filter((v) => v.source !== 'youtube' && suits(v, approach)).length;
  if (curatedMatches >= MIN_MATCHES) return { status: 'not_needed', added: [] };

  const fresh = (v) => v.source === 'youtube' && Date.now() - new Date(v.fetched_at).getTime() < CACHE_DAYS * 86400000;
  const cachedForType = videos.some((v) => fresh(v) && APPROACH_RULES[approach]?.kinds.includes(v.kind));
  const k = `${topicId}:${approach}`;
  const recentlySearched = searched.has(k) && Date.now() - searched.get(k) < CACHE_DAYS * 86400000;
  if (cachedForType || recentlySearched) return { status: 'cached', added: [] };

  const key = (process.env.YOUTUBE_API_KEY || '').trim();
  if (!key) return { status: 'no_key', added: [] };
  if (Date.now() < quotaBlockedUntil) return { status: 'quota', added: [] };

  try {
    await searchAndCache(topicId, topicName, approach, key);
    searched.set(k, Date.now());
    const [rows] = await db.query(
      `SELECT id, topic_id, youtube_id, title, channel, duration_sec, level, kind, misconception_id, source, fetched_at
         FROM videos WHERE topic_id = ? AND approved = 1 AND source = 'youtube'
          AND fetched_at > NOW() - INTERVAL ${CACHE_DAYS} DAY`, [topicId]);
    const have = new Set(videos.map((v) => v.id));
    return { status: 'fetched', added: rows.filter((r) => !have.has(r.id)) };
  } catch (e) {
    if (e.quota) quotaBlockedUntil = Date.now() + QUOTA_BACKOFF_MS;
    else searched.set(k, Date.now() - (CACHE_DAYS * 86400000) + 10 * 60 * 1000); // retry a failed network call after 10 min
    console.warn(`[videos] YouTube fallback skipped for topic ${topicId} (${approach}): ${e.quota ? 'quota exceeded' : e.message}`);
    return { status: e.quota ? 'quota' : 'error', added: [] };
  }
}
