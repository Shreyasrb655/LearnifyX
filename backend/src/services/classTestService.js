import pool from '../config/database.js';
import { textOf } from '../utils/text.js';
import { clearClassTestMessages } from './testMessageService.js';
import { ApiError } from '../utils/ApiError.js';
import { averageOf } from '../utils/average.js';
import { BRANCHES } from '../validators/authValidators.js';
import { assessmentService } from './assessmentService.js';
import { onStarted, submitExpired, tabPolicy } from './liveTestService.js';

/**
 * class-tests: teacher-hosted live tests.
 * An admin schedules a class test for a branch + semester: 5-20 questions picked from the topic-test
 * banks (text and visual; never the evaluation pool), a duration and a start time. Students in the
 * audience join during the window (starts_at .. starts_at + duration), once. Taking it is the normal
 * test runner + grader, monitored like the evaluation (Live tests page). Results never touch mastery.
 * State: 'cancelled', else 'scheduled' (before start), 'live' (in the window), 'finished' (after).
 */

export const MIN_TASKS = 2; // a topic needs this many verified tasks before it can be picked
export const MAX_TASKS = 20;
export const MINUTES_PER_TASK = 2;
export const WARN_MINUTES_PER_TASK = 1.5;
const MIN_MINUTES = 2;
const MAX_MINUTES = 180;
/** Students see finished class tests (with their result) on the dashboard for this long. */
const SHOW_FINISHED_HOURS = 24;
/** And upcoming ones from this far ahead. */
const SHOW_UPCOMING_DAYS = 7;
/** A class-test attempt past its time by this much (tab closed) is submitted by the server. */
const EXPIRE_GRACE_SECONDS = 30;

const json = (v) => (v == null ? null : typeof v === 'string' ? JSON.parse(v) : v);
const endsAt = (ct) => new Date(new Date(ct.starts_at).getTime() + Number(ct.duration_minutes) * 60000);

export function stateOf(ct, now = Date.now()) {
  if (ct.status === 'cancelled') return 'cancelled';
  if (now < new Date(ct.starts_at).getTime()) return 'scheduled';
  if (now < endsAt(ct).getTime()) return 'live';
  return 'finished';
}

const studentName = (r) => `${r.first_name ?? ''} ${r.last_name ?? ''}`.trim() || r.name || r.email;

async function row(id, conn = pool) {
  const [[ct]] = await conn.execute(
    `SELECT ct.*, s.name AS subject_name FROM class_tests ct JOIN subjects s ON s.id = ct.subject_id WHERE ct.id = ?`, [Number(id)]);
  return ct ?? null;
}

function publicTest(ct, extra = {}) {
  return {
    id: ct.id,
    title: ct.title,
    subject_id: ct.subject_id,
    subject_name: ct.subject_name,
    topic_ids: json(ct.topic_ids) ?? [],
    question_count: ct.task_count ? Number(ct.task_count) : (json(ct.question_ids) ?? []).length,
    task_count: ct.task_count ? Number(ct.task_count) : null,
    duration_minutes: Number(ct.duration_minutes),
    starts_at: new Date(ct.starts_at),
    ends_at: endsAt(ct),
    branch: ct.branch,
    semester: Number(ct.semester),
    status: ct.status,
    state: stateOf(ct),
    max_warnings: ct.max_warnings == null ? 2 : Number(ct.max_warnings),
    ...extra,
  };
}

/** Real students in a branch + semester (synthetic, simulated students are left out). */
export async function audienceIds(branch, semester, conn = pool) {
  const where = ["role = 'STUDENT'", 'is_synthetic = 0'];
  const args = [];
  if (branch) { where.push('branch = ?'); args.push(branch); }
  if (semester) { where.push('semester = ?'); args.push(Number(semester)); }
  const [rows] = await conn.execute(`SELECT id FROM users WHERE ${where.join(' AND ')}`, args);
  return rows.map((r) => r.id);
}

// ---------- admin: the question picker ----------

