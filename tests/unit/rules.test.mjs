// Evidence, levels, rewards, late submits, new students, dates: the rules as plain functions.
import '../lib/unit-env.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const root = (f) => new URL(`../../${f}`, import.meta.url);
const { startFrom } = await import('../../backend/src/services/evaluationStarts.js');
const A = await import('../../backend/src/services/assessmentService.js');
const R = await import('../../backend/src/services/rewardService.js');
const P = await import('../../backend/src/services/personalise/profileRules.js');
const { isTooNew, tooNewRisk } = await import('../../backend/src/services/riskAge.js');

test('starting levels: the same shared cases the ML service is tested with', () => {
  const { cases } = JSON.parse(fs.readFileSync(root('tests/fixtures/evaluation-starts.json'), 'utf8'));
  assert.ok(cases.length > 50);
  for (const c of cases) assert.deepEqual(startFrom(c.score, c.items), { knowledge: c.knowledge, level: c.level }, JSON.stringify(c));
  assert.deepEqual([startFrom(100, 2), startFrom(50, 2), startFrom(0, 2), startFrom(100, 1), startFrom(0, 1)].map((x) => x.knowledge), [80, 55, 30, 70, 35]);
});

test('an evaluation counts from 60% answered, rounded up', () => {
  assert.deepEqual([20, 22, 10, 5, 1].map(A.neededAnswers), [12, 14, 6, 3, 1]);
  assert.equal(A.EVAL_MIN_ANSWERED, 0.6);
});

test('late: two minutes of grace, added time respected, class tests and untimed tests never', () => {
  const late = (elapsed_s, over = {}) => A.lateBySeconds({ kind: 'topic', time_limit_seconds: 900, extra_seconds: 0, elapsed_s, ...over });
  assert.equal(late(900), 0); assert.equal(late(1020), 0); assert.equal(late(1021), 121);
  assert.equal(late(1300, { extra_seconds: 300 }), 0); assert.equal(late(1321, { extra_seconds: 300 }), 121);
  assert.equal(late(99999, { kind: 'class_test' }), 0); assert.equal(late(99999, { time_limit_seconds: null }), 0);
  assert.equal(late(99999, { kind: 'evaluation', time_limit_seconds: 1800 }), 98199);
});

test('mastery comes from topic tests only', () => {
  assert.deepEqual(A.computeMastery({}), { mastery_score: 0, state: 'unassessed' });
  // A test score has its own lower limit (50); the knowledge estimate uses 62.
  assert.deepEqual([0, 49.99, 50, 79.99, 80, 100].map((s) => A.computeMastery({ bestTopicTestScore: s }).state), ['weak', 'weak', 'developing', 'developing', 'strong', 'strong']);
  assert.deepEqual([61.99, 62, 80].map(P.bandOf), ['weak', 'developing', 'strong']);
});

test('XP: evaluation 50 once; a first test 10 plus a tenth of the score; retakes pay the rise only', () => {
  const xp = (score, prev = null) => R.xpForAttempt('topic', [{ score, prev_best_topic_test_score: prev }]);
  assert.equal(R.xpForAttempt('evaluation', [], { evaluationsCompleted: 1 }), 50); assert.equal(R.xpForAttempt('evaluation', [], { evaluationsCompleted: 2 }), 0);
  assert.deepEqual([xp(0), xp(44), xp(45), xp(100)], [10, 14, 15, 20]);
  assert.deepEqual([xp(100, 50), xp(50, 50), xp(20, 90)], [5, 0, 0]);
  assert.equal(R.xpForAttempt('topic', [{ skipped: true }]), 0);
});

test('levels: thresholds, no gap between them, each look unlocks at its level', () => {
  assert.deepEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map(R.levelThreshold), [0, 100, 250, 500, 1000, 1750, 2750, 4000, 5500, 7250]);
  for (let xp = 0; xp < 8000; xp += 7) {
    const l = R.levelInfo(xp);
    assert.ok(l.level_xp <= xp && xp < l.next_level_xp); assert.equal(l.xp_into_level + l.xp_to_next, l.next_level_xp - l.level_xp);
    assert.ok(l.progress_pct >= 0 && l.progress_pct <= 100);
  }
  assert.deepEqual(R.STEVE_SKINS.map((s) => [s.level_required, s.xp_required]), [[1, 0], [2, 100], [3, 250], [4, 500], [5, 1000], [6, 1750]]);
  const keys = [...R.BADGES.map((b) => b.key)]; assert.equal(new Set(keys).size, keys.length);
  for (const q of R.QUESTS) { assert.ok(q.target > 0 && q.xp > 0); if (q.badge) assert.ok(keys.includes(q.badge)); }
});

