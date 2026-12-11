// Simulated ISE Sem 4 students, so the ML features have realistic data to train on and demo with.
//
// Each student gets latent traits (per-topic ability, engagement and its drift, consistency, ability
// trajectory, pace, study depth) with archetype priors (strong, average, struggling, disengaged, improving,
// declining, grinder, coaster) but independent noise, then lives through a ~5-week backdated timeline:
// one evaluation (diagnostic) attempt, study sessions, resource completions and a series of topic tests.
// Answers come from P(correct) = logistic(ability - difficulty), where ability includes a per-topic
// practice gain that fades with the days since the topic was last practised (forgetting), and go through the app's own code:
// question selection (buildEvaluationBlueprint / buildTopicTestBlueprint), grading (gradeAttempt ->
// gradeAnswer) and mastery (recomputeMastery, topic-test only). XP/streak/badges/quests follow
// rewardService's rules, replayed on the simulated dates (awardForAttempt itself uses CURDATE()).
// Ground truth (archetype, latent params, at_risk) goes to sim_labels.
//
// Every row hangs off a users row with is_synthetic = TRUE, so --reset (or any cleanup) is just
// DELETE FROM users WHERE is_synthetic = 1 and the FK cascades take the rest.
//
// Usage (from backend/):
//   node scripts/seed_simulated_students.mjs [--count 200] [--seed 42] [--days 35]
//   I_UNDERSTAND_THIS_DELETES_DATA=yes node scripts/seed_simulated_students.mjs --reset [--count ...]
// Needs migration 14. Sign-in password is random and thrown away unless SIM_PASSWORD is set.
import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import pool from '../src/config/database.js';
import {
  buildEvaluationBlueprint, buildTopicTestBlueprint, gradeAttempt, recomputeMastery,
} from '../src/services/assessmentService.js';
import { gradeAnswer } from '../src/services/grading.js';
import { BADGES, QUESTS, xpForAttempt } from '../src/services/rewardService.js';

// ---------- args ----------

const argv = process.argv.slice(2);
const arg = (name, fallback) => {
  const i = argv.findIndex((a) => a === `--${name}` || a.startsWith(`--${name}=`));
  if (i === -1) return fallback;
  return argv[i].includes('=') ? argv[i].split('=')[1] : argv[i + 1];
};
const COUNT = Number(arg('count', 200));
const SEED = Number(arg('seed', 42));
const DAYS = Number(arg('days', 35));
const RESET = argv.includes('--reset');
const BRANCH = 'ISE';
const SEMESTER = 4;

if (!Number.isInteger(COUNT) || COUNT < 1 || COUNT > 5000) throw new Error('--count must be 1..5000');
if (!Number.isInteger(SEED)) throw new Error('--seed must be an integer');
if (!Number.isInteger(DAYS) || DAYS < 7 || DAYS > 120) throw new Error('--days must be 7..120');

// ---------- randomness ----------

