// Phase 10 curated video loader. Idempotent upsert into `videos` (migration 17).
// Usage (from backend/): node scripts/load_videos.mjs [scripts/content/videos_ise4.json] [--dry-run] [--verify]
//   --verify  re-checks every youtube_id through YouTube oEmbed before loading (the title and
//             channel must still match; an embed-disabled or removed video fails).
// Rules:
//   - everything is validated before any DB work; one transaction.
//   - each video's topic must exist and its name must match the file's `topics` map.
//   - youtube_id is an 11-char YouTube id; kind/level are the migration's enums; duration_sec > 0.
//   - every topic has 3+ videos and covers explainer, worked_example, deep_dive and recap.
//   - upsert by (topic_id, youtube_id) with source='curated'; `approved` is left as it is on
//     existing rows (an admin may have removed one), new rows are approved.
import { readFileSync } from 'node:fs';
import path from 'node:path';
import pool from '../src/config/database.js';

export const KINDS = ['explainer', 'worked_example', 'deep_dive', 'recap', 'motivation'];
export const LEVELS = ['basic', 'intermediate', 'advanced'];
export const REQUIRED_KINDS = ['explainer', 'worked_example', 'deep_dive', 'recap'];
const ID_RE = /^[A-Za-z0-9_-]{11}$/;

export function validateCatalogue(doc) {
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
    if (!(Number.isInteger(v.duration_sec) && v.duration_sec > 0)) errors.push(`${at}: duration_sec must be a positive integer`);
    if (!v.title?.trim() || v.title.length > 255) errors.push(`${at}: title missing or too long`);
    if (!v.channel?.trim() || v.channel.length > 255) errors.push(`${at}: channel missing or too long`);
    const key = `${v.topic_id}:${v.youtube_id}`;
    if (seen.has(key)) errors.push(`${at}: duplicate in topic ${v.topic_id}`);
    seen.add(key);
    if (!byTopic.has(v.topic_id)) byTopic.set(v.topic_id, []);
    byTopic.get(v.topic_id).push(v);
  });
  for (const id of Object.keys(doc.topics)) {
    const list = byTopic.get(Number(id)) || [];
    if (list.length < 3) errors.push(`topic ${id}: needs 3+ videos, has ${list.length}`);
    for (const k of REQUIRED_KINDS) if (!list.some((v) => v.kind === k)) errors.push(`topic ${id}: no ${k}`);
  }
  return errors;
}

async function verifyOembed(v) {
  const url = `https://www.youtube.com/oembed?url=${encodeURIComponent(`https://www.youtube.com/watch?v=${v.youtube_id}`)}&format=json`;
  const res = await fetch(url, { signal: AbortSignal.timeout(10000) });
  if (!res.ok) return `oEmbed ${res.status}`;
  const j = await res.json();
  if (j.title !== v.title) return `title changed: "${j.title}"`;
  if (j.author_name !== v.channel) return `channel changed: "${j.author_name}"`;
  return null;
}

async function main() {
  const args = process.argv.slice(2);
  const file = args.find((a) => !a.startsWith('--')) || 'scripts/content/videos_ise4.json';
  const dryRun = args.includes('--dry-run');
  const doc = JSON.parse(readFileSync(path.resolve(file), 'utf8'));

  const errors = validateCatalogue(doc);
  const [rows] = await pool.query('SELECT id, name FROM topics WHERE id IN (?)', [Object.keys(doc.topics).map(Number)]);
  const names = new Map(rows.map((r) => [r.id, r.name]));
  for (const [id, name] of Object.entries(doc.topics)) {
    if (!names.has(Number(id))) errors.push(`topic ${id} does not exist in the DB`);
    else if (names.get(Number(id)) !== name) errors.push(`topic ${id} is "${names.get(Number(id))}" in the DB, not "${name}"`);
  }
  if (args.includes('--verify')) {
    for (const v of doc.videos) {
      const problem = await verifyOembed(v);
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
        `INSERT INTO videos (topic_id, youtube_id, title, channel, duration_sec, level, kind, source, approved, fetched_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, 'curated', 1, NOW())
         ON DUPLICATE KEY UPDATE title = VALUES(title), channel = VALUES(channel), duration_sec = VALUES(duration_sec),
           level = VALUES(level), kind = VALUES(kind), source = 'curated'`,
        [v.topic_id, v.youtube_id, v.title, v.channel, v.duration_sec, v.level, v.kind]);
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

if (import.meta.url === `file:///${process.argv[1].replace(/\\/g, '/')}` || process.argv[1]?.endsWith('load_videos.mjs')) {
  main().catch((e) => { console.error(e); process.exitCode = 1; }).finally(() => pool.end());
}
