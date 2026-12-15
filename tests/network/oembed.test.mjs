// Optional (needs the internet; not part of test:all): every curated video still exists on YouTube,
// can be embedded, and still has the title and channel we show. Run: npm run test:network
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { BACKEND } from '../lib/env.mjs';

const { verifyOembed } = await import(new URL(`file:///${path.join(BACKEND, 'src/services/oembed.js').replaceAll('\\', '/')}`).href);
const { videos } = JSON.parse(fs.readFileSync(path.join(BACKEND, 'scripts/content/videos_ise4.json'), 'utf8'));

test(`all ${videos.length} curated videos answer oEmbed with their title and channel`, async () => {
  const problems = [];
  for (let i = 0; i < videos.length; i += 8) { // 8 at a time, politely
    const batch = videos.slice(i, i + 8);
    const r = await Promise.all(batch.map((v) => verifyOembed(v.youtube_id)));
    r.forEach((x, k) => {
      const v = batch[k];
      if (!x.ok) problems.push(`${v.youtube_id} (topic ${v.topic_id}): ${x.reason}`);
      else if (x.channel !== v.channel) problems.push(`${v.youtube_id}: channel is now "${x.channel}", catalogue says "${v.channel}"`);
    });
  }
  assert.deepEqual(problems, []);
});
