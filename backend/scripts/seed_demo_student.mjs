// One real, loginable demo student for the showcase: ISE Sem 4, weak-to-average, drifting off lately.
//
// Nothing here writes mastery or KT values. A fixed plan of backdated attempts goes through the app's own code:
// question selection (buildEvaluationBlueprint / buildTopicTestBlueprint), grading (gradeAttempt -> gradeAnswer)
// and mastery (recomputeMastery, topic-test only), and the answers are picked to land near each topic's target.
// XP/streak/badges/quests follow rewardService's rules, replayed on the planned dates (awardForAttempt itself
// uses CURDATE()), the same way seed_simulated_students.mjs does.
//
// The timeline is anchored to today. At-risk reads engagement as of now, so re-run with --reset shortly before
// a demo to keep the verdict: --reset deletes this one account only (matched by email AND USN) and rebuilds it.
//
// Usage (from backend/):
//   node --env-file=.env scripts/seed_demo_student.mjs [--reset] [--anchor=YYYY-MM-DD]
import bcrypt from 'bcryptjs';
import pool from '../src/config/database.js';
import {
  buildEvaluationBlueprint, buildTopicTestBlueprint, gradeAttempt, recomputeMastery,
} from '../src/services/assessmentService.js';
import { gradeAnswer } from '../src/services/grading.js';
import { gradeTask } from '../src/tasks/index.js';
import { meaningfulAnswer, neededAnswers } from '../src/tasks/logic/meaningful.js';
import { BADGES, QUESTS, xpForAttempt } from '../src/services/rewardService.js';
import { onSlider, wrongAttempt } from './wrongAttempt.mjs';

// SEED_EMAIL / SEED_USN: only for testing this script on a throwaway account (never the demo account).
const EMAIL = process.env.SEED_EMAIL || 'demo.student@learnifyx.com';
const PASSWORD = 'Demo@2026'; // demo-only
const USN = process.env.SEED_USN || '4MY22IS000';
const BRANCH = 'ISE';
const SEMESTER = 4;
const RESET = process.argv.includes('--reset');
// --anchor=YYYY-MM-DD: build the timeline as if today were that date (e.g. the showcase day), so the
// at-risk verdict reads right on that day. Times that would land in the future are pulled back to now.
const ANCHOR_ARG = process.argv.find((a) => a.startsWith('--anchor='))?.slice('--anchor='.length) ?? null;
if (ANCHOR_ARG && !/^\d{4}-\d{2}-\d{2}$/.test(ANCHOR_ARG)) throw new Error(`--anchor must be YYYY-MM-DD, got ${ANCHOR_ARG}`);

// [topic name, topic-test target %, questions fully right of 5, evaluation right of 2, days ago, study sessions after the test].
// KT counts only fully right answers, and study before a so-so test reads as a weak student, so study follows the
// test here (revision after seeing the result), with more of it on the average topics. Stronger topics come first and weaker ones later, so scores drift down as the student drifts off.
const PLAN = [
  ['Introduction to DBMS and Data Models', 70, 3, 2, 17, 3],
  ['Intelligent Agents', 68, 3, 2, 17, 3],
  ['Introduction to Machine Learning', 71, 3, 1, 16, 3],
  ['Transactions and Concurrency Control', 74, 3, 1, 16, 4],
  ['Normalization', 66, 3, 2, 15, 3],
  ['Knowledge Representation and Logic', 63, 3, 1, 15, 3],
  ['Reasoning under Uncertainty', 58, 3, 1, 12, 1],
  ['The Relational Model and ER Modelling', 55, 2, 1, 12, 1],
  ['Problem Solving and Search', 52, 2, 1, 9, 1],
  ['SQL and Relational Algebra', 48, 2, 0, 6, 1],
  ['Informed Search and Heuristics', 45, 2, 1, 6, 1],
];
// The only activity in the quiet stretch: one short study session, no test. [topic name, days ago, minutes]
const LAST_STUDY = ['SQL and Relational Algebra', 3, 7];
const JOINED_DAYS_AGO = 18;

// ---------- randomness ----------

// mulberry32, same generator as the simulator.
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
const rand = seededRandom(20261030);
const pick = (items) => items[Math.floor(rand() * items.length)];
const parseJson = (v) => (v === null || v === undefined ? null : typeof v === 'string' ? JSON.parse(v) : v);
const norm = (v) => String(v).trim().toLowerCase().replace(/\s+/g, ' ');
const addSeconds = (d, s) => new Date(d.getTime() + s * 1000);

