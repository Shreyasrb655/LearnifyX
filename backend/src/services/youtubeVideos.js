import db from '../config/database.js';
import { env } from '../config/environment.js';
import { classifyVideo } from './videoClassify.js';
import { isDenied, isShort, isNonEnglish } from './videoSources.js';

/**
 * Phase 12 step 3: YouTube Data API fallback, through the SAME gates as the catalogue.
 * When fewer than MIN_MATCHES approved catalogue videos pass a student's level + pace gates, search
 * YouTube once for that (topic, level, pace set), classify every result with videoClassify.js, and
 * cache only the ones that are relevant to the topic (its keywords in the title/description), at
 * exactly the gated level and an allowed pace, not Shorts (< 2 min or #shorts) and not from a
 * re-upload/compilation channel (videoSources.js). Reputable channels rank higher. If nothing
 * passes, the student simply sees fewer videos.
 * A search is reused for CACHE_DAYS, so the API is never called per page load. Missing key, quota or
 * network failure -> catalogue only, silently. The key stays on the server.
 */

export const MIN_MATCHES = 3;
export const CACHE_DAYS = 7;
const PER_SEARCH = 15;
const API = 'https://www.googleapis.com/youtube/v3';

// Search words per level, and the API duration bucket per pace set.
const LEVEL_WORDS = { basic: 'explained for beginners', intermediate: 'examples explained', advanced: 'lecture in depth' };
const durationFor = (paces) => (paces.includes('dense') ? 'short' : paces.includes('slow') ? 'medium' : 'any');

// In-memory guards: a search that ran (even with 0 results) is not repeated for CACHE_DAYS; a quota
// error stops all calls for QUOTA_BACKOFF_MS. Units used since the server started are counted.
const searched = new Map(); // `${topicId}:${level}:${paces}` -> time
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
 * Data API videos.list for up to 50 ids -> { id: { duration_sec, embeddable, title, channel, description } }.
 * Returns null without a key or during a quota backoff. 1 quota unit per call.
 */
export async function fetchDetails(ids) {
  const key = env.YOUTUBE_API_KEY;
  if (!key || !ids.length || Date.now() < quotaBlockedUntil) return null;
  try {
    const list = await api('videos', { part: 'contentDetails,snippet,status', id: ids.slice(0, 50).join(',') }, key);
    quota.units += 1; quota.videoLists += 1;
    const out = {};
    for (const v of list.items || []) {
      out[v.id] = { duration_sec: isoDurationSec(v.contentDetails?.duration), embeddable: v.status?.embeddable !== false,
        title: decode(v.snippet?.title), channel: decode(v.snippet?.channelTitle), description: decode(v.snippet?.description) };
    }
    return out;
  } catch (e) {
    if (e.quota) quotaBlockedUntil = Date.now() + QUOTA_BACKOFF_MS;
    return null;
  }
}

