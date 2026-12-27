// Phase 7, step 3.4: the routing borders. No evidence, 44, 45, 61, 62, 79 and 80, against the current rules in
// profileRules.js, through every place that reads them: the approach and its variant (the lesson), the support the
// lesson gives (teach.js), the dashboard's words (topicReason.js) and the order of "what to learn next" (rankTopics.js).
// Nothing here sets a rule: each row is what the rules say today, so a change to a border shows up here.
import '../lib/unit-env.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const P = await import('../../backend/src/services/personalise/profileRules.js');
const A = await import('../../backend/src/services/assessmentService.js');
const { supportOf } = await import('../../frontend/src/components/scene/approach/teach.js');
const { topicLevel, topicReason, weakTier } = await import('../../frontend/src/components/dashboard/topicReason.js');
const { rankLevel, rankTopics } = await import('../../frontend/src/components/dashboard/rankTopics.js');

const topicName = 'Normalization';
const engagement = P.engagementFrom({ lastActivity: new Date(), abandoned: 0, now: new Date() });
const pace = { pace: 'unknown', ratio: null, wrongPerMission: null };
const choose = (knowledge, opts = {}) => P.selectApproach({ topicName, knowledge, engagement, pace, effectiveness: {} }, opts);
// The ML service bands a score the same way (ml-service/app/kt/api.py _band); its cuts are read from its source.
const ml = fs.readFileSync(new URL('../../ml-service/app/kt/api.py', import.meta.url), 'utf8');
const mlCut = (name) => Number(new RegExp(`^${name} = (\\d+)`, 'm').exec(ml)[1]);
const ktRow = (score) => (score === null ? null : { knowledge: score, level: P.bandOf(score), answers: 9 });

// score -> [band, approach, variant, support in the lesson, dashboard short text, group in "what to learn next"]
const TABLE = [
  [null, 'unknown', 'discovery', null, 'none', 'Not assessed yet', 'unassessed'],
  [44, 'weak', 'worked_example', null, 'full', 'Weak · start with the basics', 'weak'],
  [45, 'weak', 'worked_example', 'guided', 'guided', "Weak · you've got the basics", 'weak'],
  [61, 'weak', 'worked_example', 'guided', 'guided', "Weak · you've got the basics", 'weak'],
  [62, 'developing', 'discovery', null, 'none', 'Still developing', 'developing'],
  [79, 'developing', 'discovery', null, 'none', 'Still developing', 'developing'],
  [80, 'strong', 'problem_first', null, 'challenge', 'Already strong', 'strong'],
];

test('the cuts are the same everywhere: 45, 62 and 80 (server, ML service, dashboard)', () => {
  assert.deepEqual([P.KT_GUIDED_FROM, P.KT_WEAK_BELOW, P.KT_STRONG_FROM], [45, 62, 80]);
  assert.deepEqual([mlCut('WEAK_BELOW'), mlCut('STRONG_FROM')], [62, 80]);
});

test('knowledge tracing at the borders: band, approach, variant, the lesson\'s support, the dashboard and the order', () => {
  for (const [score, band, approach, variant, support, short, group] of TABLE) {
    const k = P.knowledgeFrom({ kt: ktRow(score), mastery: null, topicName });
    assert.equal(k.band, band, `band at ${score}`);
    const pick = choose(k);
    assert.equal(pick.approach, approach, `approach at ${score}`);
    assert.equal(pick.variant, variant, `variant at ${score}`);
    assert.doesNotMatch(pick.reason, /undefined|null|NaN/, `reason at ${score}`);
    assert.equal(supportOf({ approach: pick.approach, variant: pick.variant }), support, `support at ${score}`);
    const row = { topic_id: 43, knowledge: score, level: score === null ? 'unassessed' : band };
    assert.equal(topicLevel(row), score === null ? 'unassessed' : band, `dashboard level at ${score}`);
    assert.equal(topicReason(row).short, short, `dashboard words at ${score}`);
    assert.equal(weakTier(row), pick.variant === 'guided' ? 'guided' : band === 'weak' ? 'basics' : null, `dashboard tier at ${score}`);
    assert.equal(rankLevel(row), group, `group at ${score}`);
    assert.equal(rankTopics([row]).length, group === 'strong' ? 0 : 1, `a strong topic is not offered next (${score})`);
  }
});

test('just under a border stays below it: 44.9, 61.9 and 79.9', () => {
  const at = (s) => choose(P.knowledgeFrom({ kt: ktRow(s), mastery: null, topicName }));
  assert.deepEqual([at(44.9).variant, at(61.9).variant, at(79.9).approach], [null, 'guided', 'discovery']);
  assert.equal(supportOf(at(44.9)), 'full');
  assert.match(at(79.9).reason, /79 \(Developing\)/, 'shown floored: 79.9 never reads 80');
});

test('no evidence: discovery for a student on full access, the full worked example on beginner access, recap in revision', () => {
  const none = P.knowledgeFrom({ kt: null, mastery: null, topicName });
  assert.equal(none.source, 'none');
  assert.equal(choose(none).approach, 'discovery');
  const b = choose(none, { beginner: true });
  assert.deepEqual([b.approach, b.variant, b.rule, supportOf(b)], ['worked_example', null, 'beginner', 'full']);
  assert.equal(choose(none, { beginner: true, revision: true }).approach, 'recap_drill');
  // A KT row the model has never seen (no answers) is no evidence either.
  const unseen = P.knowledgeFrom({ kt: { knowledge: 50, level: 'unassessed', answers: 0 }, mastery: null, topicName });
  assert.equal(unseen.band, 'unknown');
});

test('a topic-test score uses its own cut (50) for the band; inside weak, the same 45 for the variant', () => {
  const by = (s) => choose(P.knowledgeFrom({ kt: null, mastery: A.computeMastery({ bestTopicTestScore: s }), topicName }));
  assert.deepEqual([44, 45, 49.99, 50, 79.99, 80].map((s) => [by(s).approach, by(s).variant]), [
    ['worked_example', null], ['worked_example', 'guided'], ['worked_example', 'guided'],
    ['discovery', null], ['discovery', null], ['problem_first', null]]);
});

test('the evaluation as the only evidence: its starting knowledge decides, with the same borders', () => {
  // 2 answers: 0% -> 30, 50% -> 55, 100% -> 80 (straight lines). 30% -> 45 exactly; 62 needs 64%; 80 needs 100%.
  const from = (score) => choose(P.knowledgeFrom({ kt: { knowledge: 63, level: 'developing', answers: 2 }, mastery: null, topicName, evaluation: { score, answers: 2 } }));
  assert.deepEqual([0, 29, 30, 63, 64, 99, 100].map((s) => from(s).variant), [null, null, 'guided', 'guided', null, null, null]);
  assert.deepEqual([0, 29, 30, 63, 64, 99, 100].map((s) => from(s).approach),
    ['worked_example', 'worked_example', 'worked_example', 'worked_example', 'discovery', 'discovery', 'problem_first']);
  // Once KT has seen more than the evaluation's own answers, KT decides.
  const kt = P.knowledgeFrom({ kt: { knowledge: 81, level: 'strong', answers: 3 }, mastery: null, topicName, evaluation: { score: 0, answers: 2 } });
  assert.equal(kt.source, 'kt');
});
