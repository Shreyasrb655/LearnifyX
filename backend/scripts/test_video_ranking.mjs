// Phase 10 type -> video ranking. Run from backend/: node --test scripts/test_video_ranking.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { rankVideos, scoreVideo, whyLine, matchesType } from '../src/services/videoRanking.js';
import { validateCatalogue } from './load_videos.mjs';
import { readFileSync } from 'node:fs';

const V = [
  { id: 1, kind: 'explainer', level: 'basic', duration_sec: 540, source: 'curated' },
  { id: 2, kind: 'worked_example', level: 'intermediate', duration_sec: 480, source: 'curated' },
  { id: 3, kind: 'deep_dive', level: 'advanced', duration_sec: 1500, source: 'curated' },
  { id: 4, kind: 'recap', level: 'basic', duration_sec: 200, source: 'curated' },
];
const top = (type, opts) => rankVideos(V, type, opts).map((v) => v.id);

test('each type gets its mapped kind first', () => {
  assert.equal(top('struggling')[0], 1); // basic explainer under 10 min
  assert.equal(top('rushing')[0], 4); // recap under 6 min
  assert.equal(top('disengaged')[0], 4); // recap (no motivation video here)
  assert.equal(top('developing')[0], 2); // worked example
  assert.equal(top('strong')[0], 3); // deep dive
});

test('shorter first for struggling: a long explainer loses to a short one', () => {
  const vids = [{ ...V[0], id: 10, duration_sec: 1200 }, { ...V[0], id: 11, duration_sec: 300 }];
  assert.deepEqual(rankVideos(vids, 'struggling').map((v) => v.id), [11, 10]);
});

test('thumbs down drops a video below the rest', () => {
  const feedback = new Map([[2, { helpful: 0, watched: true }]]);
  const order = top('developing', { feedback });
  assert.equal(order.at(-1), 2);
});

test('watched is a smaller penalty than not helpful', () => {
  assert.ok(scoreVideo(V[1], 'developing', { mine: { watched: true } }).score > scoreVideo(V[1], 'developing', { mine: { helpful: 0 } }).score);
});

test('KNN boost lifts a video similar learners found helpful (a boost, not an override)', () => {
  assert.notEqual(top('developing')[1], 3);
  const knn = new Map([[3, { helpful: 3, notHelpful: 0 }]]);
  assert.deepEqual(top('developing', { knn }).slice(0, 2), [2, 3]);
});

test('matchesType honours the length caps', () => {
  assert.equal(matchesType(V[0], 'struggling'), true);
  assert.equal(matchesType({ ...V[0], duration_sec: 900 }, 'struggling'), false);
  assert.equal(matchesType({ ...V[3], duration_sec: 400 }, 'rushing'), false);
});

test('why-line reads as a sentence and adds the KNN count only when there is one', () => {
  assert.equal(whyLine(V[1], 'developing', 'Normalization'), "You're Developing in Normalization - this walks through a worked example.");
  assert.equal(whyLine(V[1], 'developing', 'Normalization', { knn: { helpful: 3 }, neighbours: 7 }),
    "You're Developing in Normalization - this walks through a worked example. 3 of 7 similar learners found it helpful.");
  assert.match(whyLine(V[3], 'rushing', 'SQL'), /3-minute recap/);
});

test('the curated catalogue file is valid', () => {
  const doc = JSON.parse(readFileSync(new URL('./content/videos_ise4.json', import.meta.url), 'utf8'));
  assert.deepEqual(validateCatalogue(doc), []);
  assert.equal(Object.keys(doc.topics).length, 11);
});

test('YouTube fallback: ISO durations, and no API call when not needed or without a key', async () => {
  process.env.DB_PASSWORD ??= 'x';
  process.env.JWT_SECRET ??= 'x';
  const { isoDurationSec, youtubeFallback } = await import('../src/services/youtubeVideos.js');
  assert.equal(isoDurationSec('PT1H2M3S'), 3723);
  assert.equal(isoDurationSec('PT4M'), 240);
  const recaps = [1, 2, 3].map((id) => ({ id, kind: 'recap', level: 'basic', duration_sec: 200, source: 'curated' }));
  assert.equal((await youtubeFallback({ topicId: 1, topicName: 'X', type: 'rushing', videos: recaps })).status, 'not_needed');
  const saved = process.env.YOUTUBE_API_KEY;
  process.env.YOUTUBE_API_KEY = '';
  assert.deepEqual(await youtubeFallback({ topicId: 1, topicName: 'X', type: 'strong', videos: recaps }), { status: 'no_key', added: [] });
  if (saved === undefined) delete process.env.YOUTUBE_API_KEY; else process.env.YOUTUBE_API_KEY = saved;
});