/** Search, classify, keep only results that pass the gates, and cache them. Returns how many were kept. */
async function searchAndCache(topicId, topicName, level, paces, key) {
  const search = await api('search', {
    part: 'snippet', type: 'video', maxResults: String(PER_SEARCH), q: `${topicName} ${LEVEL_WORDS[level]}`,
    safeSearch: 'strict', relevanceLanguage: 'en', videoEmbeddable: 'true', videoDuration: durationFor(paces),
  }, key);
  quota.units += 100; quota.searches += 1;
  const ids = (search.items || []).map((i) => i.id?.videoId).filter(Boolean);
  if (!ids.length) return 0;
  const list = await api('videos', { part: 'contentDetails,snippet,status', id: ids.join(',') }, key);
  quota.units += 1; quota.videoLists += 1;
  let kept = 0;
  for (const v of list.items || []) {
    if (v.status?.embeddable === false || v.status?.privacyStatus !== 'public') continue;
    const lang = v.snippet?.defaultAudioLanguage || v.snippet?.defaultLanguage;
    if (lang && !/^en/i.test(lang)) continue;
    const row = {
      title: decode(v.snippet?.title).slice(0, 255), channel: decode(v.snippet?.channelTitle).slice(0, 255),
      duration_sec: isoDurationSec(v.contentDetails?.duration), description: decode(v.snippet?.description),
    };
    if (!row.title || !row.channel) continue;
    if (isShort(row.duration_sec, row.title, row.description) || isDenied(row.channel, row.title) || isNonEnglish(row.title)) continue; // no Shorts, re-uploads or other languages
    const k = classifyVideo(row, topicId);
    if (!k.relevant || k.level !== level || !paces.includes(k.pace)) continue; // same gates as the catalogue
    // Never overwrite a catalogue row with the same id; refresh a cached YouTube row.
    await db.query(
      `INSERT INTO videos (topic_id, youtube_id, title, channel, duration_sec, level, pace, kind, misconception_id,
         concepts, prerequisites, class_reason, classified_by, source, approved, fetched_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'rules', 'youtube', 1, NOW())
       ON DUPLICATE KEY UPDATE
         title = IF(source = 'youtube', VALUES(title), title), channel = IF(source = 'youtube', VALUES(channel), channel),
         duration_sec = IF(source = 'youtube', VALUES(duration_sec), duration_sec),
         level = IF(source = 'youtube' AND classified_by = 'rules', VALUES(level), level),
         pace = IF(source = 'youtube' AND classified_by = 'rules', VALUES(pace), pace),
         kind = IF(source = 'youtube', VALUES(kind), kind), concepts = IF(source = 'youtube', VALUES(concepts), concepts),
         prerequisites = IF(source = 'youtube', VALUES(prerequisites), prerequisites),
         class_reason = IF(source = 'youtube' AND classified_by = 'rules', VALUES(class_reason), class_reason),
         fetched_at = IF(source = 'youtube', NOW(), fetched_at)`,
      [topicId, v.id, row.title, row.channel, row.duration_sec, k.level, k.pace, k.kind, k.misconception_id,
        JSON.stringify(k.concepts), JSON.stringify(k.prerequisites), `YouTube fallback search; ${k.reason}`]);
    kept += 1;
  }
  return kept;
}

/**
 * gated = catalogue/cached videos that already pass this student's gates.
 * Returns { status } of not_needed | cached | fetched | no_key | quota | error; the caller re-reads
 * the topic's videos when status is 'fetched'.
 */
export async function youtubeFallback({ topicId, topicName, level, paces, gated }) {
  if (gated.filter((v) => v.source !== 'youtube').length >= MIN_MATCHES) return { status: 'not_needed' };
  const k = `${topicId}:${level}:${[...paces].sort().join('+')}`;
  const recentlySearched = searched.has(k) && Date.now() - searched.get(k) < CACHE_DAYS * 86400000;
  if (recentlySearched) return { status: 'cached' };
  // A fresh cached search for this level (from an earlier server run) counts as done too.
  const [[c]] = await db.query(
    `SELECT COUNT(*) AS n FROM videos WHERE topic_id = ? AND source = 'youtube' AND level = ? AND pace IN (?)
        AND fetched_at > NOW() - INTERVAL ${CACHE_DAYS} DAY`, [topicId, level, paces]);
  if (Number(c.n) > 0) { searched.set(k, Date.now()); return { status: 'cached' }; }

  const key = env.YOUTUBE_API_KEY;
  if (!key) return { status: 'no_key' };
  if (Date.now() < quotaBlockedUntil) return { status: 'quota' };
  try {
    const kept = await searchAndCache(topicId, topicName, level, paces, key);
    searched.set(k, Date.now());
    return { status: kept ? 'fetched' : 'cached' };
  } catch (e) {
    if (e.quota) quotaBlockedUntil = Date.now() + QUOTA_BACKOFF_MS;
    else searched.set(k, Date.now() - (CACHE_DAYS * 86400000) + 10 * 60 * 1000); // retry a failed network call after 10 min
    console.warn(`[videos] YouTube fallback skipped for topic ${topicId} (${level}): ${e.quota ? 'quota exceeded' : e.message}`);
    return { status: e.quota ? 'quota' : 'error' };
  }
}
