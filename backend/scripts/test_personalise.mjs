// Run with: node --test scripts/test_personalise.mjs
// Phase 11 rules, pure (no DB): profile pieces, the approach rules in order, and the effectiveness loop.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  APPROACHES, KT_GUIDED_FROM, weakTier, knowledgeFrom, paceFrom, misconceptionsFrom, engagementFrom, effectivenessFrom, episodesFrom, ruleFor, selectApproach,
} from '../src/services/personalise/profileRules.js';

const NOW = new Date('2026-11-24T10:00:00Z');
const daysAgo = (n) => new Date(NOW.getTime() - n * 86400000);
const missions = (n, ms, wrong = 0) => Array.from({ length: n }, (_, i) => ({ mission_id: `m${i}`, duration_ms: ms, wrong_moves: wrong }));

function profile({ kt = null, mastery = null, own = [], abandoned = 0, last = daysAgo(1), effectiveness = {} } = {}) {
  const topicName = 'Reasoning under Uncertainty';
  return {
    topicName,
    knowledge: knowledgeFrom({ kt, mastery, topicName }),
    pace: paceFrom({ own, cohort: {}, topicName }),
    engagement: engagementFrom({ lastActivity: last, abandoned, activityDays: [], now: NOW, today: '2026-11-24' }),
    misconceptions: [],
    effectiveness: { ...effectivenessFrom({}), ...effectiveness },
  };
}

test('knowledge: KT band first, then the topic-test band, else unknown', () => {
  assert.equal(knowledgeFrom({ kt: { knowledge: 41.6, level: 'weak' }, mastery: null, topicName: 'X' }).band, 'weak');
  // Shown floored, like every screen (Knowledge 41 on the dashboard for 41.6).
  assert.match(knowledgeFrom({ kt: { knowledge: 41.6, level: 'weak' }, topicName: 'Bayes' }).reason, /Knowledge estimate for Bayes: 41 \(Weak\)/);
  const tt = knowledgeFrom({ kt: null, mastery: { state: 'strong', mastery_score: 88 }, topicName: 'X' });
  assert.equal(tt.band, 'strong');
  assert.equal(tt.source, 'topic_test');
  // decision #6: a test score is shown as a number only (the band still drives the approach)
  assert.match(tt.reason, /^Test score in X: 88%; knowledge tracing was unavailable/);
  assert.doesNotMatch(tt.reason, /Weak|Developing|Strong/);
  assert.equal(knowledgeFrom({ kt: { level: 'unassessed', knowledge: 55 }, mastery: null, topicName: 'X' }).band, 'unknown');
});

test('knowledge: right after the evaluation, its per-topic score is the starting estimate', () => {
  const ktFew = { knowledge: 63.2, level: 'developing', answers: 2 };
  const strong = knowledgeFrom({ kt: ktFew, mastery: { state: 'unassessed', mastery_score: 0 }, evaluation: { score: 100, answers: 2 }, topicName: 'SQL' });
  assert.deepEqual([strong.band, strong.score, strong.source], ['strong', 80, 'evaluation']);
  assert.match(strong.reason, /from your evaluation test/);
  const weak = knowledgeFrom({ kt: { knowledge: 55, level: 'weak', answers: 2 }, mastery: null, evaluation: { score: 0, answers: 2 }, topicName: 'ER' });
  assert.deepEqual([weak.band, weak.score, weak.source], ['weak', 30, 'evaluation']);
  // Final pass A2: two questions are little evidence: 2/2, 1/2, 0/2 shrink to 80 Strong, 55 Weak, 30 Weak;
  // one answered question: right 70 (Developing), wrong 35 (Weak).
  const half = knowledgeFrom({ kt: null, mastery: null, evaluation: { score: 50, answers: 2 }, topicName: 'X' });
  assert.deepEqual([half.band, half.score], ['weak', 55]);
  assert.match(half.reason, /55 \(Weak\), from your evaluation test/);
  const oneRight = knowledgeFrom({ kt: null, mastery: null, evaluation: { score: 100, answers: 1 }, topicName: 'X' });
  assert.deepEqual([oneRight.band, oneRight.score], ['developing', 70]);
  const oneWrong = knowledgeFrom({ kt: null, mastery: null, evaluation: { score: 0, answers: 1 }, topicName: 'X' });
  assert.deepEqual([oneWrong.band, oneWrong.score], ['weak', 35]);
  // KT takes over once it has seen more than the evaluation's answers; a topic test wins too.
  assert.equal(knowledgeFrom({ kt: { knowledge: 70, level: 'developing', answers: 5 }, mastery: null, evaluation: { score: 100, answers: 2 }, topicName: 'X' }).source, 'kt');
  assert.equal(knowledgeFrom({ kt: null, mastery: { state: 'weak', mastery_score: 40 }, evaluation: { score: 100, answers: 2 }, topicName: 'X' }).source, 'topic_test');
  // The approach rules read it like any knowledge band, and say where it came from.
  const pick = selectApproach({ ...profile(), knowledge: strong, topicName: 'SQL' });
  assert.equal(pick.approach, 'problem_first');
  assert.match(pick.reason ?? pick.why ?? JSON.stringify(pick), /from your evaluation test/);
});

