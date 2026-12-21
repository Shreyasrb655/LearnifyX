// personalise-fixes 1 + 2: every reason string on the dashboard (today's lesson, Up next, the full
// roadmap, the subject path, the evaluation roadmap) matches the topic's real level.
import test from 'node:test';
import assert from 'node:assert/strict';
import { roadmapReason, shortWhy, topicLevel, topicReason, weakTier, GUIDED_FROM, WEAK_BELOW, STRONG_FROM } from '../../frontend/src/components/dashboard/topicReason.js';
import * as P from '../../backend/src/services/personalise/profileRules.js';

test('the dashboard uses the server cuts (Weak < 62, Strong >= 80, guided from 45)', () => {
  assert.deepEqual([WEAK_BELOW, STRONG_FROM, GUIDED_FROM], [P.KT_WEAK_BELOW, P.KT_STRONG_FROM, P.KT_GUIDED_FROM]);
  for (const k of [0, 30, 44.9, 45, 55, 61.9, 62, 70, 79.9, 80, 100]) {
    assert.equal(topicLevel({ knowledge: k, level: 'x' }), P.bandOf(k), `level at ${k}`);
    assert.equal(weakTier({ knowledge: k }), P.weakTier(k), `tier at ${k}`);
  }
});

test('every level has its own words; none says "weakest"', () => {
  const rows = [
    [{ knowledge: null, level: 'unassessed' }, 'Not assessed yet', /^Not assessed yet/],
    [{ knowledge: 50, level: 'unassessed' }, 'Not assessed yet', /^Not assessed yet/],
    [{ knowledge: 30, level: 'weak' }, 'Weak · start with the basics', /^Knowledge 30 \(Weak\): Steve shows each worked example in full/],
    [{ knowledge: 55, level: 'weak' }, "Weak · you've got the basics", /^Knowledge 55 \(Weak\): you have the basics, so Steve starts each example and you finish it/],
    [{ knowledge: 70, level: 'developing' }, 'Still developing', /^Knowledge 70 \(Developing\)/],
    [{ knowledge: 79.9, level: 'developing' }, 'Still developing', /^Knowledge 79 \(Developing\)/],
    [{ knowledge: 85, level: 'strong' }, 'Already strong', /^Knowledge 85 \(Strong\)/],
  ];
  for (const [t, short, reason] of rows) {
    const r = topicReason(t);
    assert.equal(r.short, short);
    assert.match(r.reason, reason);
    assert.doesNotMatch(`${r.short} ${r.reason}`, /weakest/i);
  }
});

test('the live-test bug: a topic at 70 never reads "One of your weakest topics"', () => {
  const t = { knowledge: 70, level: 'developing', practised_by: 0 };
  for (const ml of ['One of your weakest topics; learners like you have not reached it yet.', 'Your weakest topic; similar learners have no data on it yet.', 'Learners like you have not reached it yet. It is still developing.']) {
    assert.equal(roadmapReason(t, ml), 'Knowledge 70 (Developing): a little more practice makes it strong.');
  }
  assert.equal(shortWhy(t, true), 'Still developing');
  assert.equal(shortWhy({ knowledge: null, level: 'unassessed' }, true), 'Not assessed yet');
});

test('a KNN reason keeps its similar-learner lead and gets the real level sentence', () => {
  const lead = 'Learners like you improved most here: 4 of your 12 most similar learners practised it in their next week, gaining +6 points on average.';
  const dev = { knowledge: 70, level: 'developing', practised_by: 4 };
  for (const tail of [' It is one of your weak topics.', ' Your starting level here is Weak, from your evaluation test.', ' It is still developing.', '']) {
    assert.equal(roadmapReason(dev, lead + tail), `${lead} Knowledge 70 (Developing): a little more practice makes it strong.`);
  }
  assert.equal(roadmapReason(dev, lead, { fallback: true }), 'Knowledge 70 (Developing): a little more practice makes it strong.');
});