/** Subjects with their topics that have at least MIN_TASKS verified interactive tasks (only those can be picked). */
export async function pickerOptions() {
  const [rows] = await pool.query(
    `SELECT s.id AS subject_id, s.name AS subject_name, s.branch, s.semester, t.id AS topic_id, t.name AS topic_name, t.order_index, COUNT(q.id) AS tasks
       FROM subjects s
       JOIN topics t ON t.subject_id = s.id
       JOIN assessment_questions q ON q.topic_id = t.id AND q.qtype = 'task' AND q.is_active = 1 AND q.is_evaluation = 0 AND q.task_verified = 1
      GROUP BY s.id, s.name, s.branch, s.semester, t.id, t.name, t.order_index
     HAVING COUNT(q.id) >= ${MIN_TASKS}
      ORDER BY s.branch, s.semester, s.name, t.order_index, t.id`);
  const subjects = new Map();
  for (const r of rows) {
    const s = subjects.get(r.subject_id) ?? { id: r.subject_id, name: r.subject_name, branch: r.branch, semester: Number(r.semester), topics: [] };
    s.topics.push({ id: r.topic_id, name: r.topic_name, tasks: Number(r.tasks) });
    subjects.set(r.subject_id, s);
  }
  const [audiences] = await pool.query(
    `SELECT branch, semester, COUNT(*) AS students FROM users
      WHERE role = 'STUDENT' AND is_synthetic = 0 AND branch IS NOT NULL AND semester IS NOT NULL
      GROUP BY branch, semester ORDER BY branch, semester`);
  return {
    subjects: [...subjects.values()],
    audiences: audiences.map((a) => ({ branch: a.branch, semester: Number(a.semester), students: Number(a.students) })),
    limits: { min_tasks: 1, max_tasks: MAX_TASKS, min_minutes: MIN_MINUTES, max_minutes: MAX_MINUTES, minutes_per_task: MINUTES_PER_TASK, warn_minutes_per_task: WARN_MINUTES_PER_TASK },
  };
}

// ---------- admin: create / edit / cancel ----------

async function validate(body, conn = pool) {
  const title = textOf(body.title).trim();
  if (title.length < 3 || title.length > 160) throw ApiError.badRequest('Give the class test a title (3-160 characters)');
  const subjectId = Number(body.subject_id);
  const [[subject]] = await conn.execute('SELECT id, branch, semester FROM subjects WHERE id = ?', [subjectId || 0]);
  if (!subject) throw ApiError.badRequest('Pick a subject');
  const topicIds = [...new Set((Array.isArray(body.topic_ids) ? body.topic_ids : []).map(Number).filter(Number.isInteger))];
  if (!topicIds.length) throw ApiError.badRequest('Pick at least one topic');
  // Only topics with >= MIN_TASKS verified tasks can be picked: never fall back to old question types.
  const [ok] = await conn.query(
    `SELECT q.topic_id, COUNT(*) AS n FROM assessment_questions q JOIN topics t ON t.id = q.topic_id
      WHERE q.topic_id IN (?) AND t.subject_id = ? AND q.qtype = 'task' AND q.is_active = 1 AND q.is_evaluation = 0 AND q.task_verified = 1
      GROUP BY q.topic_id HAVING COUNT(*) >= ${MIN_TASKS}`, [topicIds, subjectId]);
  if (ok.length !== topicIds.length) throw ApiError.badRequest('Some topics have no interactive tasks yet and cannot be picked');
  const available = ok.reduce((n, r) => n + Number(r.n), 0);
  const taskCount = Math.round(Number(body.task_count));
  if (!Number.isInteger(taskCount) || taskCount < 1 || taskCount > Math.min(MAX_TASKS, available)) {
    throw ApiError.badRequest(`Pick 1 to ${Math.min(MAX_TASKS, available)} tasks (the chosen topics have ${available})`);
  }
  const minutes = Math.round(Number(body.duration_minutes ?? taskCount * MINUTES_PER_TASK));
  if (!Number.isFinite(minutes) || minutes < MIN_MINUTES || minutes > MAX_MINUTES) throw ApiError.badRequest(`Duration must be ${MIN_MINUTES}-${MAX_MINUTES} minutes`);
  // Whole seconds: starts_at is DATETIME(0), and MySQL/TiDB ROUND fractional seconds, so 12:00:00.600
  // was stored as 12:00:01 and a join in that gap was refused "not started yet" (first CI run on TiDB).
  const startsAt = new Date(Math.floor(new Date(body.starts_at).getTime() / 1000) * 1000);
  if (Number.isNaN(startsAt.getTime())) throw ApiError.badRequest('Give a valid start time');
  if (startsAt.getTime() < Date.now() - 60000) throw ApiError.badRequest('The start time is in the past');
  const branch = String(body.branch ?? subject.branch ?? '').trim();
  const semester = Number(body.semester ?? subject.semester);
  if (!BRANCHES.includes(branch) || !Number.isInteger(semester) || semester < 1 || semester > 8) throw ApiError.badRequest('Pick the audience: branch and semester');
  const maxWarnings = body.max_warnings == null || body.max_warnings === '' ? 2 : Math.round(Number(body.max_warnings));
  if (!Number.isInteger(maxWarnings) || maxWarnings < 0 || maxWarnings > 5) throw ApiError.badRequest('Tab-switch chances must be 0-5');
  return { title, subjectId, taskCount, minutes, startsAt, branch, semester, topicIds, maxWarnings, tightTime: minutes < taskCount * WARN_MINUTES_PER_TASK };
}