test('pace: ratio to the cohort median (default 45 s when the cohort is small)', () => {
  assert.equal(paceFrom({ own: missions(2, 10000), cohort: {} }).pace, 'unknown');
  assert.equal(paceFrom({ own: missions(4, 20000), cohort: {} }).pace, 'fast');
  assert.equal(paceFrom({ own: missions(4, 45000), cohort: {} }).pace, 'normal');
  assert.equal(paceFrom({ own: missions(4, 90000), cohort: {} }).pace, 'slow');
  const cohort = { m0: [10000, 10000, 10000, 10000, 10000] };
  const p = paceFrom({ own: [{ mission_id: 'm0', duration_ms: 20000 }, ...missions(3, 45000).map((m, i) => ({ ...m, mission_id: `x${i}` }))], cohort });
  assert.equal(p.ratio, 1);
});

test('engagement: idle days, abandoned missions, streak', () => {
  const e = engagementFrom({ lastActivity: daysAgo(9), abandoned: 0, now: NOW, today: '2026-11-24' });
  assert.equal(e.daysIdle, 9);
  assert.equal(e.disengaged, true);
  assert.equal(engagementFrom({ lastActivity: daysAgo(0), abandoned: 2, now: NOW, today: '2026-11-24' }).disengaged, true);
  const s = engagementFrom({ lastActivity: daysAgo(0), abandoned: 0, activityDays: ['2026-11-24', '2026-11-23', '2026-11-22', '2026-11-20'], now: NOW, today: '2026-11-24' });
  assert.equal(s.streak, 3);
  assert.equal(s.disengaged, false);
  assert.equal(engagementFrom({ lastActivity: null, abandoned: 0, now: NOW }).reason, 'First visit: no activity yet');
});

test('misconceptions: counted per id, active after 2 fires since the last mini-lesson', () => {
  const ev = (id, event) => ({ misconception_id: id, event });
  const m = misconceptionsFrom([ev('a', 'fired'), ev('a', 'fired'), ev('b', 'fired'), ev('a', 'remediated'), ev('a', 'fired')], { a: { label: 'Inverse' } });
  assert.equal(m[0].id, 'a');
  assert.equal(m[0].fired, 3);
  assert.equal(m[0].active, false);
  assert.equal(m[0].label, 'Inverse');
  assert.equal(misconceptionsFrom([ev('b', 'fired'), ev('b', 'fired')])[0].active, true);
});

test('rule 1: weak -> worked_example, with the mastery in the reason', () => {
  const c = selectApproach(profile({ kt: { knowledge: 42, level: 'weak' } }));
  assert.equal(c.approach, 'worked_example');
  assert.equal(c.rule, 'weak');
  assert.equal(c.variant, null);
  assert.equal(c.reason, 'Worked examples: your knowledge estimate for Reasoning under Uncertainty is 42 (Weak), so Steve shows each example in full first');
});

