import pool from '../config/database.js';
import { evaluationStartsOf, startFrom } from './evaluationStarts.js';
import { eligibleTopics } from './roadmapService.js';
import { withTransaction } from '../utils/transaction.js';
import { ApiError } from '../utils/ApiError.js';
import { secondsDown } from '../utils/time.js';
import { gradeAnswer, percentOf, reportFullMarksWrong, roundMarks } from './grading.js';
import { gradeTask, taskAnswered } from '../tasks/index.js';
import { SQL_HAND_IN_MS, isSqlUnavailable, sqlUnavailable } from '../tasks/sqlRunner.js';
import { responseProblem } from '../tasks/logic/limits.js';
import { meaningfulAnswer, neededAnswers as neededFor, EVAL_MIN_ANSWERED as EVAL_MIN } from '../tasks/logic/meaningful.js';
import { UNSURE, itemKind } from '../tasks/logic/selfReport.js';
import { qualifies } from './beginnerAccess.js';
import { awardForAttempt } from './rewardService.js';
import { markEvaluationCleared } from './evaluationGate.js';
import { duringHandIn } from './ktRequests.js';

/**
 * Evaluation tests, end-of-topic tests and topic mastery
 * (assessment_attempts / assessment_answers / topic_mastery).
 */

const EVAL_PER_TOPIC = 2;
const EVAL_MAX_QUESTIONS = 24;
const TOPIC_TEST_QUESTIONS = 5;

// Mastery thresholds (0-100). Also used to band the evaluation diagnostic.
const WEAK_BELOW = 50;
const STRONG_FROM = 80;

const parseJson = (v) => (v === null || v === undefined ? null : typeof v === 'string' ? JSON.parse(v) : v);
const round2 = (n) => Math.round(n * 100) / 100;

// Same rule as the client's isAnswered: blank strings / empty arrays count as skipped.
function isAnswered(v) {
  if (v === null || v === undefined) return false;
  if (typeof v === 'string') return v.trim() !== '';
  if (Array.isArray(v)) return v.length > 0;
  // logic-fixes 2.1: an interactive task counts as answered only after a real action on it.
  if (typeof v === 'object' && 'task' in v) return taskAnswered(v);
  if (typeof v === 'object' && 'value' in v) return isAnswered(v.value);
  return true;
}

// ---------- deterministic selection ----------

// mulberry32: small seeded PRNG so an attempt's question choice is reproducible.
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