export async function createClassTest(admin, body) {
  const v = await validate(body);
  const [ins] = await pool.execute(
    `INSERT INTO class_tests (title, subject_id, topic_ids, question_ids, task_count, duration_minutes, starts_at, branch, semester, max_warnings, created_by)
     VALUES (?, ?, ?, '[]', ?, ?, ?, ?, ?, ?, ?)`,
    [v.title, v.subjectId, JSON.stringify(v.topicIds), v.taskCount, v.minutes, v.startsAt, v.branch, v.semester, v.maxWarnings, admin.id]);
  const ct = await row(ins.insertId);
  await hooks.scheduled(ct, false);
  return { ...(await getClassTest(ct.id)), warning: v.tightTime ? `Under ${WARN_MINUTES_PER_TASK} minutes per task: students may run out of time.` : null };
}

export async function updateClassTest(admin, id, body) {
  const ct = await row(id);
  if (!ct) throw ApiError.notFound('Class test not found');
  if (stateOf(ct) !== 'scheduled') throw ApiError.conflict('Only a class test that has not started can be edited');
  if (!ct.task_count) throw ApiError.conflict('This class test was made with the old question picker: cancel it and create a new one');
  const v = await validate(body);
  await pool.execute(
    `UPDATE class_tests SET title = ?, subject_id = ?, topic_ids = ?, question_ids = '[]', task_count = ?, duration_minutes = ?, starts_at = ?, branch = ?, semester = ?,
            max_warnings = ?, start_notified_at = NULL, results_notified_at = NULL
      WHERE id = ?`,
    [v.title, v.subjectId, JSON.stringify(v.topicIds), v.taskCount, v.minutes, v.startsAt, v.branch, v.semester, v.maxWarnings, ct.id]);
  await hooks.scheduled(await row(ct.id), true);
  return { ...(await getClassTest(ct.id)), warning: v.tightTime ? `Under ${WARN_MINUTES_PER_TASK} minutes per task: students may run out of time.` : null };
}

/**
 * Deletes a class test that nobody has an attempt in (used by the live UI check after it deletes its
 * throwaway student, whose attempts go with it). Its notifications and messages go too.
 */
export async function deleteClassTest(admin, id) {
  const ct = await row(id);
  if (!ct) throw ApiError.notFound('Class test not found');
  const [[n]] = await pool.execute('SELECT COUNT(*) AS n FROM assessment_attempts WHERE class_test_id = ?', [ct.id]);
  if (Number(n.n) > 0) throw ApiError.conflict('Students have attempts in this class test, so it cannot be deleted');
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    await conn.execute('DELETE FROM notifications WHERE link = ? OR ref_key LIKE ?', [`/class-tests/${ct.id}`, `ct:${ct.id}:%`]);
    await conn.execute('DELETE FROM test_messages WHERE class_test_id = ?', [ct.id]);
    await conn.execute('DELETE FROM class_tests WHERE id = ?', [ct.id]);
    await conn.commit();
  } catch (err) {
    await conn.rollback();
    throw err;
  } finally {
    conn.release();
  }
  return { id: ct.id, deleted: true };
}

export async function cancelClassTest(admin, id) {
  const ct = await row(id);
  if (!ct) throw ApiError.notFound('Class test not found');
  const state = stateOf(ct);
  if (state === 'cancelled') return getClassTest(ct.id);
  if (state === 'finished') throw ApiError.conflict('This class test has already finished');
  const [[running]] = await pool.execute('SELECT COUNT(*) AS n FROM assessment_attempts WHERE class_test_id = ?', [ct.id]);
  if (Number(running.n) > 0) throw ApiError.conflict('Students have already joined; end their tests from Live tests instead');
  await pool.execute("UPDATE class_tests SET status = 'cancelled', cancelled_at = NOW() WHERE id = ?", [ct.id]);
  await hooks.cancelled(ct);
  return getClassTest(ct.id);
}