// personalise-fixes 1: inside Weak, the number decides: < 45 full worked examples, 45-61 guided.
test('rule 1 split: weak below 45 -> worked examples; 45-61 -> guided worked examples', () => {
  const at = (k) => selectApproach(profile({ kt: { knowledge: k, level: k < 62 ? 'weak' : 'developing' } }));
  assert.deepEqual([0, 30, 44.9].map((k) => [at(k).rule, at(k).variant, at(k).label]), Array(3).fill(['weak', null, 'Worked examples']));
  assert.deepEqual([45, 55, 61.9].map((k) => [at(k).approach, at(k).rule, at(k).variant, at(k).label]), Array(3).fill(['worked_example', 'weak_guided', 'guided', 'Guided worked examples']));
  assert.equal(at(62).approach, 'discovery');
  assert.equal(at(55).reason, "Guided worked examples: your knowledge estimate for Reasoning under Uncertainty is 55 (Weak), so you've got the basics: Steve starts each example and you finish it");
  // The evaluation start values the live test produced: 0/2 -> 30 (basics), 1/2 -> 55 (guided).
  const ev = (score, answers = 2) => knowledgeFrom({ kt: null, mastery: null, evaluation: { score, answers }, topicName: 'SQL' });
  assert.deepEqual([ev(0).tier, ev(50).tier, ev(100).tier, ev(0, 1).tier, ev(100, 1).tier], ['basics', 'guided', null, 'basics', null]);
  // A weak topic-test score uses the same cut.
  assert.equal(knowledgeFrom({ kt: null, mastery: { state: 'weak', mastery_score: 50 }, topicName: 'X' }).tier, 'guided');
  assert.equal(knowledgeFrom({ kt: null, mastery: { state: 'weak', mastery_score: 20 }, topicName: 'X' }).tier, 'basics');
  assert.deepEqual([weakTier(44.9), weakTier(45), weakTier(61.9), weakTier(62), weakTier(null)], ['basics', 'guided', 'guided', null, null]);
  assert.equal(KT_GUIDED_FROM, 45);
  // The effectiveness loop moving off worked examples drops the variant.
  const eff = { worked_example: { noGainTopics: ['A', 'B'] } };
  const moved = selectApproach(profile({ kt: { knowledge: 55, level: 'weak' }, effectiveness: eff }));
  assert.notEqual(moved.approach, 'worked_example');
  assert.equal(moved.variant, null);
});

test('rule 2: 7+ idle days or 2+ abandoned -> story (weak still wins)', () => {
  assert.equal(selectApproach(profile({ last: daysAgo(8) })).approach, 'story');
  assert.equal(selectApproach(profile({ abandoned: 2 })).approach, 'story');
  assert.match(selectApproach(profile({ abandoned: 3 })).reason, /^Story: 3 missions left unfinished/);
  assert.equal(selectApproach(profile({ kt: { knowledge: 30, level: 'weak' }, last: daysAgo(8) })).approach, 'worked_example');
});

test('rule 3: fast + 1.5 wrong moves a mission, or revision mode -> recap_drill', () => {
  const rushing = profile({ own: missions(5, 15000, 2) });
  assert.equal(selectApproach(rushing).rule, 'rushing');
  assert.equal(selectApproach(rushing).approach, 'recap_drill');
  assert.match(selectApproach(rushing).reason, /in about a third of the usual time but make 2 wrong moves a mission/);
  // fast but careful is not rushing
  assert.equal(selectApproach(profile({ own: missions(5, 15000, 0) })).approach, 'discovery');
  assert.equal(selectApproach(profile(), { revision: true }).rule, 'revision');
});

test('rule 4: strong -> problem_first; rule 5: otherwise discovery', () => {
  assert.equal(selectApproach(profile({ kt: { knowledge: 86, level: 'strong' } })).approach, 'problem_first');
  assert.equal(selectApproach(profile({ kt: { knowledge: 70, level: 'developing' } })).approach, 'discovery');
  assert.equal(selectApproach(profile()).approach, 'discovery');
});