/** Local time `daysAgo` days before today (or before --anchor). */
function timeOn(daysAgo, hour, minute) {
  const d = ANCHOR_ARG ? new Date(`${ANCHOR_ARG}T12:00:00`) : new Date();
  d.setDate(d.getDate() - daysAgo);
  d.setHours(hour, minute, 0, 0);
  const latest = Date.now() - 60 * 1000;
  return d.getTime() > latest ? new Date(latest) : d;
}

// ---------- responses ----------

const WRONG_WORDS = ['primary', 'foreign', 'index', 'schema', 'heuristic', 'agent', 'entropy', 'commit', 'tuple', 'utility'];

/** Final pass A4: an interactive task's responses, right / part-right / wrong, built from its stored key. */
async function taskOptions(q) {
  const key = parseJson(q.correct);
  const pres = parseJson(q.presentation);
  const kind = pres.task;
  const right = { task: kind, ...({ agent_run: { actions: key.actions }, search_order: { expand: key.expand, path: key.path }, normalise: { tables: key.tables }, sql_query: { sql: key.sql } })[kind] };
  const part = {
    agent_run: { ...right, actions: key.actions?.slice(0, Math.ceil((key.actions?.length ?? 0) / 2)) },
    search_order: { ...right, expand: key.expand?.slice(0, 2), path: [] },
    normalise: { ...right, tables: key.tables ? [key.tables[0], [...new Set(key.tables.slice(1).flat())]] : [] },
    sql_query: null,
  }[kind];
  const wrong = wrongAttempt(q);
  const out = [];
  for (const response of [right, part, wrong].filter(Boolean)) out.push({ question_id: q.id, response, ...(await gradeTask(pres, key, response)) });
  return out;
}

/** Responses in the client's shape for one question: right, wrong, and part-right where the qtype allows it. */
async function responseOptions(q) {
  if (q.qtype === 'task') return taskOptions(q);
  const correct = parseJson(q.correct);
  const keys = (parseJson(q.options) ?? []).map((o) => o.key);
  const swapped = (list) => {
    const out = [...list];
    [out[0], out[1]] = [out[1], out[0]];
    return out;
  };
  let responses;
  switch (q.qtype) {
    case 'mcq':
      responses = [correct, pick(keys.filter((k) => k !== correct))];
      break;
    case 'multi': {
      const others = keys.filter((k) => !correct.includes(k));
      responses = [[...correct], correct.slice(1), others.length ? others : ['Z']];
      break;
    }
    case 'ordering':
      responses = [[...correct], swapped(correct), [...correct].reverse()];
      break;
    case 'fill_blank':
      responses = [pick(correct), pick(WRONG_WORDS.filter((w) => !correct.some((c) => norm(c) === w)))];
      break;
    case 'numeric': {
      const value = Number(correct.value);
      responses = [onSlider(q.presentation, value), value + Math.abs(Number(correct.tolerance ?? 0)) + Math.max(1, Math.abs(value) * 0.3)];
      break;
    }
    case 'code_output':
      responses = [correct, 'Error'];
      break;
    default:
      throw new Error(`Unknown qtype ${q.qtype}`);
  }
  // The last one is the wrong answer: on a visual question a row or slider position that is really there.
  responses[responses.length - 1] = wrongAttempt(q) ?? responses.at(-1);
  return responses.map((response) => ({ question_id: q.id, response, ...gradeAnswer(q.qtype, correct, response) }));
}

/** Exactly `right` questions fully right, with the rest (part-right where possible) closest to `target`%. */
async function closestAnswers(questions, target, rightOf5) {
  const options = await Promise.all(questions.map(responseOptions));
  // The plan counts right answers out of 5; a task test has fewer items, so scale and clamp.
  const right = Math.max(0, Math.min(options.length, Math.round((rightOf5 * options.length) / 5)));
  let best = null;
  const walk = (i, chosen, sum, hits) => {
    if (i === options.length) {
      const gap = Math.abs((100 * sum) / options.length - target);
      if (hits === right && (!best || gap < best.gap)) best = { gap, chosen };
      return;
    }
    for (const o of options[i]) walk(i + 1, [...chosen, o], sum + o.partial_score, hits + (o.is_correct ? 1 : 0));
  };
  walk(0, [], 0, 0);
  return best.chosen;
}