// ---------- admin: list, detail, results ----------

export async function listClassTests() {
  const [rows] = await pool.query(
    `SELECT ct.*, s.name AS subject_name,
            (SELECT COUNT(*) FROM assessment_attempts a WHERE a.class_test_id = ct.id) AS joined,
            (SELECT COUNT(*) FROM assessment_attempts a WHERE a.class_test_id = ct.id AND a.status = 'completed') AS submitted
       FROM class_tests ct JOIN subjects s ON s.id = ct.subject_id
      ORDER BY ct.starts_at DESC, ct.id DESC LIMIT 300`);
  const [aud] = await pool.query(
    `SELECT branch, semester, COUNT(*) AS n FROM users WHERE role = 'STUDENT' AND is_synthetic = 0 GROUP BY branch, semester`);
  const size = new Map(aud.map((a) => [`${a.branch}|${a.semester}`, Number(a.n)]));
  return {
    server_time: new Date(),
    tests: rows.map((ct) => publicTest(ct, {
      joined: Number(ct.joined), submitted: Number(ct.submitted), audience_size: size.get(`${ct.branch}|${ct.semester}`) ?? 0,
    })),
  };
}

export async function getClassTest(id) {
  const ct = await row(id);
  if (!ct) throw ApiError.notFound('Class test not found');
  const ids = json(ct.question_ids) ?? [];
  const [qs] = ids.length ? await pool.query(
    `SELECT q.id, q.topic_id, t.name AS topic_name, q.qtype, q.difficulty, q.prompt, q.presentation IS NOT NULL AS visual
       FROM assessment_questions q JOIN topics t ON t.id = q.topic_id WHERE q.id IN (?)`, [ids]) : [[]];
  const byId = new Map(qs.map((q) => [q.id, { ...q, visual: Boolean(Number(q.visual)) }]));
  const topicIds = json(ct.topic_ids) ?? [];
  const [tps] = topicIds.length ? await pool.query('SELECT id, name FROM topics WHERE id IN (?)', [topicIds]) : [[]];
  return { ...publicTest(ct), topics: tps, question_ids: ids, questions: ids.map((qid) => byId.get(qid)).filter(Boolean), server_time: new Date() };
}

const OUTCOME = { admin_ended: 'Ended by teacher', time_up: 'Time up (auto-submitted)', left_window: 'Auto-submitted: left test window' };