test('an approach without content for the topic falls back to discovery and says so', () => {
  const c = selectApproach(profile({ kt: { knowledge: 42, level: 'weak' } }), { available: ['discovery'] });
  assert.equal(c.approach, 'discovery');
  assert.match(c.reason, /isn't written for this topic yet/);
});

test('effectiveness loop: no gain on 2 topics -> next-best approach', () => {
  const episodes = [
    { approach: 'worked_example', topicId: 46, topicName: 'Search', baseline: 50, after: 48 },
    { approach: 'worked_example', topicId: 48, topicName: 'Logic', baseline: 40, after: 40 },
    { approach: 'story', topicId: 45, topicName: 'Agents', baseline: 30, after: 70 },
  ];
  const eff = effectivenessFrom({ episodes });
  assert.deepEqual(eff.worked_example.noGainTopics, ['Search', 'Logic']);
  const c = selectApproach(profile({ kt: { knowledge: 42, level: 'weak' }, effectiveness: eff }));
  assert.equal(c.ruleApproach, 'worked_example');
  assert.equal(c.source, 'effectiveness');
  // story has the best measured gain, so it beats the fixed fallback (discovery)
  assert.equal(c.approach, 'story');
  assert.match(c.reason, /Worked examples didn't raise your test score in Search and Logic, so trying Story instead/);
  // one no-gain topic is not enough
  const one = effectivenessFrom({ episodes: episodes.slice(1) });
  assert.equal(selectApproach(profile({ kt: { knowledge: 42, level: 'weak' }, effectiveness: one })).approach, 'worked_example');
  // no measured gains anywhere: fixed fallback order
  const none = effectivenessFrom({ episodes: episodes.slice(0, 2) });
  assert.equal(selectApproach(profile({ kt: { knowledge: 42, level: 'weak' }, effectiveness: none })).approach, 'discovery');
});

test('"most progress with this approach last time" only when it is the best measured', () => {
  const eff = effectivenessFrom({ episodes: [{ approach: 'worked_example', topicId: 46, topicName: 'Search', baseline: 30, after: 60 }] });
  const c = selectApproach(profile({ kt: { knowledge: 42, level: 'weak' }, effectiveness: eff }));
  assert.equal(c.reason, 'Worked examples: your knowledge estimate for Reasoning under Uncertainty is 42 (Weak), so Steve shows each example in full first and you made the most progress with this approach last time');
});

test('episodes: a test counts for the approach in use when it was taken', () => {
  const choices = [
    { topic_id: 46, topic_name: 'Search', approach: 'story', mastery_at_choice: null, profile_score: 50, created_at: '2026-11-01T10:00:00Z' },
    { topic_id: 46, topic_name: 'Search', approach: 'discovery', mastery_at_choice: 45, profile_score: 50, created_at: '2026-11-05T10:00:00Z' },
  ];
  const tests = [
    { topic_id: 46, score_pct: 45, completed_at: '2026-11-03T10:00:00Z' },
    { topic_id: 46, score_pct: 80, completed_at: '2026-11-06T10:00:00Z' },
  ];
  const eps = episodesFrom(choices, tests);
  assert.deepEqual(eps.map((e) => [e.approach, e.baseline, e.after]), [['story', 50, 45], ['discovery', 45, 80]]);
});

test('every rule names a known approach', () => {
  for (const p of [profile(), profile({ kt: { knowledge: 10, level: 'weak' } }), profile({ abandoned: 5 })]) {
    assert.ok(APPROACHES.includes(ruleFor(p).approach));
  }
});

test('pace in words, never a bare ratio', async () => {
  const { timeShare } = await import('../src/services/personalise/profileRules.js');
  assert.equal(timeShare(0.2), 'about a fifth of the usual time');
  assert.equal(timeShare(0.52), 'about half the usual time');
  assert.equal(timeShare(1.9), 'about twice the usual time');
  assert.equal(timeShare(0.7), 'about 70% of the usual time');
});

test('admin summary: current approach, who chose it, switches, score change, history', async () => {
  const { approachSummary } = await import('../src/services/personalise/profileRules.js');
  const c = (approach, source, at, m = null) => ({ topic_id: 49, topic_name: 'Bayes', approach, source, reason: `${approach} reason`, mastery_at_choice: m, created_at: at });
  const rows = approachSummary([
    c('worked_example', 'rules', '2026-11-01T10:00:00Z', 30),
    c('worked_example', 'rules', '2026-11-02T10:00:00Z', 30),
    c('story', 'student', '2026-11-03T10:00:00Z', 40),
    c('discovery', 'effectiveness', '2026-11-04T10:00:00Z', 45),
  ], { 49: { state: 'developing', mastery_score: 70 } });
  assert.equal(rows.length, 1);
  assert.equal(rows[0].approach, 'discovery');
  assert.equal(rows[0].source, 'effectiveness');
  assert.equal(rows[0].switches, 2);
  assert.equal(rows[0].change, 25);
  assert.deepEqual(rows[0].history.map((h) => `${h.from}->${h.to}`), ['story->discovery', 'worked_example->story', 'null->worked_example']);
  assert.equal(approachSummary([c('story', 'rules', '2026-11-01T10:00:00Z')], {})[0].change, null);
});

test('visual test order by approach: same questions, only the order changes', async () => {
  const { orderQuestions, testOrderFor } = await import('../src/services/personalise/profileRules.js');
  const qs = [['a', 'medium'], ['b', 'hard'], ['c', 'easy'], ['d', 'medium'], ['e', 'easy']].map(([question_id, difficulty]) => ({ question_id, difficulty }));
  assert.equal(testOrderFor('worked_example'), 'easy_to_hard');
  assert.equal(testOrderFor('problem_first'), 'hard_to_easy');
  for (const a of ['discovery', 'story', 'recap_drill']) assert.equal(testOrderFor(a), 'as_served');
  assert.deepEqual(orderQuestions(qs, 'easy_to_hard').map((q) => q.question_id), ['c', 'e', 'a', 'd', 'b']);
  assert.deepEqual(orderQuestions(qs, 'hard_to_easy').map((q) => q.question_id), ['b', 'a', 'd', 'c', 'e']);
  assert.strictEqual(orderQuestions(qs, 'as_served'), qs);
});

// Phase 1C (G09, D02, D04, D11): extra support for a beginner's not assessed topic, and for nobody and nothing else.
test('beginner access: a not assessed topic gets the full worked example, without calling it weak', () => {
  const beginner = { beginner: true };
  const none = profile(); const r = selectApproach(none, beginner);
  assert.deepEqual([r.approach, r.variant, r.rule, r.source], ['worked_example', null, 'beginner', 'rules']);
  assert.match(r.reason, /is not assessed yet and you're starting from the basics, so Steve shows each example in full first/);
  assert.doesNotMatch(r.reason, /weak|\d/i);
  assert.equal(none.knowledge.score, null);
  assert.equal(ruleFor(profile({ last: daysAgo(30) }), beginner).rule, 'beginner', 'before the disengaged rule');
  assert.equal(ruleFor(none).approach, 'discovery'); // everybody else, as before
  assert.equal(ruleFor(none, { beginner: true, revision: true }).rule, 'revision');
  for (const [level, knowledge] of [['weak', 30], ['weak', 50], ['developing', 70], ['strong', 90]]) {
    const p = profile({ kt: { knowledge, level } });
    assert.deepEqual(ruleFor(p, beginner), ruleFor(p), level);
  }
  assert.equal(ruleFor(profile({ mastery: { state: 'weak', mastery_score: 0 } }), beginner).rule, 'weak', 'a known zero is not "not assessed"');
  assert.equal(selectApproach(none, { beginner: true, available: ['discovery', 'story'] }).approach, 'discovery', 'no worked example written: the usual fallback');
});
