// Phase 12 catalogue loader (first written in Phase 10). Idempotent upsert into `videos` (migrations 17 + 19).
// Usage (from backend/): node scripts/load_videos.mjs [scripts/content/videos_ise4.json] [--topics 42,49] [--dry-run] [--no-verify]
//   Every youtube_id is re-checked through YouTube oEmbed before loading (title and channel must
//   match; an embed-disabled or removed video fails). --no-verify skips that (offline dry runs only).
//   --topics loads only those topics (the checkpoint loads Bayes and SQL first).
// Rules:
//   - everything is validated before any DB work; one transaction.
//   - each video's topic must exist and its name must match the file's `topics` map.
//   - youtube_id is an 11-char YouTube id; kind/level are the migration's enums; duration_sec > 0.
//   - every topic has at least 4 basic, 4 intermediate and 3 advanced videos (20 at most), 3+ kinds, and has 1+ video with a misconception_id that is one of that topic's Phase 11
//     misconceptions (lessons.approaches). Every video has a pace, concepts, prerequisites and a
//     classification reason (videoClassify.js). An admin's level/pace edit is never overwritten.
//   - upsert by (topic_id, youtube_id) with source='curated'; `approved` is left as it is on
//     existing rows (an admin may have removed one), new rows are approved. Curated rows of a loaded
//     topic that are no longer in the file are set approved=0 (kept, reversible).
import { readFileSync } from 'node:fs';
import path from 'node:path';
import pool from '../src/config/database.js';
import { verifyOembed } from '../src/services/oembed.js';

export const KINDS = ['explainer', 'worked_example', 'deep_dive', 'recap', 'motivation'];
export const LEVELS = ['basic', 'intermediate', 'advanced'];
export const PACES = ['slow', 'normal', 'dense'];
export const MIN_PER_LEVEL = { basic: 4, intermediate: 4, advanced: 3 };
// Kinds are style only (a score), so a topic needs 3+ different kinds, not all five.
export const MIN_KINDS = 3;
const ID_RE = /^[A-Za-z0-9_-]{11}$/;
const MC_RE = /^[a-z]+\.[a-z_]+$/;

/** misconceptions: { topicId: [ids] } from the lessons; null skips that check. */
export function validateCatalogue(doc, misconceptions = null) {
  const errors = [];
  if (!doc || !Array.isArray(doc.videos) || typeof doc.topics !== 'object') return ['file needs { topics: {id: name}, videos: [...] }'];
  const seen = new Set();
  const byTopic = new Map();
  doc.videos.forEach((v, i) => {
    const at = `videos[${i}] (${v.youtube_id})`;
    if (!doc.topics[v.topic_id]) errors.push(`${at}: topic_id ${v.topic_id} is not in the topics map`);
    if (!ID_RE.test(v.youtube_id || '')) errors.push(`${at}: bad youtube_id`);
    if (!KINDS.includes(v.kind)) errors.push(`${at}: bad kind ${v.kind}`);
    if (!LEVELS.includes(v.level)) errors.push(`${at}: bad level ${v.level}`);
    if (!PACES.includes(v.pace)) errors.push(`${at}: bad pace ${v.pace}`);
    if (!Array.isArray(v.concepts) || !v.concepts.length) errors.push(`${at}: no concepts`);
    if (!Array.isArray(v.prerequisites)) errors.push(`${at}: prerequisites must be a list`);
    if (!v.reason?.trim()) errors.push(`${at}: no classification reason`);
    if (!(Number.isInteger(v.duration_sec) && v.duration_sec > 0)) errors.push(`${at}: duration_sec must be a positive integer`);
    if (!v.title?.trim() || v.title.length > 255) errors.push(`${at}: title missing or too long`);
    if (!v.channel?.trim() || v.channel.length > 255) errors.push(`${at}: channel missing or too long`);
    if (v.misconception_id != null) {
      if (typeof v.misconception_id !== 'string' || !MC_RE.test(v.misconception_id)) errors.push(`${at}: bad misconception_id`);
      else if (misconceptions?.[v.topic_id] && !misconceptions[v.topic_id].includes(v.misconception_id)) {
        errors.push(`${at}: ${v.misconception_id} is not one of topic ${v.topic_id}'s misconceptions (${misconceptions[v.topic_id].join(', ')})`);
      }
    }
    const key = `${v.topic_id}:${v.youtube_id}`;
    if (seen.has(key)) errors.push(`${at}: duplicate in topic ${v.topic_id}`);
    seen.add(key);
    if (!byTopic.has(v.topic_id)) byTopic.set(v.topic_id, []);
    byTopic.get(v.topic_id).push(v);
  });
  for (const id of Object.keys(doc.topics)) {
    const list = byTopic.get(Number(id)) || [];
    if (list.length > 20) errors.push(`topic ${id}: at most 20 videos, has ${list.length}`);
    for (const [lv, n] of Object.entries(MIN_PER_LEVEL)) {
      const have = list.filter((v) => v.level === lv).length;
      if (have < n) errors.push(`topic ${id}: needs ${n}+ ${lv} videos, has ${have}`);
    }
    const kinds = new Set(list.map((v) => v.kind));
    if (kinds.size < MIN_KINDS) errors.push(`topic ${id}: needs ${MIN_KINDS}+ kinds, has ${[...kinds].join(', ')}`);
    if (!list.some((v) => v.misconception_id)) errors.push(`topic ${id}: no video tagged with a misconception_id`);
  }
  return errors;
}