/** One row per audience student (and anyone else who joined): score, answered, focus lost, outcome. */
export async function classTestResults(id) {
  const ct = await row(id);
  if (!ct) throw ApiError.notFound('Class test not found');
  const [attempts] = await pool.execute(
    `SELECT a.id, a.user_id, a.status, a.score_pct, a.correct_count, a.total_questions, a.started_at, a.completed_at, a.ended_reason, a.tab_switches,
            u.first_name, u.last_name, u.name, u.email, u.usn,
            (SELECT COUNT(*) FROM assessment_answers x WHERE x.attempt_id = a.id AND x.response IS NOT NULL) AS graded_answered,
            (SELECT COUNT(*) FROM test_live_answers x WHERE x.attempt_id = a.id AND x.response IS NOT NULL AND x.response NOT IN ('null', '""', '[]', '{}')) AS live_answered,
            (SELECT COUNT(*) FROM test_events e WHERE e.attempt_id = a.id AND e.type = 'focus_lost') AS focus_lost
       FROM assessment_attempts a JOIN users u ON u.id = a.user_id
      WHERE a.class_test_id = ?`, [ct.id]);
  const [absent] = await pool.execute(
    `SELECT u.id AS user_id, u.first_name, u.last_name, u.name, u.email, u.usn FROM users u
      WHERE u.role = 'STUDENT' AND u.is_synthetic = 0 AND u.branch = ? AND u.semester = ?
        AND NOT EXISTS (SELECT 1 FROM assessment_attempts a WHERE a.class_test_id = ? AND a.user_id = u.id)`,
    [ct.branch, ct.semester, ct.id]);
  const total = ct.task_count ? Number(ct.task_count) : (json(ct.question_ids) ?? []).length;
  const rows = [
    ...attempts.map((a) => ({
      attempt_id: a.id,
      student: { id: a.user_id, name: studentName(a), email: a.email, usn: a.usn ?? null },
      status: a.status === 'in_progress' ? 'in_progress' : 'completed',
      outcome: a.status === 'in_progress' ? 'In progress' : OUTCOME[a.ended_reason] ?? 'Submitted',
      score_pct: a.score_pct == null ? null : Number(a.score_pct),
      correct: a.status === 'completed' ? Number(a.correct_count) : null,
      answered: Number(a.status === 'completed' ? a.graded_answered : a.live_answered),
      total_questions: Number(a.total_questions) || total,
      focus_lost: Number(a.focus_lost),
      tab_switches: Number(a.tab_switches ?? 0),
      started_at: a.started_at,
      completed_at: a.completed_at,
    })),
    ...absent.map((u) => ({
      attempt_id: null,
      student: { id: u.user_id, name: studentName(u), email: u.email, usn: u.usn ?? null },
      status: 'not_joined', outcome: 'Did not join', score_pct: null, correct: null, answered: 0,
      total_questions: total, focus_lost: 0, tab_switches: 0, started_at: null, completed_at: null,
    })),
  ].sort((x, y) => (y.score_pct ?? -1) - (x.score_pct ?? -1) || x.student.name.localeCompare(y.student.name));
  const done = rows.filter((r) => r.status === 'completed');
  return { test: publicTest(ct), summary: { audience: rows.length, joined: attempts.length, submitted: done.length, average_pct: averageOf(done.map((r) => r.score_pct), 2) }, rows };
}

/** logic-fixes 1.5: one student's attempt, task by task: what they did and how each step was marked. */
export async function classTestTrace(id, attemptId) {
  const [[a]] = await pool.execute(
    'SELECT id, status FROM assessment_attempts WHERE id = ? AND class_test_id = ?', [Number(attemptId) || 0, Number(id) || 0]);
  if (!a) throw ApiError.notFound('Attempt not found');
  if (a.status === 'in_progress') throw ApiError.conflict('This student is still taking the test');
  const [rows] = await pool.execute(
    `SELECT x.position, x.response, x.partial_score, x.is_correct, x.rubric, q.prompt, q.qtype, q.presentation, t.name AS topic_name
       FROM assessment_answers x JOIN assessment_questions q ON q.id = x.question_id JOIN topics t ON t.id = x.topic_id
      WHERE x.attempt_id = ? ORDER BY x.position`, [a.id]);
  return {
    tasks: rows.map((r) => ({
      number: r.position + 1,
      topic: r.topic_name,
      prompt: r.prompt,
      kind: r.qtype === 'task' ? json(r.presentation)?.task ?? 'task' : r.qtype,
      answered: r.response != null,
      response: json(r.response),
      marks: Number(r.partial_score ?? 0),
      correct: Boolean(r.is_correct),
      rubric: json(r.rubric),
    })),
  };
}

const csvCell = (v) => {
  const s = v == null ? '' : String(v);
  // Quote everything; a leading =,+,-,@ is prefixed so spreadsheets never run it as a formula.
  return `"${(/^[=+\-@]/.test(s) ? `'${s}` : s).replace(/"/g, '""')}"`;
};
const iso = (d) => (d ? new Date(d).toISOString() : '');

export async function classTestResultsCsv(id) {
  const { test, rows } = await classTestResults(id);
  const head = ['Student', 'Email', 'USN', 'Score %', 'Correct', 'Answered', 'Questions', 'Focus lost', 'Tab switches', 'Outcome', 'Started (UTC)', 'Finished (UTC)'];
  const lines = [head, ...rows.map((r) => [r.student.name, r.student.email, r.student.usn, r.score_pct, r.correct, r.answered, r.total_questions,
    r.focus_lost, r.tab_switches, r.outcome, iso(r.started_at), iso(r.completed_at)])].map((cells) => cells.map(csvCell).join(','));
  const name = `class-test-${test.id}-${test.title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'results'}.csv`;
  return { name, csv: `﻿${lines.join('\r\n')}\r\n` };
}

// ---------- students ----------