// mulberry32, same generator the assessment service seeds question choice with.
function seededRandom(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const normal = (rand, mean = 0, sd = 1) => mean + sd * Math.sqrt(-2 * Math.log(1 - rand())) * Math.cos(2 * Math.PI * rand());
const pick = (rand, items) => items[Math.floor(rand() * items.length)];
const clamp = (x, lo, hi) => Math.min(hi, Math.max(lo, x));
const logistic = (x) => 1 / (1 + Math.exp(-x));
const round3 = (n) => Math.round(n * 1000) / 1000;
const parseJson = (v) => (v === null || v === undefined ? null : typeof v === 'string' ? JSON.parse(v) : v);

// ---------- the student model ----------

// An archetype only sets priors; every trait also gets its own noise, so ability, engagement,
// consistency, trajectory and pace vary independently within and across archetypes.
// ability/trend are logits; engagement is 0..1 at the start and drifts by engagementDrift over the timeline;
// consistency is 0..1 (1 = steady daily habit, 0 = long gaps then bursts of cramming).
// grinder = high engagement, low score; coaster = able but disengaged.
const ARCHETYPES = {
  strong: { weight: 0.14, ability: 1.3, trend: 0.2, engagement: 0.8, engagementDrift: 0, consistency: 0.7 },
  average: { weight: 0.24, ability: 0.1, trend: 0.3, engagement: 0.55, engagementDrift: 0, consistency: 0.5 },
  struggling: { weight: 0.13, ability: -1.1, trend: 0.1, engagement: 0.5, engagementDrift: -0.1, consistency: 0.45 },
  disengaged: { weight: 0.1, ability: -0.4, trend: 0, engagement: 0.15, engagementDrift: -0.05, consistency: 0.25 },
  improving: { weight: 0.1, ability: -1.0, trend: 1.8, engagement: 0.55, engagementDrift: 0.3, consistency: 0.55 },
  declining: { weight: 0.1, ability: 0.7, trend: -1.6, engagement: 0.75, engagementDrift: -0.55, consistency: 0.4 },
  grinder: { weight: 0.1, ability: -1.0, trend: 0.3, engagement: 0.85, engagementDrift: 0, consistency: 0.75 },
  coaster: { weight: 0.09, ability: 1.1, trend: 0, engagement: 0.2, engagementDrift: -0.05, consistency: 0.25 },
};
// Seconds a medium-paced student spends on a question, before pace, qtype and outcome.
const BASE_SECONDS = { easy: 30, medium: 45, hard: 65 };
const QTYPE_TIME = { mcq: 0.8, multi: 1.1, fill_blank: 1, numeric: 1.3, code_output: 1.5, ordering: 1.4 };
// Odds of a blind guess being right, by qtype (rapid guessing).
const GUESS_P = { mcq: 0.25, multi: 0.08, fill_blank: 0.02, numeric: 0.02, code_output: 0.05, ordering: 0.05 };
const QUESTION_DIFFICULTY = { easy: -0.7, medium: 0.2, hard: 1.1 };
const TOPIC_DIFFICULTY = { BEGINNER: -0.3, INTERMEDIATE: 0, ADVANCED: 0.4 };
// Practice builds a per-topic gain (logits) that fades with the days since the topic was last practised:
// gain(t) = gain(last) * exp(-forgetRate * days). Each practice adds to what is left, with diminishing returns.
const STUDY_GAIN = 0.8; // per (non-skim) study session on the topic
const TEST_GAIN = 0.3; // per completed topic test: retakes learn from feedback
const MAX_PRACTICE_GAIN = 2.0;
const FORGET_RATE = 0.08; // per day, a typical student: half-life ~9 days

function drawArchetype(rand) {
  let r = rand();
  for (const [name, a] of Object.entries(ARCHETYPES)) {
    if ((r -= a.weight) < 0) return name;
  }
  return 'average';
}

function makeStudent(n, topics, rand) {
  const archetype = drawArchetype(rand);
  const a = ARCHETYPES[archetype];
  const base = normal(rand, a.ability, 0.35);
  // Students lean towards one subject: DBMS vs AI.
  const subjectLean = new Map([...new Set(topics.map((t) => t.subject_id))].map((s) => [s, normal(rand, 0, 0.35)]));
  const ability = new Map(topics.map((t) => [t.id, base + subjectLean.get(t.subject_id) + normal(rand, 0, 0.5)]));
  const s = {
    n,
    archetype,
    ability,
    meanAbility: base,
    trend: normal(rand, a.trend, 0.25),
    engagementStart: clamp(normal(rand, a.engagement, 0.12), 0.03, 0.97),
    engagementDrift: a.engagementDrift + normal(rand, 0, 0.08),
    consistency: clamp(normal(rand, a.consistency, 0.15), 0.05, 0.95),
    // Time multipliers, independent of ability: pace for questions, depth for study sessions.
    pace: Math.exp(normal(rand, 0, 0.25)),
    studyDepth: Math.exp(normal(rand, 0, 0.3)),
    // gain/lastDay: the fading practice gain (see FORGET_RATE) and when the topic was last practised.
    practice: new Map(topics.map((t) => [t.id, { studied: 0, tests: 0, gain: 0, lastDay: null }])),
  };
  // Bursty (low-consistency) students forget more between crams.
  s.forgetRate = FORGET_RATE * Math.exp(normal(rand, 0, 0.25)) * (0.6 + 0.8 * (1 - s.consistency));
  return s;
}

/** Expected % on a medium question at the end of the timeline, averaged over topics (latent, not observed). */
function expectedFinalScore(s, topicById) {
  const ps = [...s.ability.keys()].map((id) => logistic(abilityAt(s, id, 1) - QUESTION_DIFFICULTY.medium - TOPIC_DIFFICULTY[topicById.get(id).difficulty]));
  return (100 * ps.reduce((a, b) => a + b, 0)) / ps.length;
}

const engagementAt = (s, frac) => clamp(s.engagementStart + s.engagementDrift * frac, 0.03, 0.98);

/** What is left of the topic's practice gain on `day` (days since the timeline origin). */
function gainAt(s, topicId, day) {
  const p = s.practice.get(topicId);
  if (p.lastDay === null) return 0;
  return p.gain * Math.exp(-s.forgetRate * Math.max(0, day - p.lastDay));
}

/** Practising restores the faded gain and adds `amount`, with diminishing returns towards the cap. */
function practise(s, topicId, day, amount) {
  const p = s.practice.get(topicId);
  const g = gainAt(s, topicId, day);
  p.gain = g + amount * (1 - g / MAX_PRACTICE_GAIN);
  p.lastDay = day;
}

function abilityAt(s, topicId, frac, day = frac * DAYS) {
  return s.ability.get(topicId) + s.trend * frac + gainAt(s, topicId, day);
}

// ---------- responses ----------

const WRONG_WORDS = ['primary', 'foreign', 'index', 'schema', 'heuristic', 'agent', 'entropy', 'commit', 'tuple', 'utility'];
const norm = (v) => String(v).trim().toLowerCase().replace(/\s+/g, ' ');

/** A response in the client's shape (see QuestionRenderer.jsx) that gradeAnswer marks right or wrong. */
function makeResponse(q, correct, wantCorrect, rand) {
  const keys = (parseJson(q.options) ?? []).map((o) => o.key);
  switch (q.qtype) {
    case 'mcq':
      return wantCorrect ? correct : pick(rand, keys.filter((k) => k !== correct)) ?? correct;
    case 'multi': {
      if (wantCorrect) return [...correct];
      const others = keys.filter((k) => !correct.includes(k));
      if (correct.length > 1 && (rand() < 0.5 || !others.length)) {
        const drop = Math.floor(rand() * correct.length);
        return correct.filter((_, i) => i !== drop);
      }
      return others.length ? [...correct.slice(1), pick(rand, others)] : [];
    }
    case 'ordering': {
      if (wantCorrect) return [...correct];
      const out = [...correct];
      const i = Math.floor(rand() * (out.length - 1));
      [out[i], out[i + 1]] = [out[i + 1], out[i]];
      return out;
    }
    case 'fill_blank':
      return wantCorrect ? pick(rand, correct) : pick(rand, WRONG_WORDS.filter((w) => !correct.some((c) => norm(c) === w)));
    case 'numeric': {
      const value = Number(correct.value);
      if (wantCorrect) return value;
      const off = Math.abs(Number(correct.tolerance ?? 0)) + Math.max(1, Math.abs(value) * 0.3);
      return round3(value + (rand() < 0.5 ? -off : off));
    }
    case 'code_output':
      return wantCorrect ? correct : pick(rand, ['Error', 'None', '0', 'undefined']);
    default:
      throw new Error(`Unknown qtype ${q.qtype}`);
  }
}

// ---------- rewards, replayed on simulated dates ----------

const PASS_PCT = 50; // rewardService's quest pass mark
const dayKey = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const daysBetween = (a, b) => Math.round((new Date(`${b}T00:00:00`) - new Date(`${a}T00:00:00`)) / 86400000);

function newRewards() {
  return {
    totalXp: 0, streak: 0, longest: 0, lastDate: null, firstAt: null, lastAt: null,
    evaluations: 0, topicTests: 0, passes: 0, perfect: 0,
    badges: new Map(), quests: new Map(),
  };
}

/** awardForAttempt's rules at time `when`. strongTopics is the count after this attempt's mastery update. */
function award(r, { kind, overallPct, topics, strongTopics, when }) {
  if (kind === 'evaluation') r.evaluations++;
  else {
    r.topicTests++;
    if (overallPct >= PASS_PCT) r.passes++;
    if (overallPct >= 100) r.perfect++;
  }
  r.totalXp += xpForAttempt(kind, topics, { evaluationsCompleted: r.evaluations });
  const today = dayKey(when);
  const daysSince = r.lastDate === null ? null : daysBetween(r.lastDate, today);
  r.streak = daysSince === 0 ? r.streak : daysSince === 1 ? r.streak + 1 : 1;
  r.longest = Math.max(r.longest, r.streak);
  r.lastDate = today;
  r.firstAt ??= when;
  r.lastAt = when;

  const met = {
    first_evaluation: kind === 'evaluation',
    first_strong: strongTopics >= 1,
    three_strong: strongTopics >= 3,
    perfect_score: kind === 'topic' && overallPct >= 100,
    streak_3: r.streak >= 3,
  };
  for (const b of BADGES) if (met[b.key] && !r.badges.has(b.key)) r.badges.set(b.key, when);

  const metrics = {
    topic_tests: r.topicTests, topic_passes: r.passes, perfect_tests: r.perfect,
    strong_topics: strongTopics, longest_streak: r.longest,
  };
  for (const q of QUESTS) {
    if (metrics[q.metric] < q.target || r.quests.has(q.key)) continue;
    r.quests.set(q.key, when);
    r.totalXp += q.xp;
    if (q.badge && !r.badges.has(q.badge)) r.badges.set(q.badge, when);
  }
}

// ---------- one attempt ----------

const addSeconds = (d, s) => new Date(d.getTime() + s * 1000);
/** Fractional days from the timeline origin to `d`. */
const dayOf = (ctx, d) => (d - ctx.origin) / 86400000;

/**
 * Insert, serve, answer, grade and score one attempt, the way startAttempt + submitAttempt would,
 * but at a simulated time. Returns null for an abandoned attempt.
 */
async function runAttempt(conn, ctx, { kind, topicId = null, startedAt, frac, abandon = false }) {
  const { student: s, rand, userId, topicById } = ctx;
  const [ins] = await conn.execute(
    `INSERT INTO assessment_attempts (user_id, kind, topic_id, status, started_at) VALUES (?, ?, ?, 'in_progress', ?)`,
    [userId, kind, topicId, startedAt]
  );
  const attemptId = ins.insertId;
  const questions = kind === 'evaluation'
    ? await buildEvaluationBlueprint(userId, attemptId, conn)
    : await buildTopicTestBlueprint(topicId, attemptId, conn);
  await conn.execute(
    'UPDATE assessment_attempts SET total_questions = ?, served_question_ids = ? WHERE id = ?',
    [questions.length, JSON.stringify(questions.map((q) => q.id)), attemptId]
  );
  if (abandon) {
    await conn.execute("UPDATE assessment_attempts SET status = 'abandoned' WHERE id = ?", [attemptId]);
    ctx.stats.abandoned++;
    return null;
  }

  const engagement = engagementAt(s, frac);
  const day = dayOf(ctx, startedAt);
  const skipP = 0.02 + 0.15 * (1 - engagement) ** 2;
  const guessP = 0.3 * (1 - engagement) ** 2; // rapid guesses: a few seconds, near-chance accuracy
  const answers = [];
  const answeredAt = new Map();
  let elapsed = 0;
  for (const q of questions) {
    const topic = topicById.get(q.topic_id);
    const difficulty = QUESTION_DIFFICULTY[q.difficulty] + TOPIC_DIFFICULTY[topic.difficulty];
    const skipped = rand() < skipP;
    const guess = !skipped && rand() < guessP;
    const wantCorrect = !skipped && rand() < (guess ? GUESS_P[q.qtype] : logistic(abilityAt(s, q.topic_id, frac, day) - difficulty));
    // Time on task: pace and difficulty set the base; wrong answers take longer (struggling), guesses and skips are quick.
    const think = BASE_SECONDS[q.difficulty] * QTYPE_TIME[q.qtype] * s.pace * (wantCorrect ? 1 : 1.25) * Math.exp(normal(rand, 0, 0.3));
    const seconds = Math.round(guess || skipped ? 3 + rand() * 9 : clamp(think, 8, 300));
    elapsed += seconds;
    if (skipped) continue;
    if (guess) ctx.stats.guesses++;
    const correct = parseJson(q.correct);
    const response = makeResponse(q, correct, wantCorrect, rand);
    if (gradeAnswer(q.qtype, correct, response).is_correct !== wantCorrect) {
      ctx.stats.responseMismatch++;
      if (process.env.SIM_DEBUG) console.warn('mismatch', q.id, q.qtype, JSON.stringify(correct), JSON.stringify(response), wantCorrect);
    }
    answers.push({ question_id: q.id, response, time_taken: seconds });
    answeredAt.set(q.id, addSeconds(startedAt, elapsed));
  }
  const completedAt = addSeconds(startedAt, elapsed + Math.round(rand() * 20));

  const graded = await gradeAttempt(attemptId, answers, conn);
  for (const [questionId, at] of answeredAt) {
    await conn.execute('UPDATE assessment_answers SET answered_at = ? WHERE attempt_id = ? AND question_id = ?', [at, attemptId, questionId]);
  }
  await conn.execute(
    `UPDATE assessment_attempts SET status = 'completed', correct_count = ?, score_pct = ?, completed_at = ?, time_taken = ?
     WHERE id = ?`,
    [graded.correctCount, graded.overallPct, completedAt, Math.round((completedAt - startedAt) / 1000), attemptId]
  );

  // submitAttempt's per-topic step: an evaluation topic left entirely blank isn't scored.
  const topics = [];
  for (const t of graded.topics) {
    if (kind === 'evaluation' && t.answered === 0) {
      topics.push({ ...t, skipped: true });
      continue;
    }
    const scores = kind === 'evaluation' ? { evaluationScore: t.score } : { topicTestScore: t.score };
    const m = await recomputeMastery(userId, t.topic_id, { ...scores, attemptId }, conn);
    ctx.mastery.set(t.topic_id, m);
    topics.push({ ...t, skipped: false, state: m.state, mastery_score: m.mastery_score, prev_best_topic_test_score: m.prev_best_topic_test_score });
  }
  const strongTopics = [...ctx.mastery.values()].filter((m) => m.state === 'strong').length;
  award(ctx.rewards, { kind, overallPct: graded.overallPct, topics, strongTopics, when: completedAt });

  if (kind === 'topic') {
    s.practice.get(topicId).tests++;
    practise(s, topicId, dayOf(ctx, completedAt), TEST_GAIN);
    ctx.lastScore.set(topicId, graded.overallPct);
    ctx.testDays.push(frac * DAYS);
  }
  ctx.stats.attempts++;
  ctx.stats.answers += questions.length;
  return { completedAt, score: graded.overallPct };
}

// ---------- one student ----------

const FIRST = ['Aarav', 'Aditi', 'Akash', 'Ananya', 'Arjun', 'Bhavya', 'Chirag', 'Deepa', 'Dhruv', 'Divya', 'Gaurav', 'Harini',
  'Ishaan', 'Kavya', 'Karthik', 'Lakshmi', 'Manoj', 'Meera', 'Nikhil', 'Nisha', 'Pranav', 'Priya', 'Rahul', 'Rakshita',
  'Rohan', 'Sahana', 'Sanjay', 'Shruti', 'Siddharth', 'Sneha', 'Tejas', 'Varsha', 'Vikram', 'Vinaya', 'Yash', 'Zoya'];
const LAST = ['Rao', 'Sharma', 'Hegde', 'Kulkarni', 'Iyer', 'Nair', 'Reddy', 'Shetty', 'Patil', 'Bhat', 'Gowda', 'Menon',
  'Joshi', 'Desai', 'Naik', 'Pai', 'Kamath', 'Murthy', 'Verma', 'Gupta'];

/** Local midnight `days` before today, plus an hour/minute. */
function timeOn(origin, day, hour, minute) {
  const d = new Date(origin);
  d.setDate(d.getDate() + day);
  d.setHours(hour, minute, Math.floor(minute * 0.7) % 60, 0);
  return d;
}

/** What to study next: often a retake of a weak topic, else the next new topic in a subject, else the weakest. */
function chooseTopic(ctx, engagement) {
  const { student: s, rand, topics } = ctx;
  const tested = topics.filter((t) => s.practice.get(t.id).tests > 0);
  const weak = tested.filter((t) => ctx.lastScore.get(t.id) < 60).sort((a, b) => ctx.lastScore.get(a.id) - ctx.lastScore.get(b.id));
  if (weak.length && rand() < 0.25 + 0.35 * engagement) return weak[0];
  const fresh = topics.filter((t) => s.practice.get(t.id).tests === 0 && s.practice.get(t.id).studied === 0);
  if (fresh.length) {
    if (rand() < 0.15) return pick(rand, fresh);
    const subject = pick(rand, [...new Set(fresh.map((t) => t.subject_id))]);
    return fresh.find((t) => t.subject_id === subject);
  }
  const untested = topics.filter((t) => s.practice.get(t.id).tests === 0);
  if (untested.length) return pick(rand, untested);
  return [...tested].sort((a, b) => ctx.lastScore.get(a.id) - ctx.lastScore.get(b.id))[0];
}

/**
 * Mark the topic's next unfinished resource complete at `when`, then refresh learning_progress the way
 * resourceService.markComplete does (resources_completed, completion_percentage, last_accessed).
 */
async function completeResources(conn, ctx, topicId, when) {
  const all = ctx.resourcesByTopic.get(topicId) ?? [];
  const next = all.find((id) => !ctx.completedResources.has(id));
  if (next === undefined) return;
  ctx.completedResources.add(next);
  await conn.execute('INSERT INTO resource_completions (user_id, resource_id, completed_at) VALUES (?, ?, ?)', [ctx.userId, next, when]);
  const done = all.filter((id) => ctx.completedResources.has(id)).length;
  await conn.execute(
    `INSERT INTO learning_progress (user_id, topic_id, resources_completed, completion_percentage, last_accessed, updated_at)
     VALUES (?, ?, ?, ?, ?, ?)
     ON DUPLICATE KEY UPDATE resources_completed = VALUES(resources_completed),
       completion_percentage = VALUES(completion_percentage), last_accessed = VALUES(last_accessed), updated_at = VALUES(updated_at)`,
    [ctx.userId, topicId, done, (done / all.length) * 100, when, when]
  );
  ctx.stats.resourceCompletions++;
}

async function simulateStudent(conn, n, { topics, topicById, resourcesByTopic, origin, passwordHash, stats }) {
  const rand = seededRandom(SEED * 100003 + n);
  const s = makeStudent(n, topics, rand);
  const joinDay = Math.floor(rand() * 5);
  const joinedAt = timeOn(origin, joinDay, 9 + Math.floor(rand() * 12), Math.floor(rand() * 60));
  const first = pick(rand, FIRST);
  const last = pick(rand, LAST);

  const [u] = await conn.execute(
    `INSERT INTO users (name, first_name, last_name, email, password_hash, role, is_synthetic, age, usn, branch, semester,
                        onboarding_completed, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, 'STUDENT', TRUE, ?, ?, ?, ?, 1, ?, ?)`,
    [`${first} ${last}`, first, last, `sim.${n}@sim.learnifyx`, passwordHash, 19 + Math.floor(rand() * 3),
      `SIM23IS${String(n).padStart(4, '0')}`, BRANCH, SEMESTER, joinedAt, joinedAt]
  );
  const userId = u.insertId;
  // Registration fields live on users; the profile row is the empty one register creates.
  await conn.execute('INSERT INTO student_profiles (user_id, created_at, updated_at) VALUES (?, ?, ?)', [userId, joinedAt, joinedAt]);

  const ctx = {
    student: s, rand, userId, topics, topicById, resourcesByTopic, stats, origin,
    mastery: new Map(), lastScore: new Map(), testDays: [], rewards: newRewards(), completedResources: new Set(),
  };

  // The diagnostic, usually right after joining.
  const evalP = 0.75 + 0.22 * s.engagementStart;
  let notBefore = joinedAt; // nothing happens before they join (or before the evaluation they open with)
  if (rand() < evalP) {
    const done = await runAttempt(conn, ctx, { kind: 'evaluation', startedAt: addSeconds(joinedAt, 120 + Math.floor(rand() * 3600)), frac: joinDay / DAYS });
    notBefore = done.completedAt;
  }

  let studySeconds = 0;
  let activeDays = 0;
  // Consistency drives an on/off rhythm: steady students rarely switch off; inconsistent ones go quiet
  // for days, then cram. The daily multipliers roughly preserve the overall volume engagement sets.
  let on = true;
  for (let day = joinDay; day < DAYS; day++) {
    const frac = day / DAYS;
    const e = engagementAt(s, frac);
    const c = s.consistency;
    on = on ? rand() >= 0.08 + 0.35 * (1 - c) : rand() < 0.15 + 0.5 * c;
    const rhythm = on ? 1 + 0.8 * (1 - c) : 0.1 + 0.6 * c;
    if (rand() >= clamp((0.05 + 0.75 * e ** 1.2) * rhythm, 0, 0.97)) continue;
    activeDays++;
    const sessions = 1 + (rand() < e * 0.4 ? 1 : 0) + (on && c < 0.4 && rand() < 0.5 ? 1 : 0); // crammers stack sessions
    let clock = timeOn(origin, day, 8 + Math.floor(rand() * 13), Math.floor(rand() * 60));
    if (clock < notBefore) clock = addSeconds(notBefore, 600 + Math.floor(rand() * 3600));
    for (let k = 0; k < sessions; k++) {
      const topic = chooseTopic(ctx, e);
      if (!topic) break;
      // A new topic is usually studied first; a retake often isn't (revision straight from memory),
      // which is also where forgetting shows.
      const studyFirst = s.practice.get(topic.id).tests > 0 ? 0.5 : 0.85;
      if (rand() < studyFirst) {
        // Session length follows engagement and study depth, not ability. Some are a quick skim.
        const skim = rand() < 0.3 * (1 - e);
        const minutes = skim ? 1 + rand() * 4 : clamp(normal(rand, 8 + 40 * e, 8) * s.studyDepth, 3, 120);
        const duration = Math.round(60 * minutes);
        await conn.execute(
          'INSERT INTO learning_sessions (user_id, topic_id, started_at, ended_at, duration) VALUES (?, ?, ?, ?, ?)',
          [userId, topic.id, clock, addSeconds(clock, duration), duration]
        );
        studySeconds += duration;
        const endedAt = addSeconds(clock, duration);
        if (!skim) {
          s.practice.get(topic.id).studied++;
          practise(s, topic.id, dayOf(ctx, endedAt), STUDY_GAIN);
        }
        if (!skim && rand() < clamp(0.2 + 0.7 * e * s.studyDepth, 0, 0.95)) await completeResources(conn, ctx, topic.id, endedAt);
        clock = addSeconds(endedAt, 60 + Math.floor(rand() * 600));
      }
      if (rand() < 0.55 + 0.35 * e) {
        const abandon = rand() < 0.1 * (1 - e);
        const done = await runAttempt(conn, ctx, { kind: 'topic', topicId: topic.id, startedAt: clock, frac, abandon });
        clock = addSeconds(done?.completedAt ?? clock, 600 + Math.floor(rand() * 3600));
      }
    }
  }

  // topic_mastery timestamps follow the simulated attempts, not the run time.
  await conn.execute(
    `UPDATE topic_mastery tm
     JOIN (SELECT a.topic_id, MIN(at.completed_at) AS first_at, MAX(at.completed_at) AS last_at
           FROM assessment_answers a JOIN assessment_attempts at ON at.id = a.attempt_id
           WHERE at.user_id = ? AND at.status = 'completed' GROUP BY a.topic_id) x ON x.topic_id = tm.topic_id
     SET tm.created_at = x.first_at, tm.updated_at = x.last_at
     WHERE tm.user_id = ?`,
    [userId, userId]
  );

  const r = ctx.rewards;
  if (r.firstAt) {
    await conn.execute(
      `INSERT INTO user_rewards (user_id, total_xp, current_streak, longest_streak, last_active_date, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [userId, r.totalXp, r.streak, r.longest, r.lastDate, r.firstAt, r.lastAt]
    );
    for (const [key, at] of r.badges) await conn.execute('INSERT INTO user_badges (user_id, badge_key, earned_at) VALUES (?, ?, ?)', [userId, key, at]);
    for (const [key, at] of r.quests) await conn.execute('INSERT INTO user_quests (user_id, quest_key, completed_at) VALUES (?, ?, ?)', [userId, key, at]);
  }

  // ---- ground truth ----
  // at_risk is a general "struggling" outcome: any of three independent flags, each stored on its own
  // so a feature can train on the part it cares about.
  const engagementEnd = engagementAt(s, 1);
  const bests = topics.map((t) => ctx.mastery.get(t.id)?.best_topic_test_score).filter((v) => v !== null && v !== undefined);
  const meanBest = bests.length ? bests.reduce((a, b) => a + b, 0) / bests.length : null;
  const coverage = bests.length / topics.length;
  const recentTests = ctx.testDays.filter((d) => d >= DAYS - 14).length;
  const expectedFinal = expectedFinalScore(s, topicById);
  const riskLowPerformance = expectedFinal < 40; // latent: what they'd score now, whatever they've shown
  const riskLowEngagement = (engagementEnd < 0.3 || recentTests <= 1) && coverage < 0.5;
  const riskDeclining = s.trend <= -0.8 || (s.engagementDrift <= -0.35 && engagementEnd < 0.4);
  const reasons = [
    ...(riskLowPerformance ? ['low performance'] : []),
    ...(riskLowEngagement ? ['low engagement'] : []),
    ...(riskDeclining ? ['declining'] : []),
  ];
  await conn.execute(
    `INSERT INTO sim_labels (user_id, archetype, engagement, mean_ability, ability_trend, consistency, pace, expected_final_score,
                             risk_low_performance, risk_low_engagement, risk_declining, latent, at_risk, at_risk_reason, seed)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [userId, s.archetype, round3((s.engagementStart + engagementEnd) / 2), round3(s.meanAbility), round3(s.trend),
      round3(s.consistency), round3(s.pace), Math.round(expectedFinal * 100) / 100,
      riskLowPerformance, riskLowEngagement, riskDeclining,
      JSON.stringify({
        topic_ability: Object.fromEntries([...s.ability].map(([k, v]) => [k, round3(v)])),
        engagement_start: round3(s.engagementStart), engagement_end: round3(engagementEnd),
        engagement_drift: round3(s.engagementDrift), study_depth: round3(s.studyDepth),
        forget_rate: Math.round(s.forgetRate * 10000) / 10000,
        join_day: joinDay, days: DAYS, active_days: activeDays, study_seconds: studySeconds,
        resources_completed: ctx.completedResources.size,
        final_mean_best: meanBest === null ? null : round3(meanBest), coverage: round3(coverage), recent_tests: recentTests,
      }),
      reasons.length > 0, reasons.join('; ') || null, SEED * 100003 + n]
  );
  stats.archetypes[s.archetype] = (stats.archetypes[s.archetype] ?? 0) + 1;
  if (reasons.length) stats.atRisk++;
}

// ---------- main ----------

async function syntheticCount() {
  const [[{ n }]] = await pool.query('SELECT COUNT(*) AS n FROM users WHERE is_synthetic = 1');
  return Number(n);
}

async function reset() {
  if (process.env.I_UNDERSTAND_THIS_DELETES_DATA !== 'yes') {
    console.error('Refusing to --reset: it deletes every is_synthetic user and their activity. '
      + 'Set I_UNDERSTAND_THIS_DELETES_DATA=yes to proceed.');
    process.exit(1);
  }
  // Every FK into users must cascade, or a synthetic user's child rows would block (or outlive) the delete.
  const [blocking] = await pool.query(
    `SELECT TABLE_NAME, CONSTRAINT_NAME, DELETE_RULE FROM information_schema.REFERENTIAL_CONSTRAINTS
     WHERE CONSTRAINT_SCHEMA = DATABASE() AND REFERENCED_TABLE_NAME = 'users' AND DELETE_RULE <> 'CASCADE'`
  );
  if (blocking.length) {
    console.error('Refusing to --reset: these FKs into users do not cascade:', blocking);
    process.exit(1);
  }
  // decision 5: the saved knowledge state and device-lock log have no FK, so they go explicitly
  const [syn] = await pool.query('SELECT id FROM users WHERE is_synthetic = 1');
  await (await import('../src/services/userCleanup.js')).deleteUserSideRows(pool, syn.map((r) => r.id));
  const [res] = await pool.query('DELETE FROM users WHERE is_synthetic = 1');
  console.log(`reset: deleted ${res.affectedRows} synthetic users (child rows cascaded)`);
}

async function main() {
  const [[col]] = await pool.query("SHOW COLUMNS FROM users LIKE 'is_synthetic'");
  if (!col) throw new Error('users.is_synthetic is missing: apply database/migrations/14_synthetic_students.sql first');

  if (RESET) await reset();
  const existing = await syntheticCount();
  if (existing) {
    console.error(`${existing} synthetic users already exist. Re-run with --reset (and I_UNDERSTAND_THIS_DELETES_DATA=yes) to regenerate.`);
    process.exit(1);
  }

  const [topics] = await pool.query(
    `SELECT t.id, t.subject_id, t.difficulty, t.order_index
     FROM topics t JOIN subjects s ON s.id = t.subject_id
     WHERE s.branch = ? AND s.semester = ?
       AND EXISTS (SELECT 1 FROM assessment_questions q WHERE q.topic_id = t.id AND q.is_active = 1 AND q.is_evaluation = 0)
     ORDER BY s.name, t.order_index, t.id`,
    [BRANCH, SEMESTER]
  );
  if (!topics.length) throw new Error(`No ${BRANCH} sem ${SEMESTER} topics with topic-test questions`);
  const topicById = new Map(topics.map((t) => [t.id, t]));
  const [resources] = await pool.query('SELECT id, topic_id FROM learning_resources WHERE topic_id IN (?) ORDER BY topic_id, id', [topics.map((t) => t.id)]);
  const resourcesByTopic = new Map();
  for (const r of resources) resourcesByTopic.set(r.topic_id, [...(resourcesByTopic.get(r.topic_id) ?? []), r.id]);

  const origin = new Date();
  origin.setHours(0, 0, 0, 0);
  origin.setDate(origin.getDate() - DAYS); // day DAYS-1 is yesterday

  const password = process.env.SIM_PASSWORD || crypto.randomBytes(24).toString('base64url');
  const passwordHash = await bcrypt.hash(password, 12);
  const stats = { attempts: 0, answers: 0, abandoned: 0, guesses: 0, resourceCompletions: 0, responseMismatch: 0, atRisk: 0, archetypes: {} };

  console.log(`Simulating ${COUNT} ${BRANCH} sem ${SEMESTER} students over ${DAYS} days from ${dayKey(origin)} (seed ${SEED}), ${topics.length} topics`);
  for (let n = 1; n <= COUNT; n++) {
    const conn = await pool.getConnection();
    try {
      await conn.beginTransaction();
      await simulateStudent(conn, n, { topics, topicById, resourcesByTopic, origin, passwordHash, stats });
      await conn.commit();
    } catch (err) {
      await conn.rollback();
      throw err;
    } finally {
      conn.release();
    }
    if (n % 25 === 0) console.log(`  ${n}/${COUNT}`);
  }
  console.log('done:', JSON.stringify(stats));
  if (stats.responseMismatch) console.warn(`${stats.responseMismatch} generated responses graded differently than intended`);
}

try {
  await main();
} finally {
  await pool.end();
}