async function checkOembed(v) {
  const o = await verifyOembed(v.youtube_id);
  if (!o.ok) return `oEmbed: ${o.reason}`;
  if (o.title !== v.title) return `title changed: "${o.title}"`;
  if (o.channel !== v.channel) return `channel changed: "${o.channel}"`;
  return null;
}

async function main() {
  const args = process.argv.slice(2);
  const ti = args.indexOf('--topics');
  const only = ti >= 0 ? args[ti + 1].split(',').map(Number) : null;
  if (ti >= 0) args.splice(ti, 2);
  const file = args.find((a) => !a.startsWith('--')) || 'scripts/content/videos_ise4.json';
  const dryRun = args.includes('--dry-run');
  const full = JSON.parse(readFileSync(path.resolve(file), 'utf8'));
  const doc = only
    ? { ...full, topics: Object.fromEntries(Object.entries(full.topics).filter(([id]) => only.includes(Number(id)))),
        videos: full.videos.filter((v) => only.includes(v.topic_id)) }
    : full;
  const topicIds = Object.keys(doc.topics).map(Number);
  if (!topicIds.length) { console.error('no topics to load'); process.exitCode = 1; return; }

  // Each topic's Phase 11 misconception ids, from its published lesson's approaches.
  const [lessonRows] = await pool.query('SELECT topic_id, approaches FROM lessons WHERE is_published = 1 AND topic_id IN (?)', [topicIds]);
  const misconceptions = {};
  for (const r of lessonRows) {
    const a = typeof r.approaches === 'string' ? JSON.parse(r.approaches) : r.approaches;
    misconceptions[r.topic_id] = Object.keys(a?.misconceptions ?? {});
  }
  const errors = validateCatalogue(doc, misconceptions);
  const [rows] = await pool.query('SELECT id, name FROM topics WHERE id IN (?)', [topicIds]);
  const names = new Map(rows.map((r) => [r.id, r.name]));
  for (const [id, name] of Object.entries(doc.topics)) {
    if (!names.has(Number(id))) errors.push(`topic ${id} does not exist in the DB`);
    else if (names.get(Number(id)) !== name) errors.push(`topic ${id} is "${names.get(Number(id))}" in the DB, not "${name}"`);
  }
  if (!args.includes('--no-verify')) {
    for (const v of doc.videos) {
      const problem = await checkOembed(v);
      if (problem) errors.push(`${v.youtube_id}: ${problem}`);
    }
    console.log(`oEmbed re-checked ${doc.videos.length} videos`);
  }
  if (errors.length) {
    console.error(`Refusing to load ${file}:\n  - ${errors.join('\n  - ')}`);
    process.exitCode = 1;
    return;
  }

  const perTopic = {};
  for (const v of doc.videos) perTopic[v.topic_id] = (perTopic[v.topic_id] || 0) + 1;
  console.log(`${doc.videos.length} videos valid across ${Object.keys(perTopic).length} topics:`, perTopic);
  if (dryRun) { console.log('--dry-run: nothing written'); return; }

  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const [[before]] = await conn.query("SELECT COUNT(*) AS n FROM videos WHERE source = 'curated'");
    for (const v of doc.videos) {
      await conn.query(
        `INSERT INTO videos (topic_id, youtube_id, title, channel, duration_sec, level, pace, kind, misconception_id,
           concepts, prerequisites, class_reason, classified_by, source, approved, fetched_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'rules', 'curated', 1, NOW())
         ON DUPLICATE KEY UPDATE title = VALUES(title), channel = VALUES(channel), duration_sec = VALUES(duration_sec),
           level = IF(classified_by = 'admin', level, VALUES(level)), pace = IF(classified_by = 'admin', pace, VALUES(pace)),
           kind = VALUES(kind), misconception_id = VALUES(misconception_id), concepts = VALUES(concepts),
           prerequisites = VALUES(prerequisites), class_reason = IF(classified_by = 'admin', class_reason, VALUES(class_reason)),
           source = 'curated'`,
        [v.topic_id, v.youtube_id, v.title, v.channel, v.duration_sec, v.level, v.pace, v.kind, v.misconception_id ?? null,
          JSON.stringify(v.concepts), JSON.stringify(v.prerequisites), v.reason]);
    }
    for (const topicId of topicIds) {
      const keep = doc.videos.filter((v) => v.topic_id === topicId).map((v) => v.youtube_id);
      const [r] = await conn.query(
        "UPDATE videos SET approved = 0 WHERE topic_id = ? AND source = 'curated' AND approved = 1 AND youtube_id NOT IN (?)", [topicId, keep]);
      if (r.affectedRows) console.log(`topic ${topicId}: ${r.affectedRows} older curated video(s) not in the file set to approved=0`);
    }
    const [[after]] = await conn.query("SELECT COUNT(*) AS n FROM videos WHERE source = 'curated'");
    await conn.commit();
    console.log(`upserted ${doc.videos.length} videos (${after.n - before.n} new); curated rows now ${after.n}`);
  } catch (e) {
    await conn.rollback();
    throw e;
  } finally {
    conn.release();
  }
}

if (process.argv[1]?.replace(/\\/g, '/').endsWith('scripts/load_videos.mjs')) {
  main().catch((e) => { console.error(e); process.exitCode = 1; }).finally(() => pool.end());
}