async function forStudent(userId, id) {
  const [[user]] = await pool.execute('SELECT id, branch, semester FROM users WHERE id = ?', [userId]);
  const ct = await row(id);
  if (!ct || !user || ct.branch !== user.branch || Number(ct.semester) !== Number(user.semester)) throw ApiError.notFound('Class test not found');
  return ct;
}

async function myAttempt(userId, classTestId) {
  const [[a]] = await pool.execute(
    'SELECT id, status, score_pct, completed_at, ended_reason FROM assessment_attempts WHERE class_test_id = ? AND user_id = ?', [classTestId, userId]);
  return a ? { attempt_id: a.id, status: a.status, completed_at: a.completed_at, ended_reason: a.ended_reason } : null;
}

/** Results are shown once the window has closed (so nobody shares right/wrong mid-test). */
const resultsOpen = (ct) => stateOf(ct) === 'finished';

/** The student's class tests: upcoming (7 days), live, and finished in the last 24 h. */
export async function myClassTests(userId) {
  const [[user]] = await pool.execute('SELECT branch, semester FROM users WHERE id = ?', [userId]);
  if (!user?.branch || !user?.semester) return { server_time: new Date(), tests: [] };
  let [rows] = await pool.execute(
    `SELECT ct.*, s.name AS subject_name FROM class_tests ct JOIN subjects s ON s.id = ct.subject_id
      WHERE ct.branch = ? AND ct.semester = ? AND ct.status = 'scheduled'
        AND ct.starts_at <= ?
      ORDER BY ct.starts_at`, [user.branch, user.semester, new Date(Date.now() + SHOW_UPCOMING_DAYS * 86400e3)]);
  // logic-fixes 3.5: the "finished long ago" cut-off is compared in JS (UTC instants), not with NOW()
  // arithmetic in SQL, so the database's time zone can never hide or show a test.
  const oldest = Date.now() - SHOW_FINISHED_HOURS * 3600e3;
  rows = rows.filter((ct) => endsAt(ct).getTime() >= oldest);
  const tests = [];
  for (const ct of rows) {
    const mine = await myAttempt(userId, ct.id);
    const state = stateOf(ct);
    if (state === 'finished' && !mine) continue; // missed: nothing to show
    tests.push(publicTest(ct, { my_attempt: mine, result_ready: Boolean(mine && mine.status === 'completed' && resultsOpen(ct)) }));
  }
  return { server_time: new Date(), tests };
}

export async function myClassTest(userId, id) {
  const ct = await forStudent(userId, id);
  const mine = await myAttempt(userId, ct.id);
  return { ...publicTest(ct, { my_attempt: mine, result_ready: Boolean(mine && mine.status === 'completed' && resultsOpen(ct)) }), server_time: new Date() };
}

export async function joinClassTest(user, id, opening = {}) {
  const ct = await forStudent(user.id, id);
  const state = stateOf(ct);
  if (state === 'cancelled') throw ApiError.conflict('This class test was cancelled');
  if (state === 'scheduled') throw ApiError.conflict('This class test has not started yet');
  const mine = await myAttempt(user.id, ct.id);
  if (state === 'finished' && !(mine && mine.status === 'in_progress')) throw ApiError.conflict('This class test has finished');
  const data = await assessmentService.startClassTestAttempt(user.id, ct, endsAt(ct), opening);
  await onStarted(data.attempt_id, data.resumed); // live monitoring, like the evaluation
  return { ...data, class_test: publicTest(ct), tab_policy: await tabPolicy(data.attempt_id) };
}

/** The student's own result, once the window has closed. */
export async function myClassTestResult(userId, id) {
  const ct = await forStudent(userId, id);
  const mine = await myAttempt(userId, ct.id);
  if (!mine) throw ApiError.notFound('You did not take this class test');
  if (mine.status !== 'completed') throw ApiError.conflict('Your test is still running');
  if (!resultsOpen(ct)) return { ready: false, ready_at: endsAt(ct), test: publicTest(ct) };
  const result = await assessmentService.getAttemptResult(userId, mine.attempt_id);
  const [[c]] = await pool.execute(
    'SELECT COUNT(*) AS answered FROM assessment_answers WHERE attempt_id = ? AND response IS NOT NULL', [mine.attempt_id]);
  // Per-topic scores only: no answer key and no mastery (a class test does not change it).
  return {
    ready: true,
    test: publicTest(ct),
    outcome: OUTCOME[mine.ended_reason] ?? 'Submitted',
    overall_pct: result.overall_pct,
    correct_count: result.correct_count,
    total_questions: result.total_questions,
    answered_count: Number(c.answered),
    topics: result.topics.map(({ topic_id, name, subject, score }) => ({ topic_id, name, subject, score })),
  };
}