test('at risk: "too new to tell" for seven whole days', () => {
  const now = Date.parse('2026-12-12T10:00:00Z'); const day = 86400000;
  assert.equal(isTooNew(new Date(now - 7 * day + 1000), now), true); assert.equal(isTooNew(new Date(now - 7 * day), now), false);
  assert.equal(isTooNew(null, now), false);
  const r = tooNewRisk('x'); assert.equal(r.at_risk, false); assert.equal(r.probability, null); assert.equal(r.level, 'too_new');
});

test('approach: every combination of learner type gets a known approach with a reason in words', () => {
  const now = new Date('2026-12-12T10:00:00Z');
  const seen = new Set();
  for (const level of ['weak', 'developing', 'strong', null]) for (const ms of [10000, 45000, 120000, null]) for (const wrong of [0, 2]) for (const idle of [0, 8, null]) for (const abandoned of [0, 3]) for (const revision of [false, true]) {
    const topicName = 'SQL';
    const profile = {
      topicName, misconceptions: [], effectiveness: P.effectivenessFrom({}),
      knowledge: P.knowledgeFrom({ kt: level && { knowledge: { weak: 40, developing: 70, strong: 90 }[level], level, answers: 9 }, mastery: null, topicName }),
      pace: P.paceFrom({ own: ms ? Array.from({ length: 5 }, (_, i) => ({ mission_id: `m${i}`, duration_ms: ms, wrong_moves: wrong })) : [], cohort: {}, topicName }),
      engagement: P.engagementFrom({ lastActivity: idle === null ? null : new Date(now - idle * 86400000), abandoned, now }),
    };
    const r = P.selectApproach(profile, { revision });
    const want = level === 'weak' ? 'worked_example' : idle === 8 || abandoned === 3 ? 'story' : (ms === 10000 && wrong === 2) || revision ? 'recap_drill' : level === 'strong' ? 'problem_first' : 'discovery';
    assert.equal(r.approach, want, JSON.stringify({ level, ms, wrong, idle, abandoned, revision }));
    assert.doesNotMatch(r.reason, /undefined|null|NaN|\[object/); seen.add(r.approach);
    assert.equal(P.selectApproach(profile, { revision, available: ['discovery'] }).approach, 'discovery');
  }
  assert.deepEqual([...seen].sort(), [...P.APPROACHES].sort());
});

test('dates: what a teacher types as India time is that moment, on any computer', async () => {
  const ist = await import('../../frontend/src/utils/ist.js');
  assert.equal(ist.fromIstInput('2026-12-12T14:30').toISOString(), '2026-12-12T09:00:00.000Z');
  assert.equal(ist.toIstInput('2026-12-12T09:00:00Z'), '2026-12-12T14:30');
  assert.equal(ist.toIstInput('2026-12-31T20:00:00Z'), '2027-01-01T01:30');
  assert.match(ist.fmtIstWhen('2026-12-12T09:00:00Z'), /14:30 IST$/);
  assert.match(ist.fmtIstTime('2026-12-12T18:30:00Z'), /^(00|24):00$/);
});

test('pages closed before the evaluation: learning pages only', async () => {
  const g = await import('../../frontend/src/components/evaluation/evaluationGatePaths.js');
  for (const p of ['/dashboard', '/subjects/410', '/topics/42', '/progress', '/assessments/topic/42', '/class-tests/3']) assert.equal(g.isGatedStudentPath(p), true, p);
  for (const p of ['/assessments/evaluation', '/profile', '/settings', '/admin', '/login', '/']) assert.equal(g.isGatedStudentPath(p), false, p);
});

test('a name with markup is never HTML; numbers for SQL are whole numbers in range', async () => {
  const { textOf } = await import('../../backend/src/utils/text.js'); assert.equal(textOf({ a: 1 }), ''); assert.equal(textOf(5), '5');
  const { paging } = await import(fs.existsSync(root('backend/src/utils/sqlInt.js')) ? '../../backend/src/utils/sqlInt.js' : '../../backend/src/utils/paging.js');
  for (const v of [0, -1, 'x', '1; DROP', NaN, 1e99, null, undefined, [], {}]) { const p = paging(v, v); assert.ok(Number.isInteger(p.page) && p.page >= 1 && Number.isInteger(p.limit) && p.limit >= 1 && Number.isInteger(p.offset) && p.offset >= 0, String(v)); }
});

test('a test score never gets a knowledge word (Weak / Developing / Strong)', async () => {
  const { PERFORMANCE_THRESHOLDS } = await import('../../backend/src/config/performance.js');
  const { BADGES } = await import('../../backend/src/services/rewardService.js');
  const words = /\b(Weak|Developing|Strong)\b/;
  for (const t of PERFORMANCE_THRESHOLDS) assert.doesNotMatch(t.label, words, `quiz score label ${t.label}`);
  for (const b of BADGES) assert.doesNotMatch(b.description, words, `badge ${b.key}`);
  const quizPage = fs.readFileSync(new URL('../../frontend/src/pages/student/QuizResultPage.jsx', import.meta.url), 'utf8');
  assert.doesNotMatch(quizPage.match(/performanceTag:.*$/m)[0], words);
});