function shuffled(items, rand) {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

/**
 * Order one topic's questions so the first k are as varied as possible:
 * each pick prefers a qtype not yet used (so no 2nd mcq while a non-mcq remains),
 * then a difficulty not yet used. Ties fall back to the seeded shuffle order.
 */
function rankTopicQuestions(questions, rand) {
  const pool = shuffled(questions, rand);
  const picked = [];
  const types = new Set();
  const difficulties = new Set();
  while (pool.length) {
    let best = 0;
    let bestScore = -1;
    pool.forEach((q, i) => {
      const score = (types.has(q.qtype) ? 0 : 2) + (difficulties.has(q.difficulty) ? 0 : 1);
      if (score > bestScore) { best = i; bestScore = score; }
    });
    const [q] = pool.splice(best, 1);
    picked.push(q);
    types.add(q.qtype);
    difficulties.add(q.difficulty);
  }
  return picked;
}

/**
 * Pick up to perTopic questions from each topic, capped at max overall.
 * Round-robin (every topic's 1st pick before any 2nd) so the cap trims depth, not coverage.
 * Result keeps topic order, then pick order within a topic.
 */
function selectQuestions(topics, questionsByTopic, { perTopic, max, seed }) {
  const rand = seededRandom(seed);
  const ranked = new Map(topics.map((t) => [t.id, rankTopicQuestions(questionsByTopic.get(t.id) ?? [], rand)]));
  const chosen = new Map(topics.map((t) => [t.id, []]));
  let total = 0;
  for (let round = 0; round < perTopic && total < max; round++) {
    for (const t of topics) {
      const q = ranked.get(t.id)[round];
      if (q && total < max) { chosen.get(t.id).push(q); total++; }
    }
  }
  return topics.flatMap((t) => chosen.get(t.id));
}

// ---------- question loading / serving ----------

// Most visual items a visual test serves (they're authored one per chapter, so this is all of them).
const VISUAL_TEST_MAX = 10;

// isEvaluation picks the pool: the evaluation and topic tests never share questions.
// logic-fixes: the API serves no text question any more. A topic test is verified interactive tasks only
// ('visual'); the evaluation is those tasks plus the older scene questions still active (drawn on a visual).
// 'standard' (text questions) is only for the data seeding scripts, never reached from a route.
async function loadActiveQuestions(conn, topicIds, isEvaluation, testPool = 'visual') {
  if (!topicIds.length) return [];
  const interactiveOnly = isEvaluation
    ? "AND q.presentation IS NOT NULL AND (q.qtype <> 'task' OR q.task_verified = 1)"
    : testPool === 'standard' ? 'AND q.presentation IS NULL' : "AND q.qtype = 'task' AND q.task_verified = 1";
  const [rows] = await conn.query(
    `SELECT q.id, q.topic_id, q.difficulty, q.qtype, q.prompt, q.options, q.presentation, q.correct, q.explanation,
            t.name AS topic_name, t.order_index, s.id AS subject_id, s.name AS subject_name
     FROM assessment_questions q
     JOIN topics t ON t.id = q.topic_id
     JOIN subjects s ON s.id = t.subject_id
     WHERE q.is_active = 1 AND q.is_evaluation = ? AND q.topic_id IN (?)
       ${interactiveOnly}
     ORDER BY q.id`,
    [isEvaluation ? 1 : 0, topicIds]
  );
  return rows;
}

/**
 * Question as sent to the learner: no correct / explanation. Ordering options are shuffled
 * (seeded by attempt) because their stored order is usually the answer. A visual question also
 * carries its presentation (the scene spec; the loader rejects one that holds an answer).
 */
function toPublicQuestion(q, attemptId, position) {
  const presentation = parseJson(q.presentation ?? null);
  let options = parseJson(q.options);
  if (q.qtype === 'ordering' && options) {
    const rand = seededRandom(attemptId * 1000 + q.id);
    const original = options.map((o) => o.key).join();
    for (let i = 0; i < 5 && options.map((o) => o.key).join() === original; i++) options = shuffled(options, rand);
  }
  return {
    position,
    question_id: q.id,
    topic_id: q.topic_id,
    topic_name: q.topic_name,
    subject_name: q.subject_name,
    difficulty: q.difficulty,
    qtype: q.qtype,
    prompt: q.prompt,
    options,
    ...(presentation ? { presentation } : {}),
  };
}

async function servedQuestions(conn, attempt) {
  const ids = parseJson(attempt.served_question_ids) ?? [];
  if (!ids.length) return [];
  const [rows] = await conn.query(
    `SELECT q.id, q.topic_id, q.difficulty, q.qtype, q.prompt, q.options, q.presentation, q.correct, q.explanation,
            t.name AS topic_name, s.id AS subject_id, s.name AS subject_name
     FROM assessment_questions q
     JOIN topics t ON t.id = q.topic_id
     JOIN subjects s ON s.id = t.subject_id
     WHERE q.id IN (?)`,
    [ids]
  );
  const byId = new Map(rows.map((r) => [r.id, r]));
  return ids.map((id) => byId.get(id)).filter(Boolean);
}

/**
 * Phase 13 C: monitored tests (the evaluation and topic visual tests) are timed so the admin's live
 * view can show time left and add time. Plain topic tests stay untimed.
 */
export const TEST_TIME_LIMITS = Object.freeze({ evaluation: 30 * 60, visual: 15 * 60 });
// class-tests: a teacher-hosted class test is always monitored; its time limit runs to the end of
// the class test's window (set when the student joins).
export const isMonitoredTest = (kind, testPool) => kind === 'evaluation' || kind === 'class_test' || (kind === 'topic' && testPool === 'visual');
const timeLimitFor = (kind, testPool) => (kind === 'evaluation' ? TEST_TIME_LIMITS.evaluation
  : isMonitoredTest(kind, testPool) ? TEST_TIME_LIMITS.visual : null);

/**
 * A test that is opened again: the student's own answers the server holds (question id and response, nothing about
 * right or wrong). The page fills in what this device has no draft of: another phone, or emptied storage.
 * written_by, for every question anything was saved of, also one that was emptied: the name of the page that did it last (takeOver).
 */
async function resumedPayload(conn, attempt) {
  const questions = await servedQuestions(conn, attempt);
  const served = new Set(questions.map((q) => q.id));
  const [rows] = await conn.execute('SELECT question_id, response, self_report, page FROM test_live_answers WHERE attempt_id = ? ORDER BY question_index, question_id', [attempt.id]);
  const saved = rows.map((r) => (r.self_report === UNSURE ? { question_id: Number(r.question_id), response: null, self_report: UNSURE }
    : { question_id: Number(r.question_id), response: parseJson(r.response) }))
    .filter((r) => served.has(r.question_id) && (r.self_report || (isAnswered(r.response) && !responseProblem(r.response))));
  return { ...attemptPayload(attempt, questions, true), saved_answers: saved, written_by: Object.fromEntries(rows.map((r) => [r.question_id, r.page ?? null])) };
}

/** A 409 with a name the page can act on. */
export const testMoved = () => Object.assign(ApiError.conflict('This test is open in another window or on another device.'), { code: 'TEST_MOVED' });
const testFinished = () => Object.assign(ApiError.conflict('This test has already been handed in.'), { code: 'TEST_FINISHED' });

/**
 * One page at a time works on a running test: the last one that opened it. Every opening has its own name (`page`), and
 * what an older one sends is refused (liveTestService), so a page that was left open can never undo newer work.
 * current_pages: whose answers, as that browser keeps them, are not out of date: the page that saved something last, and
 * every opening since. drafts are the names on what this browser keeps. When one of them is current, nobody else saved
 * anything since: the page is told so (draft_page) and keeps all of its draft. Otherwise the test went on somewhere else
 * (overtaken): what is saved here counts, and its draft only adds to it where nobody else saved that question since (written_by). When this reply is lost, the next opening is
 * told the same.
 * A client that gives no name (before this): both are empty, and the test takes answers from everybody, as it did.
 * The numbers of its messages are the page's own (liveTestService.messageNo): a new page begins from nothing. The same page
 * again keeps them.
 */
async function takeOver(conn, attempt, { page = null, drafts = [] } = {}) {
  const current = page && attempt.current_pages ? attempt.current_pages.split(',') : [];
  const draft = (drafts ?? []).find((d) => current.includes(d)) ?? null;
  const next = page ? [...current.slice(0, 1), ...current.slice(1).slice(2 - MAX_CURRENT), page].join(',') : null;
  const samePage = (attempt.active_page ?? null) === page;
  await conn.execute(`UPDATE assessment_attempts SET active_page = ?, current_pages = ?${samePage ? '' : ', hand_in_no = NULL'} WHERE id = ?`, [page, next, attempt.id]);
  if (attempt.active_page && !samePage) await conn.execute('UPDATE test_live_answers SET answer_no = NULL, updated_at = updated_at WHERE attempt_id = ? AND answer_no IS NOT NULL', [attempt.id]);
  return page ? { page, draft_page: draft, overtaken: current.length > 0 && !draft } : {};
}
const MAX_CURRENT = 12; // names of at most 20 characters, in a column of 255

function attemptPayload(attempt, questions, resumed) {
  const limit = attempt.time_limit_seconds == null ? null : Number(attempt.time_limit_seconds) + Number(attempt.extra_seconds ?? 0);
  return {
    monitored: isMonitoredTest(attempt.kind, attempt.test_pool ?? 'standard'),
    time_limit_seconds: limit,
    attempt_id: attempt.id,
    kind: attempt.kind,
    test_pool: attempt.test_pool ?? 'standard',
    topic_id: attempt.topic_id,
    status: attempt.status,
    resumed,
    started_at: attempt.started_at,
    // logic-fixes 3.5: the test timer runs on the server's clock, not the phone's.
    server_time: new Date(),
    total_questions: questions.length,
    questions: questions.map((q, i) => toPublicQuestion(q, attempt.id, i)),
  };
}

// ---------- 1. evaluation blueprint ----------

/**
 * Topics in the user's branch + semester that have at least one active evaluation-pool question,
 * plus those questions. Throws if the profile or the content isn't there.
 */
async function evaluationPool(conn, userId) {
  const [[user]] = await conn.execute('SELECT branch, semester FROM users WHERE id = ?', [userId]);
  if (!user) throw ApiError.notFound('User not found');
  if (!user.branch || !user.semester) {
    throw ApiError.badRequest('Set your branch and semester in your profile before taking the evaluation test');
  }
  const [topics] = await conn.execute(
    `SELECT t.id, t.name, t.order_index, s.name AS subject_name
     FROM topics t
     JOIN subjects s ON s.id = t.subject_id
     WHERE s.branch = ? AND s.semester = ?
       AND EXISTS (SELECT 1 FROM assessment_questions q WHERE q.topic_id = t.id AND q.is_active = 1 AND q.is_evaluation = 1 AND q.presentation IS NOT NULL
                     AND (q.qtype <> 'task' OR q.task_verified = 1))
     ORDER BY s.name, t.order_index, t.id`,
    [user.branch, user.semester]
  );
  if (!topics.length) {
    throw ApiError.notFound(`No evaluation content for ${user.branch} semester ${user.semester} yet`);
  }
  const questions = await loadActiveQuestions(conn, topics.map((t) => t.id), true);
  const byTopic = new Map();
  for (const q of questions) byTopic.set(q.topic_id, [...(byTopic.get(q.topic_id) ?? []), q]);
  return { user, topics, byTopic };
}

/**
 * Choose the evaluation questions for a user: up to 2 per topic in their branch/semester,
 * max 24, varied qtype/difficulty, deterministic for a given seed (the attempt id).
 * Phase 13 B: a topic with scene questions in the evaluation pool gets one of them first (drawn like
 * its lessons), then a text question; topics without one get text questions as before.
 */
export async function buildEvaluationBlueprint(userId, seed = userId, conn = pool) {
  const { topics, byTopic } = await evaluationPool(conn, userId);
  const rand = seededRandom(seed);
  const ordered = new Map(topics.map((t) => {
    const qs = byTopic.get(t.id) ?? [];
    const scene = rankTopicQuestions(qs.filter((q) => q.presentation), rand);
    const text = rankTopicQuestions(qs.filter((q) => !q.presentation), rand);
    return [t.id, [...scene.slice(0, 1), ...text, ...scene.slice(1)]];
  }));
  // Already ordered per topic, so selectQuestions' round-robin keeps that order (identity ranking).
  const chosen = new Map(topics.map((t) => [t.id, []]));
  let total = 0;
  for (let round = 0; round < EVAL_PER_TOPIC && total < EVAL_MAX_QUESTIONS; round++) {
    for (const t of topics) {
      const q = ordered.get(t.id)[round];
      if (q && total < EVAL_MAX_QUESTIONS) { chosen.get(t.id).push(q); total++; }
    }
  }
  return topics.flatMap((t) => chosen.get(t.id));
}

export async function buildTopicTestBlueprint(topicId, seed, conn = pool, testPool = 'standard') {
  const questions = await loadActiveQuestions(conn, [topicId], false, testPool);
  if (!questions.length) throw ApiError.notFound('This topic has no interactive test yet');
  if (testPool === 'visual') return questions.slice(0, VISUAL_TEST_MAX);
  return selectQuestions([{ id: topicId }], new Map([[topicId, questions]]), {
    perTopic: TOPIC_TEST_QUESTIONS, max: TOPIC_TEST_QUESTIONS, seed,
  });
}

/**
 * Start (or resume) an attempt. An in-progress attempt of the same kind/topic is returned as-is,
 * so a refresh doesn't reshuffle. New attempts are inserted first so the attempt id seeds selection.
 */
async function startAttempt(userId, kind, topicId = null, testPool = 'standard', opening = {}) {
  // A topic test is always the interactive ('visual') one; the evaluation is always stored as 'standard'.
  const poolName = kind === 'topic' ? 'visual' : 'standard';
  return withTransaction(async (conn) => {
    // One start at a time per student. Locking only the (not yet existing) attempt let two tabs opened
    // together deadlock, and one of them showed an error page.
    await conn.execute('SELECT id FROM users WHERE id = ? FOR UPDATE', [userId]);
    const [[existing]] = await conn.execute(
      `SELECT * FROM assessment_attempts
       WHERE user_id = ? AND kind = ? AND status = 'in_progress' AND topic_id <=> ? AND test_pool = ?
       ORDER BY id DESC LIMIT 1 FOR UPDATE`,
      [userId, kind, topicId, poolName]
    );
    // "Continue here" and "Resume": that test, never a new one because it was handed in somewhere else since.
    if (opening.attemptId && Number(existing?.id) !== Number(opening.attemptId)) throw testFinished();
    if (existing) {
      const resumed = { ...await resumedPayload(conn, existing), ...await takeOver(conn, existing, opening) };
      if (kind !== 'evaluation' || resumed.questions.length) return resumed;
      // Every question of this evaluation was removed since: it can never be done, so it ends here and a new one starts.
      await conn.execute(
        `UPDATE assessment_attempts SET status = 'abandoned', ended_reason = 'not_accepted', correct_count = 0, total_questions = 0, score_pct = 0,
           completed_at = NOW(), time_taken = TIMESTAMPDIFF(SECOND, started_at, NOW()) WHERE id = ?`, [existing.id]);
      await conn.execute('DELETE FROM test_live_answers WHERE attempt_id = ?', [existing.id]);
    }

    if (kind === 'topic') {
      const [[topic]] = await conn.execute('SELECT id FROM topics WHERE id = ?', [topicId]);
      if (!topic) throw ApiError.notFound('Topic not found');
    } else {
      await evaluationPool(conn, userId); // fail fast on missing profile/content before inserting
    }

    const [ins] = await conn.execute(
      `INSERT INTO assessment_attempts (user_id, kind, test_pool, topic_id, status, time_limit_seconds) VALUES (?, ?, ?, ?, 'in_progress', ?)`,
      [userId, kind, poolName, topicId, timeLimitFor(kind, poolName)]
    );
    const attemptId = ins.insertId;
    const questions = kind === 'evaluation'
      ? await buildEvaluationBlueprint(userId, attemptId, conn)
      : await buildTopicTestBlueprint(topicId, attemptId, conn, poolName);
    await conn.execute(
      'UPDATE assessment_attempts SET total_questions = ?, served_question_ids = ? WHERE id = ?',
      [questions.length, JSON.stringify(questions.map((q) => q.id)), attemptId]
    );
    const [[attempt]] = await conn.execute('SELECT * FROM assessment_attempts WHERE id = ?', [attemptId]);
    return { ...attemptPayload(attempt, questions, false), ...await takeOver(conn, attempt, opening) };
  });
}

/** opening: { page, drafts, attemptId }, see takeOver. */
export const startEvaluation = (userId, opening) => startAttempt(userId, 'evaluation', null, 'standard', opening);

/**
 * class-tests: join a class test. One attempt per student per class test (unique index): an
 * in-progress one is resumed, a finished one is refused. The questions are the class test's own
 * list, in the teacher's order; the time limit runs to the end of the class test's window.
 * The caller has already checked the audience and that the window is open.
 */
/** The verified interactive tasks of a class test's topics. */
export async function verifiedTasks(conn, topicIds) {
  if (!topicIds.length) return [];
  const [rows] = await conn.query(
    `SELECT q.id, q.topic_id FROM assessment_questions q
      WHERE q.qtype = 'task' AND q.is_active = 1 AND q.is_evaluation = 0 AND q.task_verified = 1 AND q.topic_id IN (?) ORDER BY q.id`, [topicIds]);
  return rows;
}

/** A student's own draw: round-robin over the chosen topics (each shuffled), then the whole set shuffled. Deterministic per student + test. */
async function drawClassTestTasks(conn, classTest, userId) {
  const topicIds = (parseJson(classTest.topic_ids) ?? []).map(Number);
  const all = await verifiedTasks(conn, topicIds);
  const rand = seededRandom(userId * 100003 + classTest.id);
  const byTopic = topicIds.map((t) => shuffled(all.filter((q) => q.topic_id === t), rand)).filter((l) => l.length);
  const picked = [];
  for (let round = 0; picked.length < classTest.task_count && byTopic.some((l) => l[round]); round++) {
    for (const l of shuffled(byTopic, rand)) if (l[round] && picked.length < classTest.task_count) picked.push(l[round].id);
  }
  if (!picked.length) throw ApiError.notFound('This class test has no tasks');
  return shuffled(picked, rand);
}

export async function startClassTestAttempt(userId, classTest, windowEndsAt, opening = {}) {
  return withTransaction(async (conn) => {
    const [[existing]] = await conn.execute(
      'SELECT * FROM assessment_attempts WHERE class_test_id = ? AND user_id = ? FOR UPDATE', [classTest.id, userId]);
    if (existing) {
      if (existing.status !== 'in_progress') throw ApiError.conflict('You have already taken this class test');
      return { ...await resumedPayload(conn, existing), ...await takeOver(conn, existing, opening) };
    }
    // logic-fixes 1.6: a new class test names topics + a number of tasks; each student gets their own
    // draw from the verified task bank, in their own order. (A class test made before that still lists its questions.)
    let served;
    if (classTest.task_count) {
      served = await drawClassTestTasks(conn, classTest, userId);
    } else {
      const ids = parseJson(classTest.question_ids) ?? [];
      const [rows] = ids.length ? await conn.query('SELECT id FROM assessment_questions WHERE id IN (?) AND is_active = 1', [ids]) : [[]];
      const active = new Set(rows.map((r) => r.id));
      served = ids.filter((id) => active.has(id));
    }
    if (!served.length) throw ApiError.notFound('This class test has no questions');
    const limit = Math.max(60, Math.round((new Date(windowEndsAt).getTime() - Date.now()) / 1000));
    // A double tap on Join: the second insert hits the unique key, runs again and finds the first attempt.
    const [ins] = await conn.execute(
      `INSERT INTO assessment_attempts (user_id, kind, test_pool, class_test_id, status, time_limit_seconds, total_questions, served_question_ids)
       VALUES (?, 'class_test', 'standard', ?, 'in_progress', ?, ?, ?)`,
      [userId, classTest.id, limit, served.length, JSON.stringify(served)]);
    const [[attempt]] = await conn.execute('SELECT * FROM assessment_attempts WHERE id = ?', [ins.insertId]);
    const questions = await servedQuestions(conn, attempt);
    return { ...attemptPayload(attempt, questions, false), ...await takeOver(conn, attempt, opening) };
  }, { alsoRetry: ['ER_DUP_ENTRY'] });
}
export const startTopicTest = (userId, topicId, testPool = 'standard', opening = {}) => startAttempt(userId, 'topic', topicId, testPool, opening);

/**
 * How many active questions each topic-test pool holds, so the test page can open the visual test by
 * default when a topic has one ({ standard, visual }). Read-only: no attempt is created.
 */
export async function getTopicTestPools(topicId) {
  const [[topic]] = await pool.execute('SELECT id FROM topics WHERE id = ?', [topicId]);
  if (!topic) throw ApiError.notFound('Topic not found');
  const [[row]] = await pool.execute(
    `SELECT COUNT(*) AS visual FROM assessment_questions
     WHERE topic_id = ? AND is_active = 1 AND is_evaluation = 0 AND qtype = 'task' AND task_verified = 1`,
    [topicId]
  );
  return { standard: 0, visual: Number(row.visual) };
}

// ---------- 3. mastery (KT drop-in seam) ----------

const band = (score) => (score >= STRONG_FROM ? 'strong' : score >= WEAK_BELOW ? 'developing' : 'weak');

/**
 * Pure mastery model: best topic-test score (0-100 or null) in, { mastery_score, state } out.
 * Mastery is topic-test only; the evaluation is a diagnostic (evaluation_score) and never feeds it.
 * Swap this for a knowledge-tracing model later without touching the I/O around it.
 */
export function computeMastery({ bestTopicTestScore = null }) {
  if (bestTopicTestScore === null) return { mastery_score: 0, state: 'unassessed' };
  const mastery = round2(bestTopicTestScore);
  return { mastery_score: mastery, state: band(mastery) };
}

const num = (v) => (v === null || v === undefined ? null : Number(v));

/**
 * Fold a new evaluation diagnostic and/or topic-test score into topic_mastery and upsert the row.
 * Only topic tests move mastery_score/state; an evaluation score is stored as evaluation_score.
 */
export async function recomputeMastery(userId, topicId, { evaluationScore, topicTestScore, attemptId = null } = {}, conn = pool) {
  const [[row]] = await conn.execute(
    'SELECT * FROM topic_mastery WHERE user_id = ? AND topic_id = ? FOR UPDATE',
    [userId, topicId]
  );
  const evaluation = evaluationScore ?? num(row?.evaluation_score);
  const lastTopic = topicTestScore ?? num(row?.last_topic_test_score);
  const prevBest = num(row?.best_topic_test_score);
  const bestTopic = topicTestScore === undefined || topicTestScore === null
    ? prevBest
    : Math.max(prevBest ?? -Infinity, topicTestScore);
  const scored = evaluationScore != null || topicTestScore != null;

  const { mastery_score, state } = computeMastery({ bestTopicTestScore: bestTopic });
  const attemptsCount = (row?.attempts_count ?? 0) + (scored ? 1 : 0);

  await conn.execute(
    `INSERT INTO topic_mastery
       (user_id, topic_id, mastery_score, state, evaluation_score, best_topic_test_score,
        last_topic_test_score, attempts_count, last_attempt_id)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON DUPLICATE KEY UPDATE
       mastery_score = VALUES(mastery_score), state = VALUES(state),
       evaluation_score = VALUES(evaluation_score), best_topic_test_score = VALUES(best_topic_test_score),
       last_topic_test_score = VALUES(last_topic_test_score), attempts_count = VALUES(attempts_count),
       last_attempt_id = COALESCE(VALUES(last_attempt_id), last_attempt_id)`,
    [userId, topicId, mastery_score, state, evaluation, bestTopic, lastTopic, attemptsCount, attemptId ?? row?.last_attempt_id ?? null]
  );
  return { topic_id: topicId, mastery_score, state, evaluation_score: evaluation, best_topic_test_score: bestTopic, prev_best_topic_test_score: prevBest };
}

// ---------- 2. grading ----------

/** The answers of a hand-in that need their SQL run: one per question, by the same rule gradeAttempt uses. */
const runsSql = (attempt, q, response) => q.qtype === 'task' && response?.task === 'sql_query' && parseJson(q.presentation)?.task === 'sql_query'
  && (attempt.kind === 'evaluation' ? meaningfulAnswer(q, response) : isAnswered(response));

/**
 * Runs and grades the SQL answers of a hand-in, outside any transaction: starting an engine takes seconds on a
 * busy server, and no row may stay locked that long. Returns Map(question id -> { sql, graded }).
 * Only for the student's own running attempt: anything else gets no worker, and the transaction refuses it.
 * All of them are checked together (SQL_WORKERS limits the whole server): one after another, three expensive queries
 * could pass the deadline every time. Throws SQL_GRADING_UNAVAILABLE when an answer cannot be checked within
 * SQL_HAND_IN_MS: then nothing was saved. Either way it ends only when no worker of this hand-in is running.
 * before: results from an earlier round of the same hand-in; the same query is not run again.
 */
async function gradeSqlAnswers(userId, attemptId, answers, { db = pool, before = new Map() } = {}) {
  const checked = new Map(before);
  if (!answers.some((a) => a?.response?.task === 'sql_query')) return checked;
  const deadline = Date.now() + SQL_HAND_IN_MS;
  const [[attempt]] = await db.execute('SELECT id, user_id, kind, status, served_question_ids FROM assessment_attempts WHERE id = ?', [attemptId]);
  if (!attempt || attempt.user_id !== userId || attempt.status !== 'in_progress') return checked;
  const served = new Map((await servedQuestions(db, attempt)).map((q) => [q.id, q]));
  const checks = new Map(); // question id -> its one check
  for (const { question_id: id, response } of answers) {
    const q = served.get(id);
    if (!q || checks.has(id) || checked.get(id)?.sql === response?.sql || !runsSql(attempt, q, response)) continue;
    checks.set(id, gradeTask(parseJson(q.presentation), parseJson(q.correct), response, { deadline })
      .then((graded) => checked.set(id, { sql: response.sql, graded })));
  }
  const failed = (await Promise.allSettled(checks.values())).filter((r) => r.status === 'rejected').map((r) => r.reason);
  if (failed.length) throw failed.find(isSqlUnavailable) ?? failed[0];
  return checked;
}

/**
 * Grade a submitted attempt. answers: [{ question_id, response, time_taken? }].
 * Every served question gets an assessment_answers row; unanswered ones score 0.
 * Must run inside the caller's transaction with the attempt row locked.
 * sqlResults: what gradeSqlAnswers found. Without it (the seed scripts) SQL is run here.
 */
export async function gradeAttempt(attemptId, answers, conn = pool, sqlResults = null) {
  const [[attempt]] = await conn.execute('SELECT * FROM assessment_attempts WHERE id = ?', [attemptId]);
  const questions = await servedQuestions(conn, attempt);
  // All the test was given, also a question that was removed since (its topic deleted): its answer no longer counts,
  // but it must not refuse the hand-in either, or the test could never end.
  const served = new Set((parseJson(attempt.served_question_ids) ?? []).map(Number));

  const unseen = answers.map((a) => a.question_id).filter((id) => !served.has(id));
  if (unseen.length) {
    throw ApiError.badRequest('Answers include questions that were not served in this attempt',
      unseen.map((id) => ({ field: 'question_id', message: `Question ${id} was not served in this attempt` })));
  }
  const ids = answers.map((a) => a.question_id);
  if (new Set(ids).size !== ids.length) throw ApiError.badRequest('Each question can only be answered once');

  const byQuestion = new Map(answers.map((a) => [a.question_id, a]));
  const perTopic = new Map();
  const rows = []; // assessment_answers rows, inserted after grading (see below)
  let correctCount = 0;
  let partialSum = 0;
  const outcomes = []; // per question, in served order: right/wrong only, never the answer key

  for (const [position, q] of questions.entries()) {
    const answer = byQuestion.get(q.id);
    const response = answer?.response ?? null;
    // Phase 1A: in the onboarding evaluation an item counts only when it is a real attempt at the served
    // question (meaningfulAnswer, decided from its type and spec, never from correctness). Anything less
    // is stored exactly like an untouched item. Topic and class tests keep the one-action rule.
    const counts = attempt.kind === 'evaluation' ? meaningfulAnswer(q, response) : isAnswered(response);
    // Phase 1C: "I don't know this yet" (evaluation only) is no answer either; only self_report tells it apart.
    const unsure = attempt.kind === 'evaluation' && itemKind(q, response, answer?.self_report) === 'unsure';
    let rubric = null;
    let is_correct; let partial_score;
    if (q.qtype === 'task') {
      // Interactive task: graded by its kind's solver-based grader; untouched = unanswered = 0 marks.
      if (counts && sqlResults && runsSql(attempt, q, response)) {
        const run = sqlResults.get(q.id); // only a result of this very query for this very question
        if (run?.sql !== response.sql) throw sqlUnavailable('its result is missing');
        ({ is_correct, partial_score, rubric } = run.graded);
      } else if (counts) ({ is_correct, partial_score, rubric } = await gradeTask(parseJson(q.presentation), parseJson(q.correct), response));
      else { is_correct = false; partial_score = 0; }
    } else if (!counts && attempt.kind === 'evaluation') { is_correct = false; partial_score = 0; }
    else ({ is_correct, partial_score } = gradeAnswer(q.qtype, parseJson(q.correct), response));
    reportFullMarksWrong({ is_correct, partial_score }, { where: 'hand-in', attemptId, questionId: q.id, kind: parseJson(q.presentation)?.task ?? q.qtype });
    partial_score = roundMarks(partial_score); // before any sum: what is stored is what counts
    if (is_correct) correctCount++;
    partialSum += partial_score;
    outcomes.push({ question_id: q.id, position, is_correct: Boolean(is_correct), answered: counts, ...(unsure ? { unsure } : {}) });

    const t = perTopic.get(q.topic_id) ?? { topic_id: q.topic_id, name: q.topic_name, subject: q.subject_name, sum: 0, count: 0, answered: 0 };
    t.sum += partial_score;
    t.count++;
    if (counts) { t.answered++; t.answeredSum = (t.answeredSum ?? 0) + partial_score; if (is_correct) t.correct = (t.correct ?? 0) + 1; }
    perTopic.set(q.topic_id, t);

    // An unanswered task scores 0 but is_correct stays NULL in every test kind (evaluation since logic-fixes 2.2,
    // topic and class tests since test-suite decision 1.3), so knowledge tracing never reads it.
    // Phase 1A: a non-counting evaluation item also keeps no time or answered_at, so no reader can mistake it.
    const blank = attempt.kind === 'evaluation' && !counts;
    rows.push([attemptId, q.id, q.topic_id, position, answer && counts ? JSON.stringify(response) : null,
      !counts ? null : is_correct ? 1 : 0,
      partial_score, blank ? null : answer?.time_taken ?? null, answer && !blank ? secondsDown() : null,
      rubric && !blank ? JSON.stringify(rubric) : null, unsure ? UNSURE : null]);
  }

  // Inserted after grading, so the slow part (task solvers) never runs while this attempt's rows are locked.
  for (const r of rows) {
    await conn.execute(
      `INSERT INTO assessment_answers
         (attempt_id, question_id, topic_id, position, response, is_correct, partial_score, time_taken, answered_at, rubric, self_report)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`, r);
  }

  return {
    totalQuestions: questions.length,
    correctCount,
    overallPct: percentOf(partialSum, questions.length),
    outcomes,
    topics: [...perTopic.values()].map(({ sum, answeredSum, ...t }) => ({
      ...t, score: percentOf(sum, t.count),
      // The score over the answered tasks only: what the evaluation tells us about the student's knowledge.
      answered_score: t.answered ? percentOf(answeredSum ?? 0, t.answered) : null,
      correct: t.correct ?? 0,
    })),
  };
}

/**
 * Result shape shared by submit and GET /:attemptId; topics[] carry score, state, mastery_score, skipped.
 * Topic tests bucket weak/developing/strong by mastery state. The evaluation is diagnostic only, so it
 * buckets by this attempt's per-topic score instead (mastery isn't touched by it).
 */
function resultPayload(attempt, overallPct, correctCount, totalQuestions, topics) {
  // Final pass A2: an evaluation topic is bucketed by its starting level, the level the dashboard shows.
  const bucketOf = (t) => (attempt.kind === 'topic' ? t.state : attempt.kind === 'evaluation' ? t.start?.level : band(t.score));
  const pick = (state) => topics.filter((t) => !t.skipped && bucketOf(t) === state)
    .map(({ topic_id, name, subject, score, mastery_score, start, correct, answered, count }) => ({ topic_id, name, subject, score, mastery_score, start, correct, answered, count }));
  return {
    attempt_id: attempt.id,
    kind: attempt.kind,
    diagnostic: attempt.kind === 'evaluation',
    class_test_id: attempt.class_test_id ?? null,
    overall_pct: overallPct,
    correct_count: correctCount,
    total_questions: totalQuestions,
    topics,
    weak: pick('weak'),
    developing: pick('developing'),
    strong: pick('strong'),
    skipped: topics.filter((t) => t.skipped).map(({ topic_id, name, subject }) => ({ topic_id, name, subject })),
  };
}

// Topic tests report which questions were right or wrong once submitted (Steve reacts to them).
// The evaluation is a diagnostic with its own question pool, so it doesn't.
const topicOutcomes = (attempt, outcomes) => (attempt.kind === 'topic' ? { answers: outcomes } : {});

/**
 * Phase 13 B: the evaluation's answers are revealed on its results page (and only there): per served
 * question, what the student answered, the accepted answer and the explanation. Read back from
 * assessment_answers after grading; it changes nothing about how the attempt was graded.
 */
async function evaluationReview(conn, attemptId) {
  const [rows] = await conn.execute(
    `SELECT a.position, a.question_id, a.response, a.is_correct, a.partial_score, a.self_report,
            q.qtype, q.prompt, q.options, q.correct, q.explanation, t.name AS topic_name, s.name AS subject_name
     FROM assessment_answers a
     JOIN assessment_questions q ON q.id = a.question_id
     JOIN topics t ON t.id = a.topic_id
     JOIN subjects s ON s.id = t.subject_id
     WHERE a.attempt_id = ?
     ORDER BY a.position`,
    [attemptId]
  );
  return rows.map((r) => ({
    position: r.position,
    question_id: r.question_id,
    subject_name: r.subject_name,
    topic_name: r.topic_name,
    qtype: r.qtype,
    prompt: r.prompt,
    options: parseJson(r.options),
    response: parseJson(r.response),
    correct: parseJson(r.correct),
    explanation: r.explanation ?? null,
    answered: r.response !== null,
    // Phase 1C: neither right nor wrong when the student said they don't know it yet.
    unsure: r.self_report === UNSURE,
    is_correct: r.self_report === UNSURE ? null : Boolean(r.is_correct),
    partial_score: Number(r.partial_score),
  }));
}
const evaluationExtras = async (conn, attempt) => {
  if (attempt.kind !== 'evaluation') return {};
  const review = await evaluationReview(conn, attempt.id);
  // Not every topic has a topic test: the results page links only to those that do.
  const [tests] = await conn.execute(
    `SELECT DISTINCT q.topic_id FROM assessment_answers a JOIN assessment_questions q ON q.topic_id = a.topic_id
     WHERE a.attempt_id = ? AND q.is_active = 1 AND q.is_evaluation = 0 AND q.qtype = 'task' AND q.task_verified = 1 ORDER BY q.topic_id`, [attempt.id]);
  return { review, unsure_count: review.filter((r) => r.unsure).length, topics_with_test: tests.map((t) => t.topic_id) };
};

/**
 * Validate ownership + state, grade, close the attempt and update mastery, all in one transaction.
 */
/** An evaluation is accepted only when at least this share of its tasks was answered. */
export const EVAL_MIN_ANSWERED = EVAL_MIN; // shared with the client (tasks/logic/meaningful.js)
export const neededAnswers = neededFor;
/** attempt: its row as it is saved (kind, status, ended_reason, ended_by, total_questions, addressed_count, completed_at). */
function notAccepted(attempt, answered, unsure) {
  const total = Number(attempt.total_questions);
  const needed = neededAnswers(total);
  return {
    attempt_id: attempt.id, kind: 'evaluation', accepted: false, answered_count: answered, needed_count: needed, total_questions: total,
    // Phase 1C: said "I don't know this yet"; whether it counts toward beginner access; whether a teacher ended it.
    unsure_count: unsure, qualifies: qualifies(attempt), ended_by_teacher: attempt.ended_by != null,
    message: total ? `Answer at least ${needed} of ${total} so Steve can personalise your lessons`
      : 'The questions of this check were removed, so it does not count. Please start a new one.',
  };
}

/**
 * Decision 3 (11 Dec 2026): a timed evaluation or topic test takes a submit up to 2 minutes after its
 * timer ends. Later than that it is still saved (so the auto-submit on return works) but marked
 * ended_reason 'late', which the teacher sees. Class tests keep their own window rules.
 */
export const LATE_GRACE_SECONDS = 120;
export function lateBySeconds(attempt) {
  if (!['evaluation', 'topic'].includes(attempt.kind) || attempt.time_limit_seconds == null || attempt.elapsed_s == null) return 0;
  const over = Number(attempt.elapsed_s) - Number(attempt.time_limit_seconds) - Number(attempt.extra_seconds ?? 0);
  return over > LATE_GRACE_SECONDS ? over : 0;
}

/**
 * Hand in an attempt (evaluation, topic test, class test: every submit path, also the server's own
 * hand-ins, comes here). One transaction, rows locked in this order, all of them the student's own:
 *   1 assessment_attempts (this attempt, FOR UPDATE)  2 assessment_answers (this attempt)
 *   3 assessment_attempts (update)  4 topic_mastery (this student, ascending topic id)
 *   5 user_rewards (FOR UPDATE) -> user_badges, user_quests  6 users (evaluation gate).
 * Foreign key checks are off for it (see withTransaction): every topic/question id written was read
 * from the database inside this transaction, and with the checks on TiDB made every student in a class
 * wait for the same topics/questions rows. Retried whole on a deadlock; the status check in step 1 and
 * the rewards inside the transaction keep a retry from giving a second result or reward.
 * SQL answers are run before it begins (gradeSqlAnswers): if one cannot be checked, it never begins.
 * endedBy: the teacher who ended the test. Saved in the same transaction as the result, so at no moment does an ended
 * evaluation look like one the student handed in (beginnerAccess.js). Never taken from a request.
 * Nothing is written outside the transaction here; notifications about hand-ins are sent by the
 * callers after it commits (liveTestService strike hooks).
 */
export async function submitAttempt(userId, attemptId, answers, { endedBy = null, mayHandIn = null } = {}) {
  const received = Date.now();
  return inTurn(`${userId}:${attemptId}`, () => handInNow(userId, attemptId, answers, received, endedBy, mayHandIn));
}

/**
 * One hand-in of a test at a time. SQL runs before the row lock, so without this every copy of a request sent
 * several times would run it again, in the few places the whole class shares. The next one finds the test finished.
 */
const turns = new Map(); // `${user}:${attempt}` -> the last hand-in, running or waiting (never rejects)
async function inTurn(key, handIn) {
  const before = turns.get(key);
  const mine = before ? before.then(handIn) : handIn();
  const last = mine.catch(() => {});
  turns.set(key, last);
  try { return await mine; } finally { if (turns.get(key) === last) turns.delete(key); }
}

/** Is there an SQL answer in `now` that was not in `before`? */
function sqlChanged(before, now) {
  const seen = new Map(before.map((a) => [a.question_id, a.response]));
  return now.some((a) => a.response?.task === 'sql_query' && seen.get(a.question_id)?.sql !== a.response.sql);
}
const ROUNDS_BEFORE_LOCK = 2;

/**
 * answers: a list, or (db) => list for a hand-in of what the server has saved. That is read again when the attempt's row
 * is locked: every answer is saved under the same lock (liveTestService.fromActivePage), so an answer that was confirmed
 * to the student is always in it, also one that arrived while the SQL ran. Only a new SQL answer has to be run first:
 * once more outside the lock, and if the student goes on changing it, the last time inside it.
 */
async function handInNow(userId, attemptId, answers, received, endedBy, mayHandIn) {
  const read = typeof answers === 'function' ? answers : async () => answers;
  return duringHandIn(userId, async () => {
    let sqlResults;
    for (let round = 1; ; round += 1) {
      const list = await read(pool);
      sqlResults = await gradeSqlAnswers(userId, attemptId, list, { before: sqlResults }); // before the transaction; a retry uses them again
      const result = await handInLocked({ userId, attemptId, list, read, sqlResults, received, endedBy, mayHandIn, last: round >= ROUNDS_BEFORE_LOCK });
      if (result) return result;
    }
  });
}

/** null: a new SQL answer was saved meanwhile, nothing was changed, and it has to be run first. */
function handInLocked({ userId, attemptId, list, read, sqlResults, received, endedBy, mayHandIn, last }) {
  return withTransaction(async (conn) => {
    const [[attempt]] = await conn.execute(
      'SELECT *, TIMESTAMPDIFF(SECOND, started_at, NOW()) AS elapsed_s FROM assessment_attempts WHERE id = ? FOR UPDATE', [attemptId]);
    if (!attempt || attempt.user_id !== userId) throw ApiError.notFound('Attempt not found');
    if (attempt.status !== 'in_progress') throw ApiError.conflict(`This attempt is already ${attempt.status}`);
    mayHandIn?.(attempt); // throws when what the hand-in was decided on is no longer true: the page in use, the time, the warnings
    const answers = await read(conn);
    if (sqlChanged(list, answers)) {
      if (!last) return null;
      sqlResults = await gradeSqlAnswers(userId, attemptId, answers, { db: conn, before: sqlResults });
    }
    // Late is when the hand-in arrived: the time the server took to run its SQL is not the student's.
    if (attempt.elapsed_s != null) attempt.elapsed_s = Number(attempt.elapsed_s) - Math.floor((Date.now() - received) / 1000);
    const lateBy = lateBySeconds(attempt);

    const graded = await gradeAttempt(attemptId, answers, conn, sqlResults);
    const answeredCount = graded.outcomes.filter((o) => o.answered).length;
    // logic-fixes 2.2: an evaluation (also one the timer or a teacher ended) counts only if enough tasks
    // were answered. Otherwise it is saved as not accepted: no knowledge, no XP/badge/streak, gate stays
    // locked, retake allowed. 'abandoned' keeps it out of every "completed" query.
    // Phase 1C: with an "unsure" in it, how many questions were dealt with is saved too: removing a topic later deletes answer
    // rows, never this. An evaluation whose questions were all removed is not accepted either (0 of 0 is no evidence).
    if (attempt.kind === 'evaluation' && (!graded.totalQuestions || answeredCount < neededAnswers(graded.totalQuestions))) {
      const unsureCount = graded.outcomes.filter((o) => o.unsure).length;
      await conn.execute(
        `UPDATE assessment_attempts SET status = 'abandoned', ended_reason = 'not_accepted', correct_count = ?, total_questions = ?, score_pct = ?,
           addressed_count = ?, ended_by = ?, completed_at = NOW(), time_taken = TIMESTAMPDIFF(SECOND, started_at, NOW()) WHERE id = ?`,
        [graded.correctCount, graded.totalQuestions, graded.overallPct, unsureCount ? answeredCount + unsureCount : null, endedBy, attemptId]);
      const [[saved]] = await conn.execute('SELECT * FROM assessment_attempts WHERE id = ?', [attemptId]);
      return notAccepted(saved, answeredCount, unsureCount);
    }
    await conn.execute(
      `UPDATE assessment_attempts
       SET status = 'completed', correct_count = ?, total_questions = ?, score_pct = ?, completed_at = NOW(), ended_by = ?,
           time_taken = TIMESTAMPDIFF(SECOND, started_at, NOW())${endedBy ? ", ended_reason = 'admin_ended'" : lateBy ? ", ended_reason = 'late'" : ''}
       WHERE id = ?`,
      [graded.correctCount, graded.totalQuestions, graded.overallPct, endedBy, attemptId]
    );

    // class-tests: a class test is graded like any test but changes nothing else: no mastery,
    // no KT input (the KT loader skips kind 'class_test'), no XP, no gate.
    if (attempt.kind === 'class_test') {
      const topics = graded.topics.map((t) => ({ ...t, skipped: false, state: band(t.score), mastery_score: null }));
      return {
        ...resultPayload(attempt, graded.overallPct, graded.correctCount, graded.totalQuestions, topics),
        answered_count: answeredCount,
      };
    }

    const topics = [];
    // Ascending topic id: the same order in every hand-in, so two of one student's never cross.
    for (const t of [...graded.topics].sort((x, y) => x.topic_id - y.topic_id)) {
      // An evaluation topic the student skipped entirely says nothing about them: leave its
      // diagnostic as it was instead of recording a 0.
      if (attempt.kind === 'evaluation' && t.answered === 0) {
        const [[row]] = await conn.execute(
          'SELECT mastery_score, state FROM topic_mastery WHERE user_id = ? AND topic_id = ?', [userId, t.topic_id]
        );
        topics.push({ ...t, skipped: true, state: row?.state ?? 'unassessed', mastery_score: num(row?.mastery_score) ?? 0 });
        continue;
      }
      const scores = attempt.kind === 'evaluation' ? { evaluationScore: t.answered_score } : { topicTestScore: t.score };
      const m = await recomputeMastery(userId, t.topic_id, { ...scores, attemptId }, conn);
      topics.push({ ...t, skipped: false, state: m.state, mastery_score: m.mastery_score, prev_best_topic_test_score: m.prev_best_topic_test_score,
        ...(attempt.kind === 'evaluation' ? { start: startFrom(t.answered_score, t.answered) } : {}) });
    }
    const served = new Map(graded.topics.map((t, k) => [t.topic_id, k]));
    topics.sort((x, y) => served.get(x.topic_id) - served.get(y.topic_id)); // back to the order the student saw
    const rewards = await awardForAttempt(conn, userId, { kind: attempt.kind, overallPct: graded.overallPct, topics });
    // eval-gate: a submitted evaluation (also one the timer or an admin ended) unlocks the learning pages.
    if (attempt.kind === 'evaluation') await markEvaluationCleared(conn, userId);
    const extras = await evaluationExtras(conn, attempt);

    return {
      ...resultPayload(attempt, graded.overallPct, graded.correctCount, graded.totalQuestions, topics),
      ...topicOutcomes(attempt, graded.outcomes),
      ...extras,
      ...rewards,
      ...(lateBy ? { late: true, late_by_seconds: lateBy } : {}),
      answered_count: answeredCount,
    };
  }, { foreignKeyChecks: false });
}

/**
 * A completed attempt's graded result, rebuilt from assessment_answers, for the owning user
 * (e.g. when a resubmit gets 409). Per-topic test scores are this attempt's; mastery/state are the
 * topic's current mastery, which a later test may have moved. Rewards aren't logged per attempt, so
 * they're left out.
 */
export async function getAttemptResult(userId, attemptId) {
  const [[attempt]] = await pool.execute('SELECT * FROM assessment_attempts WHERE id = ?', [attemptId]);
  if (attempt && attempt.user_id === userId && attempt.kind === 'evaluation' && attempt.ended_reason === 'not_accepted') {
    const [[c]] = await pool.execute('SELECT COALESCE(SUM(response IS NOT NULL), 0) AS n, COALESCE(SUM(self_report = ?), 0) AS unsure FROM assessment_answers WHERE attempt_id = ?', [UNSURE, attemptId]);
    return notAccepted(attempt, Number(c.n), Number(c.unsure));
  }
  if (!attempt || attempt.user_id !== userId) throw ApiError.notFound('Attempt not found');
  if (attempt.status !== 'completed') throw ApiError.conflict(`This attempt is ${attempt.status}, not completed`);

  const [rows] = await pool.execute(
    `SELECT a.topic_id, t.name, s.name AS subject, MIN(a.position) AS first_position,
            SUM(a.partial_score) AS sum, COUNT(*) AS count, SUM(a.response IS NOT NULL) AS answered,
            SUM(CASE WHEN a.response IS NOT NULL THEN a.partial_score ELSE 0 END) AS answered_sum,
            SUM(CASE WHEN a.response IS NOT NULL AND a.is_correct = 1 THEN 1 ELSE 0 END) AS correct,
            tm.mastery_score, tm.state
     FROM assessment_answers a
     JOIN topics t ON t.id = a.topic_id
     JOIN subjects s ON s.id = t.subject_id
     LEFT JOIN topic_mastery tm ON tm.user_id = ? AND tm.topic_id = a.topic_id
     WHERE a.attempt_id = ?
     GROUP BY a.topic_id, t.name, s.name, tm.mastery_score, tm.state
     ORDER BY first_position`,
    [userId, attemptId]
  );
  const topics = rows.map((r) => ({
    topic_id: r.topic_id,
    name: r.name,
    subject: r.subject,
    answered: Number(r.answered),
    count: Number(r.count),
    correct: Number(r.correct),
    score: percentOf(r.sum, Number(r.count)),
    ...(attempt.kind === 'evaluation' && Number(r.answered) > 0
      ? { start: startFrom(percentOf(r.answered_sum, Number(r.answered)), Number(r.answered)) } : {}),
    // Same rule as submit: an evaluation topic left entirely blank wasn't scored.
    skipped: attempt.kind === 'evaluation' && Number(r.answered) === 0,
    state: r.state ?? 'unassessed',
    mastery_score: num(r.mastery_score) ?? 0,
  }));
  const [answers] = attempt.kind === 'topic'
    ? await pool.execute(
      'SELECT question_id, position, is_correct, response IS NOT NULL AS answered FROM assessment_answers WHERE attempt_id = ? ORDER BY position',
      [attemptId]
    )
    : [[]];
  const outcomes = answers.map((a) => ({ question_id: a.question_id, position: a.position, is_correct: Boolean(a.is_correct), answered: Boolean(a.answered) }));
  return {
    ...resultPayload(attempt, num(attempt.score_pct) ?? 0, attempt.correct_count ?? 0,
      attempt.total_questions ?? rows.reduce((n, r) => n + Number(r.count), 0), topics),
    ...topicOutcomes(attempt, outcomes),
    ...(await evaluationExtras(pool, attempt)),
  };
}

// ---------- mastery overview ----------

export async function getMasteryOverview(userId) {
  const [rows] = await pool.execute(
    `SELECT tm.topic_id, t.name AS topic_name, t.order_index, s.id AS subject_id, s.name AS subject_name,
            tm.mastery_score, tm.state, tm.evaluation_score, tm.best_topic_test_score,
            tm.last_topic_test_score, tm.attempts_count, tm.lesson_completed_at, tm.updated_at
     FROM topic_mastery tm
     JOIN topics t ON t.id = tm.topic_id
     JOIN subjects s ON s.id = t.subject_id
     WHERE tm.user_id = ?
     ORDER BY s.name, t.order_index, t.id`,
    [userId]
  );
  // Final pass B2: every topic of the student's own subjects, not only the ones with a topic_mastery row.
  // Since logic-fixes a skipped or hidden evaluation topic gets no row, so the dashboard path showed e.g.
  // "2/2 started" for a five-topic subject. Missing topics read as not started.
  // Phase 1 corrections: rows of an earlier branch or semester stay in the history below; `current_topic_ids`
  // says which topics are the student's now (the dashboard's roadmap reads it, also with the ML service down).
  const own = await eligibleTopics(userId);
  const have = new Set(rows.map((r) => Number(r.topic_id)));
  for (const t of own) {
    if (have.has(t.topic_id)) continue;
    rows.push({ ...t, mastery_score: 0, state: 'unassessed', evaluation_score: null, best_topic_test_score: null,
      last_topic_test_score: null, attempts_count: 0, lesson_completed_at: null, updated_at: null });
  }
  rows.sort((a, b) => String(a.subject_name).localeCompare(String(b.subject_name)) || (a.order_index ?? 0) - (b.order_index ?? 0) || a.topic_id - b.topic_id);
  const subjects = new Map();
  const starts = await evaluationStartsOf(userId);
  for (const r of rows) {
    const start = starts.get(Number(r.topic_id)) ?? null;
    if (!subjects.has(r.subject_id)) subjects.set(r.subject_id, { subject_id: r.subject_id, subject: r.subject_name, topics: [] });
    subjects.get(r.subject_id).topics.push({
      topic_id: r.topic_id,
      name: r.topic_name,
      order_index: r.order_index,
      mastery_score: num(r.mastery_score),
      state: r.state,
      evaluation_score: num(r.evaluation_score),
      // Final pass A2: while the evaluation is the topic's only evidence, its starting level (the one rule in
      // evaluationStarts.js, also used by the dashboard's knowledge). Official mastery is unchanged.
      starting_level: start?.level ?? null,
      starting_knowledge: start?.knowledge ?? null,
      best_topic_test_score: num(r.best_topic_test_score),
      last_topic_test_score: num(r.last_topic_test_score),
      attempts_count: r.attempts_count,
      lesson_completed_at: r.lesson_completed_at,
      updated_at: r.updated_at,
    });
  }

  // Answered (non-skipped) questions from completed attempts, by qtype.
  const [byType] = await pool.execute(
    `SELECT q.qtype, COUNT(*) AS answered, SUM(a.is_correct) AS correct
     FROM assessment_answers a
     JOIN assessment_attempts at ON at.id = a.attempt_id
     JOIN assessment_questions q ON q.id = a.question_id
     WHERE at.user_id = ? AND at.status = 'completed' AND at.kind <> 'class_test' AND a.response IS NOT NULL
     GROUP BY q.qtype`,
    [userId]
  );
  const [[totals]] = await pool.execute(
    `SELECT SUM(kind = 'evaluation') AS evaluations, SUM(kind = 'topic') AS topic_tests,
            COALESCE(SUM(time_taken), 0) AS seconds, AVG(score_pct) AS avg_score
     FROM assessment_attempts WHERE user_id = ? AND status = 'completed' AND kind <> 'class_test'`,
    [userId]
  );
  // Completed attempts oldest-first, for score trends and recent activity.
  const [attempts] = await pool.execute(
    `SELECT at.id, at.kind, at.topic_id, t.name AS topic_name, at.score_pct, at.correct_count,
            at.total_questions, at.time_taken, at.completed_at
     FROM assessment_attempts at
     LEFT JOIN topics t ON t.id = at.topic_id
     WHERE at.user_id = ? AND at.status = 'completed' AND at.kind <> 'class_test'
     ORDER BY at.completed_at, at.id`,
    [userId]
  );

  return {
    subjects: [...subjects.values()],
    current_topic_ids: own.map((t) => t.topic_id),
    tests_completed: { evaluation: Number(totals.evaluations ?? 0), topic: Number(totals.topic_tests ?? 0) },
    avg_test_score: num(totals.avg_score) === null ? null : round2(num(totals.avg_score)),
    attempts: attempts.map((a) => ({
      attempt_id: a.id,
      kind: a.kind,
      topic_id: a.topic_id,
      topic_name: a.topic_name,
      score_pct: num(a.score_pct),
      correct_count: a.correct_count,
      total_questions: a.total_questions,
      time_taken: a.time_taken,
      completed_at: a.completed_at,
    })),
    questions_by_qtype: Object.fromEntries(byType.map((r) => [r.qtype, { answered: Number(r.answered), correct: Number(r.correct) }])),
    // Time spent in completed tests only (start -> submit). Lesson/Steve study time isn't tracked yet.
    study_time_seconds: Number(totals.seconds),
  };
}

// Abandoned attempts stay in_progress forever, so only a recently started one counts as running.
const ACTIVE_ATTEMPT_HOURS = 1;

/** Is the student sitting an evaluation or topic test right now? */
async function hasActiveAttempt(userId) {
  const [[row]] = await pool.execute(
    `SELECT 1 AS active FROM assessment_attempts
     WHERE user_id = ? AND status = 'in_progress' AND started_at > NOW() - INTERVAL ${ACTIVE_ATTEMPT_HOURS} HOUR
     LIMIT 1`,
    [userId]
  );
  return Boolean(row);
}

export const assessmentService = {
  buildEvaluationBlueprint,
  startEvaluation,
  startTopicTest,
  startClassTestAttempt,
  getTopicTestPools,
  gradeAttempt,
  submitAttempt,
  getAttemptResult,
  computeMastery,
  recomputeMastery,
  getMasteryOverview,
  hasActiveAttempt,
};