// ---------- background tick: expire attempts (+ the notifications Part 3 hooks in) ----------

/** Hooks for notifications; set by notificationService so this file has no dependency on it. */
export const hooks = {
  scheduled: async () => {},
  cancelled: async () => {},
  starting: async () => {},
  resultsReady: async () => {},
};

export async function tick() {
  // logic-fixes 3.5: every time comparison is done on JS instants (UTC), never NOW() arithmetic.
  const now = new Date();
  // 1. "Starting now", once per class test.
  const [candidates] = await pool.execute(
    `SELECT ct.*, s.name AS subject_name FROM class_tests ct JOIN subjects s ON s.id = ct.subject_id
      WHERE ct.status = 'scheduled' AND ct.start_notified_at IS NULL AND ct.starts_at <= ?`, [now]);
  const starting = candidates.filter((ct) => endsAt(ct).getTime() > now.getTime());
  for (const ct of starting) {
    const [u] = await pool.execute('UPDATE class_tests SET start_notified_at = ? WHERE id = ? AND start_notified_at IS NULL', [now, ct.id]);
    if (u.affectedRows) await hooks.starting(ct);
  }
  // 2. Attempts whose time ran out with no tab open to auto-submit them, and those whose chances to leave the
  // window are used up but which could not be graded at that moment.
  const [open] = await pool.query(
    `SELECT a.id, a.started_at, a.time_limit_seconds, a.extra_seconds, a.tab_switches, ct.max_warnings
       FROM assessment_attempts a JOIN class_tests ct ON ct.id = a.class_test_id
      WHERE a.kind = 'class_test' AND a.status = 'in_progress' AND a.time_limit_seconds IS NOT NULL LIMIT 500`);
  const expired = open.filter((a) => Number(a.tab_switches ?? 0) > Number(a.max_warnings ?? 2) || new Date(a.started_at).getTime()
    + (Number(a.time_limit_seconds) + Number(a.extra_seconds ?? 0) + EXPIRE_GRACE_SECONDS) * 1000 < now.getTime()).slice(0, 50);
  for (const a of expired) {
    try { if (await submitExpired(a.id)) await onClassTestSubmitted(a.id); } catch (err) { console.error('[class-tests] expire failed:', err.message); }
  }
  // 3. "Result ready" once the window has closed, for everyone who submitted.
  const [pending] = await pool.query(
    `SELECT ct.*, s.name AS subject_name FROM class_tests ct JOIN subjects s ON s.id = ct.subject_id
      WHERE ct.status = 'scheduled' AND ct.results_notified_at IS NULL`);
  const closed = pending.filter((ct) => endsAt(ct).getTime() <= now.getTime());
  for (const ct of closed) {
    const [u] = await pool.execute('UPDATE class_tests SET results_notified_at = ? WHERE id = ? AND results_notified_at IS NULL', [now, ct.id]);
    if (!u.affectedRows) continue;
    await clearClassTestMessages(ct.id);
    const [done] = await pool.execute("SELECT user_id FROM assessment_attempts WHERE class_test_id = ? AND status = 'completed'", [ct.id]);
    await hooks.resultsReady(ct, done.map((r) => r.user_id));
  }
}

/** A class-test attempt finished after the window closed (time added): its result is ready now. */
export async function onClassTestSubmitted(attemptId) {
  const [[a]] = await pool.execute('SELECT user_id, class_test_id, kind FROM assessment_attempts WHERE id = ?', [Number(attemptId)]);
  if (!a || a.kind !== 'class_test') return;
  const ct = await row(a.class_test_id);
  if (ct?.results_notified_at) await hooks.resultsReady(ct, [a.user_id]);
}

const TICK_MS = 10000;
let timer = null;
export function startClassTestTicker() {
  if (timer) return;
  let busy = false;
  timer = setInterval(async () => {
    if (busy) return;
    busy = true;
    try { await tick(); } catch (err) { console.error('[class-tests] tick failed:', err.message); } finally { busy = false; }
  }, TICK_MS);
  timer.unref?.();
}