/** Exactly `count` right, the rest wrong (the evaluation only has to be a mixed diagnostic). */
async function fixedAnswers(questions, countFor) {
  const given = new Map();
  const out = [];
  for (const q of questions) {
    const n = given.get(q.topic_id) ?? 0;
    given.set(q.topic_id, n + 1);
    const opts = await responseOptions(q);
    out.push(n < countFor(q.topic_id) ? opts[0] : opts[opts.length - 1]);
  }
  return out;
}

/** Seconds on a question: slower when wrong, an occasional quick answer either way (the KT rapid-response term). */
function secondsFor(q, isCorrect) {
  const base = { easy: 25, medium: 40, hard: 60 }[q.difficulty];
  if (rand() < (isCorrect ? 0.12 : 0.22)) return 4 + Math.floor(rand() * 6);
  return Math.round(base * (isCorrect ? 1 : 1.5) * (0.7 + rand() * 0.8));
}

// ---------- rewards, replayed on the planned dates ----------

const PASS_PCT = 50; // rewardService's quest pass mark
const dayKey = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const daysBetween = (a, b) => Math.round((new Date(`${b}T00:00:00`) - new Date(`${a}T00:00:00`)) / 86400000);

/** awardForAttempt's rules at time `when`. */
function award(r, { kind, overallPct, topics, when }) {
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
    first_strong: r.strong >= 1,
    three_strong: r.strong >= 3,
    perfect_score: kind === 'topic' && overallPct >= 100,
    streak_3: r.streak >= 3,
  };
  for (const b of BADGES) if (met[b.key] && !r.badges.has(b.key)) r.badges.set(b.key, when);

  const metrics = {
    topic_tests: r.topicTests, topic_passes: r.passes, perfect_tests: r.perfect,
    strong_topics: r.strong, longest_streak: r.longest,
  };
  for (const q of QUESTS) {
    if (metrics[q.metric] < q.target || r.quests.has(q.key)) continue;
    r.quests.set(q.key, when);
    r.totalXp += q.xp;
    if (q.badge && !r.badges.has(q.badge)) r.badges.set(q.badge, when);
  }
}

// ---------- one attempt ----------

/** Insert, serve, answer, grade and score one attempt, the way startAttempt + submitAttempt would, at a past time. */
async function runAttempt(conn, ctx, { kind, topicId = null, startedAt, chooseAnswers }) {
  const { userId, rewards } = ctx;
  const [ins] = await conn.execute(
    `INSERT INTO assessment_attempts (user_id, kind, topic_id, status, started_at) VALUES (?, ?, ?, 'in_progress', ?)`,
    [userId, kind, topicId, startedAt]
  );
  const attemptId = ins.insertId;
  const questions = kind === 'evaluation'
    ? await buildEvaluationBlueprint(userId, attemptId, conn)
    : await buildTopicTestBlueprint(topicId, attemptId, conn, 'visual'); // topic tests are interactive tasks only
  await conn.execute(
    'UPDATE assessment_attempts SET total_questions = ?, served_question_ids = ? WHERE id = ?',
    [questions.length, JSON.stringify(questions.map((q) => q.id)), attemptId]
  );

  const chosen = await chooseAnswers(questions);
  // The app would refuse an evaluation with too few real attempts; never seed one it would refuse.
  const real = chosen.filter((a, i) => meaningfulAnswer(questions[i], a.response)).length;
  if (kind === 'evaluation' && real < neededAnswers(questions.length)) throw new Error(`Only ${real} of ${questions.length} evaluation answers are real attempts, ${neededAnswers(questions.length)} are needed`);
  const answeredAt = new Map();
  let elapsed = 0;
  const answers = chosen.map((a, i) => {
    const seconds = secondsFor(questions[i], a.is_correct);
    elapsed += seconds;
    answeredAt.set(a.question_id, addSeconds(startedAt, elapsed));
    return { question_id: a.question_id, response: a.response, time_taken: seconds };
  });
  const completedAt = addSeconds(startedAt, elapsed + 15);

  const graded = await gradeAttempt(attemptId, answers, conn);
  for (const [questionId, at] of answeredAt) {
    await conn.execute('UPDATE assessment_answers SET answered_at = ? WHERE attempt_id = ? AND question_id = ?', [at, attemptId, questionId]);
  }
  await conn.execute(
    `UPDATE assessment_attempts SET status = 'completed', correct_count = ?, score_pct = ?, completed_at = ?, time_taken = ?
     WHERE id = ?`,
    [graded.correctCount, graded.overallPct, completedAt, Math.round((completedAt - startedAt) / 1000), attemptId]
  );

  const topics = [];
  for (const t of graded.topics) {
    const scores = kind === 'evaluation' ? { evaluationScore: t.score } : { topicTestScore: t.score };
    const m = await recomputeMastery(userId, t.topic_id, { ...scores, attemptId }, conn);
    if (m.state === 'strong') rewards.strong++;
    topics.push({ ...t, skipped: false, state: m.state, mastery_score: m.mastery_score, prev_best_topic_test_score: m.prev_best_topic_test_score });
  }
  award(rewards, { kind, overallPct: graded.overallPct, topics, when: completedAt });
  return completedAt;
}

