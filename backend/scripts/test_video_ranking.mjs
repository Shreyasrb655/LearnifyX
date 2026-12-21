// Phase 12 ranking tests (pure, no DB). Run from backend/: node --test scripts/test_video_ranking.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { rankVideos, levelGate, paceGate, whyLine, scoreVideo } from '../src/services/videoRanking.js';
import { classifyVideo } from '../src/services/videoClassify.js';
import { parseYoutubeId } from '../src/services/oembed.js';
import { isDenied, isShort, isReputable } from '../src/services/videoSources.js';
import { isoDurationSec } from '../src/services/youtubeVideos.js';

let nid = 0;
const vid = (level, pace, kind, extra = {}) => ({ id: ++nid, level, pace, kind, duration_sec: 400, concepts: ['bayes_rule'], source: 'curated', ...extra });
const V = [
  vid('basic', 'slow', 'explainer'), vid('basic', 'normal', 'explainer'), vid('basic', 'normal', 'motivation'), vid('basic', 'dense', 'recap', { duration_sec: 120 }),
  vid('intermediate', 'normal', 'worked_example'), vid('intermediate', 'normal', 'explainer'), vid('intermediate', 'slow', 'explainer'), vid('intermediate', 'dense', 'recap'),
  vid('advanced', 'normal', 'deep_dive', { duration_sec: 1800 }), vid('advanced', 'normal', 'explainer'), vid('advanced', 'dense', 'deep_dive'),
  vid('basic', 'normal', 'explainer', { misconception_id: 'bayes.inverse' }), vid('advanced', 'normal', 'explainer', { misconception_id: 'bayes.base_rate' }),
];
const L = (band, pace = 'normal', approach = 'discovery') => ({ band, pace, approach, knowledge: { band, score: 50, source: 'kt' } });
const levels = (r) => r.picks.map((v) => v.level);

test('level gate: weak and not-measured get basic only, never above', () => {
  for (const band of ['weak', 'unknown']) {
    const r = rankVideos(V, L(band));
    assert.ok(r.picks.length > 0);
    assert.deepEqual([...new Set(levels(r))], ['basic'], band);
  }
});

test('level gate: developing gets intermediate, basic only as the 3rd pick', () => {
  const r = rankVideos(V, L('developing'));
  assert.deepEqual(levels(r).slice(0, 2), ['intermediate', 'intermediate']);
  assert.ok(['intermediate', 'basic'].includes(levels(r)[2]));
  // With one intermediate only, no basic moves up into slot 2: fewer are shown.
  const few = V.filter((v) => v.level !== 'intermediate' || v.id === 5);
  assert.deepEqual(levels(rankVideos(few, L('developing'))), ['intermediate']);
});

test('level gate: strong gets advanced first, intermediate allowed, never basic', () => {
  const r = rankVideos(V, L('strong'));
  assert.equal(levels(r)[0], 'advanced');
  assert.ok(!levels(r).includes('basic'));
});

