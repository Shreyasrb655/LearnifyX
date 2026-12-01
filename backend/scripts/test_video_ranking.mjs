// Phase 12 ranking tests (pure, no DB). Run from backend/: node --test scripts/test_video_ranking.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { rankVideos, scoreVideo, suits, whyLine, APPROACH_RULES } from '../src/services/videoRanking.js';
import { parseYoutubeId } from '../src/services/oembed.js';
import { isoDurationSec } from '../src/services/youtubeVideos.js';

const V = [
  { id: 1, kind: 'explainer', level: 'basic', duration_sec: 420, source: 'curated' },
  { id: 2, kind: 'worked_example', level: 'intermediate', duration_sec: 780, source: 'curated' },
  { id: 3, kind: 'deep_dive', level: 'advanced', duration_sec: 2400, source: 'curated' },
  { id: 4, kind: 'recap', level: 'basic', duration_sec: 300, source: 'curated' },
  { id: 5, kind: 'motivation', level: 'basic', duration_sec: 240, source: 'curated' },
  { id: 6, kind: 'explainer', level: 'basic', duration_sec: 540, source: 'curated', misconception_id: 'bayes.inverse' },
];
const top = (approach, opts) => rankVideos(V, approach, opts)[0].id;

test('each approach puts its own kind first', () => {
  assert.equal(top('worked_example'), 1); // explainer, basic, shortest under 10 min
  assert.equal(top('discovery'), 2); // worked example, intermediate
  assert.equal(top('problem_first'), 3); // deep dive, advanced
  assert.equal(top('story'), 5); // motivation, short
  assert.equal(top('recap_drill'), 4); // recap under 6 min
});

test('unknown approach falls back to discovery rules', () => {
  assert.equal(top('nonsense'), top('discovery'));
});

test('a fired misconception ranks its video first, whatever the approach', () => {
  for (const a of Object.keys(APPROACH_RULES)) assert.equal(top(a, { fired: new Set(['bayes.inverse']) }), 6, a);
});

test('a thumbs-down cancels the misconception boost and sinks the video', () => {
  const feedback = new Map([[6, { helpful: 0, watched: true }]]);
  const r = rankVideos(V, 'worked_example', { fired: new Set(['bayes.inverse']), feedback });
  assert.equal(r.at(-1).id, 6);
});

test('thumbs-down and watched both lower the score', () => {
  const base = scoreVideo(V[0], 'worked_example').score;
  assert.ok(scoreVideo(V[0], 'worked_example', { mine: { watched: true } }).score < base);
  assert.ok(scoreVideo(V[0], 'worked_example', { mine: { helpful: 0 } }).score < base - 5);
  assert.equal(top('worked_example', { feedback: new Map([[1, { helpful: 0 }]]) }), 6);
});

test('KNN boost lifts a video similar learners found helpful (capped at 3)', () => {
  // discovery prefers the worked example (2); 3 helpful neighbours lift the explainer (1) above it
  const knn = new Map([[1, { helpful: 9, notHelpful: 0 }]]);
  assert.equal(scoreVideo(V[0], 'discovery', { knn: knn.get(1) }).parts.knn, 3);
  assert.equal(top('discovery'), 2);
  assert.equal(top('discovery', { knn }), 1);
});

test('catalogue beats YouTube on a tie', () => {
  const vids = [{ ...V[0], id: 9, source: 'youtube' }, { ...V[0], id: 10 }];
  assert.equal(rankVideos(vids, 'worked_example')[0].id, 10);
});

test('suits() applies the length cap', () => {
  assert.equal(suits({ kind: 'recap', duration_sec: 300 }, 'recap_drill'), true);
  assert.equal(suits({ kind: 'recap', duration_sec: 400 }, 'recap_drill'), false);
  assert.equal(suits({ kind: 'deep_dive', duration_sec: 4000 }, 'problem_first'), true);
});

test('why-line names the approach, length and neighbours', () => {
  const [v] = rankVideos(V, 'worked_example');
  assert.equal(whyLine(v, 'worked_example', 'Bayes', { knn: { helpful: 3 }, neighbours: 7 }),
    'Your approach for Bayes is Worked examples, so this explains it step by step (7 min). 3 of 7 similar learners found it helpful.');
  const other = rankVideos(V, 'problem_first').find((x) => x.kind === 'recap');
  assert.equal(whyLine(other, 'problem_first', 'Bayes'), 'Also for Bayes: this is a quick recap (5 min).');
  const [m] = rankVideos(V, 'story', { fired: new Set(['bayes.inverse']) });
  assert.match(whyLine(m, 'story', 'Bayes', { misconceptionLabel: 'Confusing P(A|B) with P(B|A)' }), /^You hit "Confusing/);
});

test('YouTube URL parsing', () => {
  for (const u of ['https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=1', 'https://youtu.be/dQw4w9WgXcQ', 'youtube.com/shorts/dQw4w9WgXcQ',
    'https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ', 'dQw4w9WgXcQ']) assert.equal(parseYoutubeId(u), 'dQw4w9WgXcQ', u);
  assert.equal(parseYoutubeId('https://vimeo.com/123'), null);
  assert.equal(parseYoutubeId('https://evil.com/watch?v=dQw4w9WgXcQ'), null);
});

test('ISO 8601 durations', () => {
  assert.equal(isoDurationSec('PT7M5S'), 425);
  assert.equal(isoDurationSec('PT1H2M3S'), 3723);
  assert.equal(isoDurationSec('bad'), null);
});