/** A study session ending in a resource completion, as resourceService.markComplete records it. */
async function study(conn, { userId, resourcesByTopic }, topicId, startedAt, minutes, complete) {
  const duration = minutes * 60;
  const endedAt = addSeconds(startedAt, duration);
  await conn.execute(
    'INSERT INTO learning_sessions (user_id, topic_id, started_at, ended_at, duration) VALUES (?, ?, ?, ?, ?)',
    [userId, topicId, startedAt, endedAt, duration]
  );
  const resources = resourcesByTopic.get(topicId) ?? [];
  if (complete && resources.length) {
    await conn.execute('INSERT IGNORE INTO resource_completions (user_id, resource_id, completed_at) VALUES (?, ?, ?)', [userId, resources[0], endedAt]);
    await conn.execute(
      `INSERT INTO learning_progress (user_id, topic_id, resources_completed, completion_percentage, last_accessed, updated_at)
       VALUES (?, ?, 1, ?, ?, ?)
       ON DUPLICATE KEY UPDATE resources_completed = VALUES(resources_completed),
         completion_percentage = VALUES(completion_percentage), last_accessed = VALUES(last_accessed), updated_at = VALUES(updated_at)`,
      [userId, topicId, 100 / resources.length, endedAt, endedAt]
    );
  }
  return endedAt;
}

// ---------- main ----------