// personalise-fixes 1: inside Weak, < 45 gets the shortest basic videos; 45-61 basic or intermediate, step-by-step.
test('weak split: basics = shortest basic videos; guided = basic or intermediate, step-by-step first', () => {
  const W = (tier, pace = 'unknown') => ({ band: 'weak', tier, pace, approach: 'worked_example', knowledge: { band: 'weak', score: tier === 'guided' ? 55 : 30, source: 'evaluation', tier } });
  const S = [
    vid('basic', 'normal', 'explainer', { duration_sec: 900 }), vid('basic', 'slow', 'explainer', { duration_sec: 300 }), vid('basic', 'normal', 'explainer', { duration_sec: 200 }),
    vid('intermediate', 'slow', 'explainer', { duration_sec: 400 }), vid('intermediate', 'normal', 'worked_example', { duration_sec: 500 }), vid('intermediate', 'normal', 'deep_dive', { duration_sec: 1500 }),
    vid('advanced', 'slow', 'explainer', { duration_sec: 300 }),
  ];
  const basics = rankVideos(S, W('basics'));
  assert.deepEqual(basics.picks.map((v) => v.level), ['basic', 'basic', 'basic']);
  assert.deepEqual(basics.picks.map((v) => v.duration_sec), [200, 300, 900]);
  const guided = rankVideos(S, W('guided'));
  assert.ok(guided.picks.every((v) => ['basic', 'intermediate'].includes(v.level)));
  assert.equal(guided.picks[0].level, 'intermediate');
  assert.equal(guided.picks[0].pace, 'slow');
  assert.notDeepEqual(guided.picks.map((v) => v.id), basics.picks.map((v) => v.id));
  assert.equal(levelGate('weak', null, 'guided').also, 'intermediate');
  assert.equal(levelGate('weak', null, 'basics').also, null);
  // A tier on another band changes nothing.
  assert.deepEqual(rankVideos(S, { ...W('guided'), band: 'developing' }).picks.map((v) => v.id), rankVideos(S, { ...W(null), band: 'developing' }).picks.map((v) => v.id));
  const line = whyLine(guided.picks[0], { ...W('guided'), variant: 'guided' }, 'SQL');
  assert.match(line, /^You've got the basics of SQL \(starting estimate 55 from your evaluation test, Weak\)/);
  assert.match(line, /step-by-step/);
  assert.match(whyLine(basics.picks[0], W('basics'), 'SQL'), /^You're still building SQL/);
});

test('pace gate: slow -> slow/normal, normal -> normal, fast -> normal/dense', () => {
  assert.deepEqual(paceGate('slow'), ['slow', 'normal']);
  assert.deepEqual(paceGate('normal'), ['normal']);
  assert.deepEqual(paceGate('fast'), ['normal', 'dense']);
  assert.ok(rankVideos(V, L('weak', 'normal')).picks.every((v) => v.pace === 'normal'));
  assert.ok(rankVideos(V, L('weak', 'fast')).picks.every((v) => ['normal', 'dense'].includes(v.pace)));
  assert.ok(rankVideos(V, L('weak', 'slow')).picks.every((v) => ['normal', 'slow'].includes(v.pace)));
});

test('slow learners prefer short single-concept videos', () => {
  const short = vid('basic', 'slow', 'explainer', { duration_sec: 300 });
  const long = vid('basic', 'slow', 'explainer', { duration_sec: 900, concepts: ['a', 'b', 'c'] });
  assert.equal(rankVideos([long, short], L('weak', 'slow')).picks[0].id, short.id);
});

test('approach is style (a score), not a filter', () => {
  const story = rankVideos(V, L('weak', 'normal', 'story'));
  assert.equal(story.picks[0].kind, 'motivation');
  assert.ok(story.picks.some((v) => v.kind !== 'motivation'));
});

test('a fired misconception ranks first, but only at the student level', () => {
  const fired = new Set(['bayes.inverse', 'bayes.base_rate']);
  assert.equal(rankVideos(V, L('weak'), { fired }).picks[0].misconception_id, 'bayes.inverse');
  // The base-rate video is advanced: a weak student never gets it.
  assert.ok(!rankVideos(V, L('weak'), { fired }).picks.some((v) => v.misconception_id === 'bayes.base_rate'));
  assert.equal(rankVideos(V, L('strong'), { fired }).picks[0].misconception_id, 'bayes.base_rate');
});

test('thumbs-down sinks a video; watched lowers it; KNN lifts', () => {
  const base = rankVideos(V, L('weak'));
  const top = base.picks[0];
  const after = rankVideos(V, L('weak'), { feedback: new Map([[top.id, { helpful: 0, watched: true }]]) });
  assert.notEqual(after.picks[0].id, top.id);
  const third = base.picks[2];
  assert.equal(rankVideos(V, L('weak'), { knn: new Map([[third.id, { helpful: 3 }]]) }).picks[0].id, third.id);
});

test('passed check allows one level up; failed check keeps the level and favours a different explainer', () => {
  assert.equal(levelGate('weak', { passed: true, level: 'basic' }).stepUp, 'intermediate');
  assert.equal(levelGate('weak', { passed: false, level: 'basic' }).stepUp, null);
  assert.equal(levelGate('strong', { passed: true, level: 'advanced' }).stepUp, null);
  assert.equal(levelGate('weak', { passed: true, level: 'intermediate' }).stepUp, 'intermediate');
  assert.equal(levelGate('weak', { passed: false, level: 'intermediate' }).stepUp, null);
  const up = rankVideos(V, L('weak'), { lastCheck: { passed: true, level: 'basic', videoId: 2 } });
  assert.equal(up.picks[0].level, 'intermediate');
  assert.ok(up.picks.slice(1).every((v) => v.level === 'basic'), 'only one step-up video');
  const failed = rankVideos(V, L('weak'), { lastCheck: { passed: false, level: 'basic', videoId: 2 } });
  assert.ok(failed.picks.every((v) => v.level === 'basic'));
  assert.notEqual(failed.picks[0].id, 2);
  assert.equal(failed.picks[0].kind, 'explainer');
});

test('why-line names knowledge, pace, level and length', () => {
  const v = { ...vid('basic', 'slow', 'explainer', { duration_sec: 360 }), parts: {} };
  const learner = { band: 'weak', pace: 'slow', approach: 'worked_example', knowledge: { band: 'weak', score: 30, source: 'kt' } };
  assert.equal(whyLine(v, learner, 'Bayes'),
    "You're still building Bayes (knowledge 30, Weak) and like to go step by step, so this is a basic 6-minute step-by-step explanation. It suits your Worked examples approach.");
  const strong = { band: 'strong', pace: 'unknown', approach: 'story', knowledge: { band: 'strong', score: 88, source: 'topic_test' } };
  assert.match(whyLine({ ...vid('advanced', 'normal', 'deep_dive', { duration_sec: 1800 }), parts: {} }, strong, 'SQL'),
    /^You scored 88% on your SQL test, so this is an advanced 30-minute deep dive\.$/);
});

test('classifier: level, pace, kind, misconception and reason from title/duration/channel', () => {
  const k1 = classifyVideo({ title: "Bayes' Theorem - The Simplest Case", channel: 'Dr. Trefor Bazett', duration_sec: 331, description: 'conditional probability step by step' }, 49);
  assert.equal(k1.level, 'basic');
  assert.ok(k1.relevant);
  const k2 = classifyVideo({ title: '17. Bayesian Statistics', channel: 'MIT OpenCourseWare', duration_sec: 4700, description: 'lecture on bayesian inference' }, 49);
  assert.equal(k2.level, 'advanced');
  assert.equal(k2.kind, 'deep_dive');
  const k3 = classifyVideo({ title: 'SQL Explained in 100 Seconds', channel: 'Fireship', duration_sec: 143, description: '' }, 42);
  assert.equal(k3.pace, 'dense');
  assert.equal(k3.kind, 'recap');
  const k4 = classifyVideo({ title: 'Having vs Where in MySQL', channel: 'Alex The Analyst', duration_sec: 226, description: '' }, 42);
  assert.equal(k4.misconception_id, 'sql.where_having');
  assert.match(k4.reason, /level .*pace .*kind/);
  assert.equal(classifyVideo({ title: 'Cooking pasta at home', channel: 'x', duration_sec: 600 }, 49).relevant, false);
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

test('scoreVideo parts add up', () => {
  const r = scoreVideo(vid('basic', 'normal', 'explainer'), { approach: 'worked_example', pace: 'normal', gate: levelGate('weak') });
  assert.equal(r.score, Object.values(r.parts).reduce((a, b) => a + b, 0));
});

test('fast learners get shorter, denser videos than steady ones', () => {
  const pool = [vid('basic', 'normal', 'explainer', { duration_sec: 840 }), vid('basic', 'normal', 'explainer', { duration_sec: 700 }),
    vid('basic', 'normal', 'explainer', { duration_sec: 600 }), vid('basic', 'dense', 'recap', { duration_sec: 200 }),
    vid('basic', 'normal', 'worked_example', { duration_sec: 300 })];
  const steady = rankVideos(pool, L('weak', 'normal', 'story')).picks.map((v) => v.id);
  const fast = rankVideos(pool, L('weak', 'fast', 'story')).picks;
  assert.notDeepEqual(fast.map((v) => v.id), steady);
  assert.equal(fast[0].pace, 'dense');
  const avg = (xs) => xs.reduce((a, v) => a + v.duration_sec, 0) / xs.length;
  assert.ok(avg(fast) < avg(rankVideos(pool, L('weak', 'normal', 'story')).picks));
});

test('source rules: Shorts, re-upload channels, reputable list', () => {
  assert.equal(isShort(90), true);
  assert.equal(isShort(300, 'Bayes in a minute #shorts'), true);
  assert.equal(isShort(300, 'Bayes explained'), false);
  assert.equal(isDenied('KNOWLEDGE TREE'), true);
  assert.equal(isDenied('Some Channel', 'DBMS full playlist compilation'), true);
  assert.equal(isDenied('Neso Academy', 'Joins in SQL'), false);
  assert.equal(isReputable('3Blue1Brown'), true);
  const yt = [vid('basic', 'normal', 'explainer', { source: 'youtube', reputable: false }), vid('basic', 'normal', 'explainer', { source: 'youtube', reputable: true })];
  assert.equal(rankVideos(yt, L('weak')).picks[0].reputable, true);
});

test('understanding-check questions: every topic has 2+ per level and valid answer keys', async () => {
  const fs = await import('node:fs');
  const doc = JSON.parse(fs.readFileSync(new URL('./content/video_checks_ise4.json', import.meta.url), 'utf8'));
  assert.equal(Object.keys(doc.topics).length, 11);
  for (const [t, qs] of Object.entries(doc.topics)) {
    for (const lv of ['basic', 'intermediate', 'advanced']) assert.ok(qs.filter((q) => q.level === lv).length >= 2, `${t} ${lv}`);
    for (const q of qs) assert.ok(q.options.some((o) => o.key === q.correct), q.id);
    assert.equal(new Set(qs.map((q) => q.id)).size, qs.length, `${t} duplicate ids`);
  }
});