async function seed(conn) {
  const [topicRows] = await conn.query(
    `SELECT t.id, t.name FROM topics t JOIN subjects s ON s.id = t.subject_id WHERE s.branch = ? AND s.semester = ?`,
    [BRANCH, SEMESTER]
  );
  const topicId = new Map(topicRows.map((t) => [t.name, t.id]));
  for (const [name] of PLAN) if (!topicId.has(name)) throw new Error(`No ${BRANCH} sem ${SEMESTER} topic named "${name}"`);
  const [resources] = await conn.query('SELECT id, topic_id FROM learning_resources WHERE topic_id IN (?) ORDER BY id', [[...topicId.values()]]);
  const resourcesByTopic = new Map();
  for (const r of resources) resourcesByTopic.set(r.topic_id, [...(resourcesByTopic.get(r.topic_id) ?? []), r.id]);

  const joinedAt = timeOn(JOINED_DAYS_AGO, 10, 12);
  const passwordHash = await bcrypt.hash(PASSWORD, 12);
  const [u] = await conn.execute(
    `INSERT INTO users (name, first_name, last_name, email, password_hash, role, is_synthetic, age, usn, branch, semester,
                        onboarding_completed, created_at, updated_at)
     VALUES ('Demo Student', 'Demo', 'Student', ?, ?, 'STUDENT', FALSE, 20, ?, ?, ?, 1, ?, ?)`,
    [EMAIL, passwordHash, USN, BRANCH, SEMESTER, joinedAt, joinedAt]
  );
  const userId = u.insertId;
  await conn.execute('INSERT INTO student_profiles (user_id, created_at, updated_at) VALUES (?, ?, ?)', [userId, joinedAt, joinedAt]);

  const rewards = {
    totalXp: 0, streak: 0, longest: 0, lastDate: null, firstAt: null, lastAt: null, strong: 0,
    evaluations: 0, topicTests: 0, passes: 0, perfect: 0, badges: new Map(), quests: new Map(),
  };
  const ctx = { userId, rewards, resourcesByTopic };

  const evalRight = new Map(PLAN.map(([name, , , right]) => [topicId.get(name), right]));
  await runAttempt(conn, ctx, {
    kind: 'evaluation',
    startedAt: addSeconds(joinedAt, 600),
    chooseAnswers: (questions) => fixedAnswers(questions, (id) => evalRight.get(id)),
  });

  // Two topics can share a day: the first starts in the morning, the second after lunch. Rewards replay in this order.
  const byDay = new Map();
  for (const [name, target, right, , daysAgo, sessions] of PLAN) {
    const hour = byDay.has(daysAgo) ? 15 : 9;
    byDay.set(daysAgo, true);
    const id = topicId.get(name);
    const start = timeOn(daysAgo, hour, 5 + Math.floor(rand() * 40));
    // Final pass A4: only the four built topics have a topic test until after the demo; the rest are studied only.
    const [[hasTest]] = await conn.query("SELECT COUNT(*) AS n FROM assessment_questions WHERE topic_id = ? AND is_active = 1 AND is_evaluation = 0 AND qtype = 'task' AND task_verified = 1", [id]);
    let clock = Number(hasTest.n) ? addSeconds(await runAttempt(conn, ctx, {
      kind: 'topic', topicId: id, startedAt: start, chooseAnswers: (questions) => closestAnswers(questions, target, right),
    }), 300) : start;
    // Revision after seeing the result. Sessions shorten as the student drifts off.
    for (let k = 0; k < sessions; k++) {
      const minutes = Math.max(6, Math.round(daysAgo * 1.8 + rand() * 8));
      clock = addSeconds(await study(conn, ctx, id, clock, minutes, k === 0), 240);
    }
  }
  const [lastName, lastDaysAgo, lastMinutes] = LAST_STUDY;
  await study(conn, ctx, topicId.get(lastName), timeOn(lastDaysAgo, 18, 20), lastMinutes, false);

  // topic_mastery timestamps follow the attempts, not the run time.
  await conn.execute(
    `UPDATE topic_mastery tm
     JOIN (SELECT a.topic_id, MIN(at.completed_at) AS first_at, MAX(at.completed_at) AS last_at
           FROM assessment_answers a JOIN assessment_attempts at ON at.id = a.attempt_id
           WHERE at.user_id = ? AND at.status = 'completed' GROUP BY a.topic_id) x ON x.topic_id = tm.topic_id
     SET tm.created_at = x.first_at, tm.updated_at = x.last_at
     WHERE tm.user_id = ?`,
    [userId, userId]
  );
  await conn.execute(
    `INSERT INTO user_rewards (user_id, total_xp, current_streak, longest_streak, last_active_date, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
    [userId, rewards.totalXp, rewards.streak, rewards.longest, rewards.lastDate, rewards.firstAt, rewards.lastAt]
  );
  for (const [key, at] of rewards.badges) await conn.execute('INSERT INTO user_badges (user_id, badge_key, earned_at) VALUES (?, ?, ?)', [userId, key, at]);
  for (const [key, at] of rewards.quests) await conn.execute('INSERT INTO user_quests (user_id, quest_key, completed_at) VALUES (?, ?, ?)', [userId, key, at]);
  return { userId, rewards };
}

async function main() {
  const [existing] = await pool.query('SELECT id, email, usn FROM users WHERE email = ? OR usn = ?', [EMAIL, USN]);
  if (existing.length) {
    const mine = existing.length === 1 && existing[0].email === EMAIL && existing[0].usn === USN;
    if (!RESET || !mine) {
      console.error(`Refusing: ${JSON.stringify(existing)} already exists.${mine ? ' Re-run with --reset to rebuild it.' : ''}`);
      process.exit(1);
    }
    // Every FK into users must cascade, or the delete would be blocked or leave rows behind.
    const [blocking] = await pool.query(
      `SELECT TABLE_NAME FROM information_schema.REFERENTIAL_CONSTRAINTS
       WHERE CONSTRAINT_SCHEMA = DATABASE() AND REFERENCED_TABLE_NAME = 'users' AND DELETE_RULE <> 'CASCADE'`
    );
    if (blocking.length) throw new Error(`These FKs into users do not cascade: ${JSON.stringify(blocking)}`);
    // decision 5: the saved knowledge state and device-lock log have no FK, so they go explicitly
    await (await import('../src/services/userCleanup.js')).deleteUserSideRows(pool, [existing[0].id]);
    await pool.execute('DELETE FROM users WHERE id = ? AND email = ? AND usn = ?', [existing[0].id, EMAIL, USN]);
    console.log(`reset: removed demo user ${existing[0].id}`);
  }

  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const { userId, rewards: r } = await seed(conn);
    await conn.commit();
    console.log(`demo student id ${userId}: ${r.topicTests} topic tests, ${r.totalXp} XP, longest streak ${r.longest}, `
      + `badges ${[...r.badges.keys()].join(',')}, quests ${[...r.quests.keys()].join(',')}`);
  } catch (err) {
    await conn.rollback();
    throw err;
  } finally {
    conn.release();
  }
}

try {
  await main();
} finally {
  await pool.end();
}
