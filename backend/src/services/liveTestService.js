import { isDeepStrictEqual } from 'node:util';
import pool from '../config/database.js';
import { ApiError } from '../utils/ApiError.js';
import { gradeAnswer, percentOf, reportFullMarksWrong, roundMarks } from './grading.js';
import { gradeTask, taskAnswered } from '../tasks/index.js';
import { SQL_HAND_IN_MS, isSqlUnavailable } from '../tasks/sqlRunner.js';
import { responseProblem } from '../tasks/logic/limits.js';
import { meaningfulAnswer } from '../tasks/logic/meaningful.js';
import { UNSURE, itemKind, itemMark, mayReplace, validSelfReport } from '../tasks/logic/selfReport.js';
import { assessmentService, isMonitoredTest, testMoved } from './assessmentService.js';
import { withTransaction } from '../utils/transaction.js';
import { addMessage, cleanMessage, clearAttemptMessages, markReceipts, messagesFor } from './testMessageService.js';
import { deviceLabel } from '../utils/userAgent.js';
import { slots } from '../utils/slots.js';
import { env } from '../config/environment.js';

/**
 * Phase 13 C: live monitoring of the evaluation and topic visual tests.
 * Every event is persisted in test_events (so a reload rebuilds the admin view) and pushed to the
 * admins' Socket.IO room as a fresh card. The latest answer per question sits in test_live_answers:
 * graded with the unchanged grader for the admin's running score (never sent to the student), and
 * submitted through the normal submit path when an admin ends a test early.
 */

export const ADMIN_ROOM = 'admins';
export const attemptRoom = (id) => `attempt:${id}`;
/** Pages the same test was open on before (one page at a time: assessmentService.takeOver). They only hear about time and the end. */
export const olderPagesRoom = (id) => `attempt:${id}:older`;
function tellPages(id, event, payload) {
  io?.to(attemptRoom(id)).emit(event, payload);
  tellOlder(id, event, payload);
}
function tellOlder(id, event, payload) {
  if (io?.sockets.adapter.rooms.get(olderPagesRoom(id))?.size) io.to(olderPagesRoom(id)).emit(event, payload);
}
export const IDLE_AFTER_SECONDS = 120;
/** Finished tests stay on the live page this long, so the admin sees the outcome. */
const KEEP_FINISHED_MINUTES = 30;
const EVENT_TAIL = 8;
const MAX_ADD_MINUTES = 60;

let io = null;
export function attachIo(server) { io = server; }

// logic-fixes 3.1: presence (device, last activity) is temporary: kept in memory only while the test
// runs and dropped when it ends. A reconnecting page sends its device again.
const presence = new Map();
function touch(attemptId, patch = {}) {
  presence.set(Number(attemptId), { ...presence.get(Number(attemptId)), ...patch, lastActivity: new Date() });
}
// Events that only say who is where right now. Submissions and the tab-switch log are kept.
const PRESENCE_EVENTS = ['viewing', 'connected', 'reconnected', 'disconnected', 'idle', 'active', 'answered'];

/** The test is over: forget presence, live answers and messages, then refresh the teacher's row. */
export async function clearPresence(attemptId) {
  const id = Number(attemptId);
  try {
    const a = await attemptRow(id);
    if (!a || a.status === 'in_progress') return;
    presence.delete(id);
    numbers.delete(id);
    await pool.query('DELETE FROM test_events WHERE attempt_id = ? AND type IN (?)', [id, PRESENCE_EVENTS]);
    await pool.execute('DELETE FROM test_live_answers WHERE attempt_id = ?', [id]);
    await clearAttemptMessages(id);
    await pushCard(id);
  } catch (err) {
    console.error('[live] clear presence failed:', err.message);
  }
}

const json = (v) => (v == null ? null : typeof v === 'string' ? JSON.parse(v) : v);
export const isAnswered = (v) => (v && typeof v === 'object' && 'task' in v ? taskAnswered(v)
  : !(v == null || v === '' || (Array.isArray(v) && v.length === 0)
    || (typeof v === 'object' && !Array.isArray(v) && Object.keys(v).length === 0)));

/** What the rules about real attempts need of these questions: Map(id -> question). */
async function questionsOf(ids) {
  const [qs] = ids.length ? await pool.query('SELECT id, qtype, options, presentation FROM assessment_questions WHERE id IN (?)', [ids]) : [[]];
  return new Map(qs.map((q) => [Number(q.id), q]));
}
/** Phase 1C: how many questions of an evaluation the student said they don't know yet; nothing for other tests. */
const unsureOf = (a, rows) => (a.kind === 'evaluation' ? { unsure: rows.filter((r) => r.self_report === UNSURE).length } : {});

/**
 * Phase 1A: while an evaluation runs, a live answer counts only when it is a real attempt at the served
 * question (the rule the hand-in applies). Fragments stay in test_live_answers as drafts. Other test
 * kinds keep isAnswered. Returns row => boolean for rows with question_id and response.
 */
async function liveCounter(a) {
  if (a.kind !== 'evaluation') return (r) => isAnswered(json(r.response));
  const byId = await questionsOf(json(a.served_question_ids) ?? []);
  return (r) => { const q = byId.get(Number(r.question_id)); return Boolean(q) && meaningfulAnswer(q, json(r.response)); };
}

/**
 * test_live_answers.partial_score of an answer that is saved but not checked yet (just in, or an SQL answer the
 * server could not run): it counts as answered, never as right, partly right or wrong. Checked again with the
 * student's next answer; a hand-in always grades every answer itself. No real mark is below 0.
 */
const NOT_CHECKED = -1;
const isUnchecked = (r) => Number(r.partial_score) < 0;

async function attemptRow(attemptId) {
  const [[a]] = await pool.execute(
    `SELECT at.*, u.first_name, u.last_name, u.email, t.name AS topic_name, s.name AS topic_subject,
            ct.title AS class_test_title, ct.max_warnings AS class_test_max_warnings, cs.name AS class_test_subject
       FROM assessment_attempts at
       JOIN users u ON u.id = at.user_id
       LEFT JOIN topics t ON t.id = at.topic_id
       LEFT JOIN subjects s ON s.id = t.subject_id
       LEFT JOIN class_tests ct ON ct.id = at.class_test_id
       LEFT JOIN subjects cs ON cs.id = ct.subject_id
      WHERE at.id = ?`, [attemptId]);
  return a ?? null;
}

/** The attempt a student may report on: theirs, monitored, still running. */
async function ownRunningAttempt(userId, attemptId) {
  const a = await attemptRow(Number(attemptId));
  if (!a || a.user_id !== userId) throw ApiError.notFound('Attempt not found');
  if (!isMonitoredTest(a.kind, a.test_pool)) throw ApiError.badRequest('This test is not monitored');
  return a;
}

/** May this page write to the test? A test that was opened without a page name takes everything, as before. */
const isActive = (a, page) => !a.active_page || a.active_page === page;

/** The same as ownRunningAttempt, for what only the page that is in use may say. */
async function ownActiveAttempt(userId, { attemptId, page }) {
  const a = await ownRunningAttempt(userId, attemptId);
  if (a.status === 'in_progress' && !isActive(a, page)) throw testMoved();
  return a;
}

/** The test was opened (again): every other page it is open on is told, and hears only about time and the end from now on. */
async function tellOlderPages(attemptId) {
  const ids = io?.sockets.adapter.rooms.get(attemptRoom(attemptId));
  if (!ids?.size) return;
  const [[a]] = await pool.execute('SELECT active_page FROM assessment_attempts WHERE id = ?', [attemptId]);
  if (!a?.active_page) return;
  for (const s of [...ids].map((id) => io.sockets.sockets.get(id))) if (s && s.data.page !== a.active_page) becomeOlder(s, attemptId);
}
export function becomeOlder(socket, attemptId) {
  socket.leave(attemptRoom(attemptId));
  socket.data.attemptId = null; // when it closes, that is not the student leaving the test
  socket.join(olderPagesRoom(attemptId));
  socket.emit('test:moved', { attempt_id: Number(attemptId) });
}

export async function recordEvent(attempt, type, payload = null, actorId = null) {
  await pool.execute(
    'INSERT INTO test_events (attempt_id, user_id, type, payload, actor_id) VALUES (?, ?, ?, ?, ?)',
    [attempt.id, attempt.user_id, type, payload == null ? null : JSON.stringify(payload), actorId]);
}

// ---------- the card the admin sees ----------

const online = (attemptId) => Boolean(io?.sockets.adapter.rooms.get(attemptRoom(attemptId))?.size);

const ALERT_TYPES = new Set(['focus_lost', 'idle', 'disconnected']);

/** Builds one live card from the attempt, its events and live answers. */
export async function buildCard(attemptId) {
  const a = await attemptRow(attemptId);
  if (!a) return null;
  const served = json(a.served_question_ids) ?? [];
  const [events] = await pool.execute(
    'SELECT id, type, payload, actor_id, created_at FROM test_events WHERE attempt_id = ? ORDER BY id', [a.id]);
  const [answers] = await pool.execute(
    'SELECT question_id, question_index, response, is_correct, partial_score, self_report FROM test_live_answers WHERE attempt_id = ?', [a.id]);
  // Once a test is graded, its answers come from the graded submission (assessment_answers), so the
  // answered count, the score and the final score always agree, whatever reached the socket.
  const [graded] = a.status === 'in_progress' ? [[]] : await pool.execute(
    'SELECT question_id, position AS question_index, response, is_correct, partial_score, self_report FROM assessment_answers WHERE attempt_id = ?', [a.id]);
  const [subjects] = served.length ? await pool.query(
    `SELECT DISTINCT s.name FROM assessment_questions q JOIN topics t ON t.id = q.topic_id JOIN subjects s ON s.id = t.subject_id
      WHERE q.id IN (?) ORDER BY s.name`, [served]) : [[]];

  const rows = a.status === 'in_progress' ? answers : graded;
  // Finished attempts read the stored rows (a non-counting evaluation item was stored with no response).
  const counts = a.status === 'in_progress' ? await liveCounter(a) : (r) => isAnswered(json(r.response));
  const answered = rows.filter(counts);
  const correct = answered.filter((r) => r.is_correct).length;
  // Final pass A5: tasks with partial marks, so "0 right" never hides earned points.
  const partly = answered.filter((r) => !r.is_correct && Number(r.partial_score ?? 0) > 0).length;
  const notChecked = answered.filter(isUnchecked).length;
  const points = answered.reduce((sum, r) => sum + Math.max(0, Number(r.partial_score ?? 0)), 0);
  const total = Number(a.total_questions) || served.length;

  // Current state from the event stream.
  let index = 0; let focus = 'in'; let idle = false; let connected = false; let focusLost = 0; let lastSeen = null;
  for (const e of events) {
    const p = json(e.payload) ?? {};
    if (Number.isInteger(p.at_index ?? p.index)) index = p.at_index ?? p.index;
    switch (e.type) {
      case 'focus_lost': focus = 'out'; focusLost += 1; break;
      case 'focus_regained': focus = 'in'; break;
      case 'idle': idle = true; break;
      case 'active': idle = false; break;
      case 'connected': case 'reconnected': connected = true; break;
      case 'disconnected': connected = false; break;
      default: break;
    }
    lastSeen = e.created_at;
  }
  const live = a.status === 'in_progress';
  // The event stream says what happened; the room says whether a tab is open right now.
  connected = live && connected && online(a.id);
  const limit = a.time_limit_seconds == null ? null : Number(a.time_limit_seconds) + Number(a.extra_seconds ?? 0);
  const endsAt = limit == null ? null : new Date(new Date(a.started_at).getTime() + limit * 1000);

  const alerts = [];
  if (live && focus === 'out') alerts.push('focus_lost');
  if (live && idle) alerts.push('idle');
  if (live && !connected) alerts.push('disconnected');
  if (live && endsAt && endsAt.getTime() <= Date.now()) alerts.push('time_up');

  const name = `${a.first_name ?? ''} ${a.last_name ?? ''}`.trim() || a.email;
  const here = live ? presence.get(a.id) : null;
  return {
    device: here?.device ?? null,
    presence: !live ? 'submitted' : connected ? 'online' : 'disconnected',
    last_activity_at: here?.lastActivity ?? (live ? lastSeen : a.completed_at),
    messages: live ? await messagesFor(a) : [],
    attempt_id: a.id,
    student: { id: a.user_id, name, email: a.email },
    test: a.kind === 'evaluation' ? 'Evaluation test' : a.kind === 'class_test' ? `Class test: ${a.class_test_title}` : `Visual test: ${a.topic_name}`,
    kind: a.kind,
    test_pool: a.test_pool,
    class_test_id: a.class_test_id ?? null,
    subjects: a.kind === 'evaluation' ? subjects.map((r) => r.name)
      : a.kind === 'class_test' ? [a.class_test_subject].filter(Boolean) : [a.topic_subject].filter(Boolean),
    status: live ? 'in_progress' : a.ended_by ? 'ended' : a.ended_reason === 'time_up' ? 'time_up' : a.ended_reason === 'left_window' ? 'auto_submitted' : a.ended_reason === 'late' ? 'late' : a.status === 'completed' ? 'submitted' : a.status,
    started_at: a.started_at,
    completed_at: a.completed_at,
    ends_at: endsAt,
    time_limit_seconds: limit,
    extra_seconds: Number(a.extra_seconds ?? 0),
    question: { index: Math.min(index, Math.max(0, total - 1)), of: total },
    answered: answered.length,
    ...unsureOf(a, rows),
    // Same formula as the grader's overall score: partial credit summed over every question served.
    live_score: {
      correct,
      partly,
      not_checked: notChecked,
      answered: answered.length,
      points: roundMarks(points),
      pct_of_total: percentOf(points, total),
    },
    final_score: a.score_pct == null ? null : Number(a.score_pct),
    connected,
    focus,
    idle,
    focus_lost_count: focusLost,
    tab_switches: a.kind === 'class_test' ? Number(a.tab_switches ?? 0) : null,
    max_warnings: a.kind === 'class_test' ? Number(a.class_test_max_warnings ?? 2) : null,
    alerts,
    last_event_at: lastSeen,
    events: events.filter((e) => e.type !== 'viewing').slice(-EVENT_TAIL).reverse().map((e) => ({
      id: e.id, type: e.type, payload: json(e.payload), actor_id: e.actor_id, at: e.created_at,
    })),
  };
}

async function pushCard(attemptId, cause = null) {
  if (!io) return;
  const card = await buildCard(attemptId);
  if (card) io.to(ADMIN_ROOM).emit('live:card', { card, cause });
}

/** Records an event and pushes the updated card to admins. Never throws into the caller's request. */
export async function track(attemptOrId, type, payload = null, actorId = null) {
  try {
    const a = typeof attemptOrId === 'object' ? attemptOrId : await attemptRow(Number(attemptOrId));
    if (!a || !isMonitoredTest(a.kind, a.test_pool)) return;
    await recordEvent(a, type, payload, actorId);
    await pushCard(a.id, { type, payload });
  } catch (err) {
    console.error('[live] track failed:', err.message);
  }
}

/**
 * How many cards may be built at a time. One card is about five queries, one after another, so 190 cards
 * one by one took over 8 s on TiDB and the page gave up waiting (GitHub run 17). A card holds one
 * connection at a time: at most 4, and never more than half the pool, so hand-ins always find a free one.
 */
export const cardsAtOnce = (connections) => Math.max(1, Math.min(4, Math.floor(connections / 2) || 1));
const cardSlot = slots(cardsAtOnce(env.DB_CONNECTION_LIMIT)); // shared by every teacher and every list

/** All cards for the admin page: running monitored tests plus recently finished ones. */
//
// class-fix Part 1: the old single statement put a bound parameter inside INTERVAL arithmetic
// (`started_at + INTERVAL (a + b + ? * 60) SECOND`), plus SQL comments and correlated EXISTS under
// an OR. That shape is the one the TiDB audit (scripts/tidb_audit.mjs) now flags. Now: two plain
// statements with cut-off times computed here and passed as DATETIME values, and the time-limit
// rule applied in JS. One broken card is logged and skipped instead of failing the whole page.
export async function liveCards() {
  const now = Date.now();
  const activeSince = new Date(now - 2 * 3600e3);
  const finishedSince = new Date(now - KEEP_FINISHED_MINUTES * 60e3);
  const [running] = await pool.execute(
    `SELECT at.id, at.started_at, at.time_limit_seconds, at.extra_seconds
       FROM assessment_attempts at
      WHERE at.status = 'in_progress'
        AND (at.kind IN ('evaluation', 'class_test') OR (at.kind = 'topic' AND at.test_pool = 'visual'))
        AND at.id IN (SELECT e.attempt_id FROM test_events e WHERE e.created_at >= ?)`, [activeSince]);
  const [finished] = await pool.execute(
    `SELECT at.id, at.started_at
       FROM assessment_attempts at
      WHERE at.status <> 'in_progress' AND at.completed_at >= ?
        AND (at.kind IN ('evaluation', 'class_test') OR (at.kind = 'topic' AND at.test_pool = 'visual'))
        AND at.id IN (SELECT e.attempt_id FROM test_events e)`, [finishedSince]);
  // A running test still inside its time (+30 min grace); an abandoned one drops off.
  const inTime = (r) => r.time_limit_seconds == null
    || new Date(r.started_at).getTime() + (Number(r.time_limit_seconds) + Number(r.extra_seconds ?? 0) + KEEP_FINISHED_MINUTES * 60) * 1000 > now;
  const rows = [...running.filter(inTime), ...finished]
    .sort((a, b) => new Date(b.started_at) - new Date(a.started_at))
    .slice(0, 200);
  // A few at a time (cardSlot below), in the order of `rows`.
  const cards = await Promise.all(rows.map((r) => cardSlot(async () => {
    try {
      return await buildCard(r.id);
    } catch (err) {
      console.error(`[live] card ${r.id} failed:`, err.code ?? '', err.message, err.sqlTemplate ? `SQL: ${err.sqlTemplate.replace(/\s+/g, ' ')}` : '');
      return null;
    }
  })));
  return cards.filter(Boolean);
}

// ---------- student events (from the socket) ----------

export async function canJoin(user, attemptId) {
  return (await ownRunningAttempt(user.id, attemptId)).status;
}

/** moved: the test is open on another page now; time_limit_seconds: with the time a teacher added while this page was away. */
export async function joinTest(user, attemptId, { device = null, userAgent = '', page = null } = {}) {
  const a = await ownRunningAttempt(user.id, attemptId);
  if (a.status !== 'in_progress') return { attempt: a, status: a.status, messages: [] };
  const limit = a.time_limit_seconds == null ? null : Number(a.time_limit_seconds) + Number(a.extra_seconds ?? 0);
  if (!isActive(a, page)) return { attempt: a, status: a.status, messages: [], limit, moved: true };
  touch(a.id, { device: deviceLabel(device, userAgent) });
  const [[seen]] = await pool.execute(
    "SELECT COUNT(*) AS n FROM test_events WHERE attempt_id = ? AND type IN ('connected', 'reconnected')", [a.id]);
  await track(a, seen.n ? 'reconnected' : 'connected');
  return { attempt: a, status: a.status, messages: await messagesFor(a), limit };
}

// ---------- logic-fixes 3.4: teacher messages ----------

export async function sendMessage(admin, { attemptId, classTestId, body }) {
  const text = cleanMessage(body);
  const push = (id, message) => io?.to(attemptRoom(id)).emit('test:message', { attempt_id: id, message });
  if (attemptId) {
    const a = await attemptRow(Number(attemptId));
    if (!a || !isMonitoredTest(a.kind, a.test_pool)) throw ApiError.notFound('Test not found');
    if (a.status !== 'in_progress') throw ApiError.conflict('This test has already finished');
    const message = await addMessage({ senderId: admin.id, attemptId: a.id, body: text });
    push(a.id, message);
    await pushCard(a.id);
    return { message, recipients: 1 };
  }
  const [running] = await pool.execute(
    "SELECT id FROM assessment_attempts WHERE class_test_id = ? AND status = 'in_progress'", [Number(classTestId) || 0]);
  if (!running.length) throw ApiError.conflict('No one is taking this test right now');
  const message = await addMessage({ senderId: admin.id, classTestId: Number(classTestId), body: text });
  for (const r of running) {
    push(r.id, message);
    await pushCard(r.id);
  }
  return { message, recipients: running.length };
}

/** The student's page says a message arrived ('delivered') or was read ('seen'). */
export async function reportReceipt(user, { attemptId, ids, state }) {
  const a = await ownRunningAttempt(user.id, attemptId);
  if (a.status !== 'in_progress' || !['delivered', 'seen'].includes(state) || !Array.isArray(ids)) return;
  const mine = new Set((await messagesFor(a)).map((m) => m.id));
  const known = ids.map(Number).filter((id) => mine.has(id)).slice(0, 50);
  if (!known.length) return;
  await markReceipts(a.id, known, state);
  if (state === 'seen') touch(a.id);
  await pushCard(a.id);
}

/**
 * The student changed an answer. It is saved first, without marks, and then checked: a slow check (SQL) can never
 * lose it, and the marks are stored only if the saved answer is still the one that was checked. onSaved tells the
 * caller that the next message of this page may be handled. The page sends all its answers again after a lost
 * connection: one that is saved already changes nothing.
 * Phase 1C, evaluation only: selfReport 'unsure' says "I don't know this yet"; replaces lists the saved items this page
 * knows (itemMark), so what an offline page sends late never takes the place of what another device did since.
 * no: the page's own number of this message (numbered). superseded: the page sent or handed in something newer for this
 * question before, so nothing was saved, and the page must not take this answer for the one the server holds.
 */
export async function reportAnswer(user, { attemptId, questionId, index, response, selfReport, replaces, replay, page, no }, onSaved = () => {}) {
  const a = await ownActiveAttempt(user.id, { attemptId, page });
  if (a.status !== 'in_progress') throw handedIn();
  const served = json(a.served_question_ids) ?? [];
  const qid = Number(questionId);
  if (!served.includes(qid)) throw ApiError.badRequest('Not a question of this test');
  const problem = responseProblem(response);
  if (problem) throw ApiError.badRequest(problem);
  if (!validSelfReport(selfReport)) throw ApiError.badRequest("selfReport must be 'unsure' or left out");
  if (chancesUsed(a)) throw ApiError.conflict('Your test is being handed in');
  // logic-fixes 2.1: a reset or untouched task is stored as no answer at all.
  if (!isAnswered(response)) response = null;
  const idx = Number.isInteger(index) ? index : served.indexOf(qid);
  const q = a.kind === 'evaluation' ? (await questionsOf([qid])).get(qid) : null;
  const kind = q ? itemKind(q, response, selfReport) : null;
  const self = kind === 'unsure' ? UNSURE : null;
  if (self) response = null;
  const number = numbered(a.id, page, qid, no);
  const save = (db, by) => saveLive(db, a, { by, qid, idx, response, self, kind, q, known: replaces, replay: replay === true, number });
  const { had, again, older, over } = await fromActivePage(a, page, save, number.undo).catch((e) => { number.gone(); throw e; });
  if (over) throw handedIn(); // at this moment: the answer is not in it, so it is not confirmed
  touch(a.id, again ? {} : { index: idx });
  onSaved();
  if (older) { number.gone(); return { superseded: true }; }
  if (again && !(had && isUnchecked(had))) return;
  await checkSaved(a);
  let [[c]] = await pool.execute(
    'SELECT COUNT(*) AS answered, COALESCE(SUM(is_correct), 0) AS correct, COALESCE(SUM(is_correct = 0 AND partial_score > 0), 0) AS partly, COALESCE(SUM(partial_score < 0), 0) AS unchecked FROM test_live_answers WHERE attempt_id = ? AND response IS NOT NULL AND response NOT IN (\'null\', \'""\', \'[]\', \'{}\')',
    [a.id]);
  if (a.kind === 'evaluation') { // Phase 1A: the same count the teacher's card and the hand-in use
    const [live] = await pool.execute('SELECT question_id, response, is_correct, partial_score, self_report FROM test_live_answers WHERE attempt_id = ?', [a.id]);
    const counted = live.filter(await liveCounter(a));
    c = { answered: counted.length, correct: counted.filter((r) => r.is_correct).length,
      partly: counted.filter((r) => !r.is_correct && Number(r.partial_score) > 0).length, unchecked: counted.filter(isUnchecked).length, ...unsureOf(a, live) };
  }
  if ((await attemptRow(a.id))?.status !== 'in_progress') return; // handed in while this was checked
  // The student may be on another question by now: then this event must not move "task x of n" back.
  const here = presence.get(a.id)?.index ?? idx;
  await track(a, 'answered', { index: idx, ...(here === idx ? {} : { at_index: here }), answered: Number(c.answered), of: Number(a.total_questions), running_correct: Number(c.correct), running_partly: Number(c.partly),
    ...(c.unsure ? { unsure: c.unsure } : {}), ...(Number(c.unchecked) ? { running_unchecked: Number(c.unchecked) } : {}) });
}

/**
 * A page numbers everything it sends about its answers, also its hand-in, and for each question the highest number counts:
 * - an older message that arrives late (a lost connection, a slow request) changes nothing, also when it was sent before a
 *   hand-in that could not be graded and was kept (upTo);
 * - a hand-in never takes the place of an answer that was sent after it and confirmed while its SQL ran (saved).
 * On one connection messages are handled in order anyway (socket.js). Kept in memory like presence: a message that waits
 * does not outlive this process either. Read and changed while the attempt's row is locked, before the commit; undone at once
 * when the transaction fails, before it is tried again (withTransaction). Only the page's own name is touched: opened again, it has a new name and starts from nothing.
 */
const numbers = new Map(); // attempt id -> Map(page -> { arrived: Map(question id -> Set of numbers), saved: Map(question id -> number), upTo })
const isNumber = (no) => Number.isSafeInteger(no) && no > 0;
function countOf(attemptId, page) {
  if (!numbers.has(attemptId)) numbers.set(attemptId, new Map());
  const pages = numbers.get(attemptId);
  if (!pages.has(page)) pages.set(page, { arrived: new Map(), saved: new Map(), upTo: 0 });
  return pages.get(page);
}
/**
 * One answer: older() a newer one of this page is saved (one that only arrived can still fail) · saved() this one is what the server holds now · undo() it is not ·
 * gone() it was not saved and never will be, so it is not in the way of one before it either.
 */
function numbered(attemptId, page, qid, no) {
  if (!isNumber(no)) return { older: () => false, saved: () => {}, undo: () => {}, gone: () => {} }; // a client that does not number them
  const of = countOf(attemptId, page);
  if (!of.arrived.has(qid)) of.arrived.set(qid, new Set());
  const arrived = of.arrived.get(qid).add(no);
  let was = null;
  const undo = () => { if (was !== null && of.saved.get(qid) === no) of.saved.set(qid, was); was = null; };
  return {
    undo,
    gone: () => arrived.delete(no),
    older: () => no < (of.saved.get(qid) ?? 0) || no <= of.upTo,
    saved: () => { was = of.saved.get(qid) ?? 0; of.saved.set(qid, Math.max(no, was)); },
  };
}
/**
 * A hand-in. Asked when it arrives, before anything is waited for: one without a number comes after every message that
 * arrived until then. late() a hand-in that was sent after it was kept already: what is saved counts, nothing from this one ·
 * newer() the questions answered after it, as saved · kept() it was kept · undo() it was not.
 */
function numberedHandIn(attemptId, page, no) {
  const known = () => numbers.get(attemptId)?.get(page);
  const upTo = isNumber(no) ? no : Math.max(0, ...[...(known()?.arrived.values() ?? [])].flatMap((of) => [...of]));
  let was = null;
  return {
    late: () => (known()?.upTo ?? 0) > upTo,
    newer: () => [...(known()?.saved ?? [])].filter(([, n]) => n > upTo).map(([qid]) => qid),
    kept: () => { const of = countOf(attemptId, page); was = of.upTo; of.upTo = Math.max(upTo, was); },
    undo: () => { const of = known(); if (was !== null && of?.upTo === upTo) of.upTo = was; was = null; },
  };
}

/**
 * Saves something of the page that is in use. Opening the test somewhere else waits for this and the other way round (the
 * attempt's row), so whoever opens it sees everything that was saved before, and nothing of an older page comes after it.
 * Also for a page without a name: it may be looking at the test while a page with a name opens it.
 * save(conn, by): by is the name kept with each answer (test_live_answers.page), so an old draft can tell who saved it.
 * undone(): the database undid it; it may be tried again.
 */
const fromActivePage = (a, page, save, undone) => withTransaction(async (conn) => {
  const [[now]] = await conn.execute('SELECT status, active_page, current_pages FROM assessment_attempts WHERE id = ? FOR UPDATE', [a.id]);
  if (now?.status !== 'in_progress') return { over: true };
  if (!isActive(now, page)) throw testMoved();
  const done = await save(conn, now.active_page);
  // Whatever another browser keeps of this test is out of date from now on.
  if (!done.again && now.active_page && now.current_pages !== page) await conn.execute('UPDATE assessment_attempts SET current_pages = ? WHERE id = ?', [page, a.id]);
  return done;
}, { undone });

/**
 * Saves one live answer. { had, again }: what was there before, and whether that stays as it is (the same answer, or one
 * this item may not replace). An "unsure" and an empty answer of an evaluation are written only over the very item they
 * were compared with (mayReplace): when another device was faster, they are compared again.
 * replay, every kind of test: the page sends again, after a lost connection, what the server had already confirmed. It
 * never takes the place of anything: if something else is held now, another device saved it since. Where nothing is held
 * it is only added (INSERT IGNORE), so an answer that arrives at the same moment stays too.
 * older: this page sent something newer for this question before (numbered).
 */
async function saveLive(db, a, { by, qid, idx, response, self, kind, q, known, replay, number }) {
  const text = JSON.stringify(response);
  const marks = response === null ? 0 : NOT_CHECKED;
  for (let round = 0; round < 10; round += 1) {
    const [[had]] = await db.execute('SELECT response, partial_score, self_report FROM test_live_answers WHERE attempt_id = ? AND question_id = ?', [a.id, qid]);
    if (had && (had.self_report ?? null) === self && isDeepStrictEqual(json(had.response), response)) { number.saved(); return { had, again: true }; }
    if (number.older()) return { had, again: true, older: true };
    if (had && replay) return { had, again: true }; // nothing new from that page: what is held was saved after it
    if (!replay && (!q || kind === 'counted')) {
      await db.execute(
        `INSERT INTO test_live_answers (attempt_id, question_id, question_index, response, is_correct, partial_score, self_report, page) VALUES (?, ?, ?, ?, 0, ?, NULL, ?)
         ON DUPLICATE KEY UPDATE question_index = VALUES(question_index), response = VALUES(response), is_correct = 0, partial_score = VALUES(partial_score), self_report = NULL, page = VALUES(page)`,
        [a.id, qid, idx, text, marks, by]);
      number.saved();
      return { had, again: false };
    }
    if (had) {
      const held = { kind: itemKind(q, json(had.response), had.self_report), mark: itemMark(json(had.response), had.self_report) };
      if (!mayReplace({ kind, mark: itemMark(response, self) }, held, known)) return { had, again: true };
    }
    const [done] = had
      ? await db.execute(
        `UPDATE test_live_answers SET question_index = ?, response = ?, is_correct = 0, partial_score = ?, self_report = ?, page = ?
          WHERE attempt_id = ? AND question_id = ? AND response <=> ? AND self_report <=> ?`,
        [idx, text, marks, self, by, a.id, qid, had.response, had.self_report])
      : await db.execute(
        'INSERT IGNORE INTO test_live_answers (attempt_id, question_id, question_index, response, is_correct, partial_score, self_report, page) VALUES (?, ?, ?, ?, 0, ?, ?, ?)',
        [a.id, qid, idx, text, marks, self, by]);
    if (done.affectedRows) { number.saved(); return { had, again: false }; }
  }
  throw ApiError.conflict('This answer is being changed somewhere else');
}

/** One check at a time for each attempt: an answer saved meanwhile is picked up by the check that is running. */
const checking = new Map();
function checkSaved(a) {
  const now = checking.get(a.id);
  if (now) { now.again = true; return now.done; }
  const run = { again: true };
  checking.set(a.id, run);
  run.done = (async () => {
    try { while (run.again) { run.again = false; await checkAll(a); } } finally { checking.delete(a.id); }
  })();
  return run.done;
}

/** Checks every saved answer that has no marks yet, SQL last: when that cannot be run now, it stays NOT_CHECKED. */
async function checkAll(a) {
  for (;;) {
    const [rows] = await pool.execute(
      `SELECT l.question_id, l.response, q.qtype, q.options, q.correct, q.presentation
         FROM test_live_answers l JOIN assessment_questions q ON q.id = l.question_id JOIN assessment_attempts at ON at.id = l.attempt_id
        WHERE l.attempt_id = ? AND l.partial_score < 0 AND at.status = 'in_progress'`, [a.id]);
    const isSql = (r) => json(r.presentation)?.task === 'sql_query';
    const r = rows.find((x) => !isSql(x)) ?? rows[0];
    if (!r) return;
    const g = await gradeLive(a, Number(r.question_id), r, json(r.response));
    if (Number(g.partial_score) === NOT_CHECKED) return;
    // Changed while it was checked: no marks from here, the next round checks the new answer.
    await pool.execute('UPDATE test_live_answers SET is_correct = ?, partial_score = ? WHERE attempt_id = ? AND question_id = ? AND response = ? AND self_report IS NULL',
      [g.is_correct ? 1 : 0, roundMarks(g.partial_score), a.id, r.question_id, r.response]);
  }
}

/** The marks the teacher sees while the test runs: { is_correct, partial_score }, NOT_CHECKED when SQL cannot be run now. */
async function gradeLive(a, qid, q, response) {
  let g = { is_correct: false, partial_score: 0 };
  // Phase 1A: an evaluation fragment is kept as a draft but not graded (0, not right), like the hand-in.
  const gradable = isAnswered(response) && (a.kind !== 'evaluation' || meaningfulAnswer(q, response));
  try {
    if (gradable) {
      g = q.qtype === 'task' ? await gradeTask(json(q.presentation), json(q.correct), response, { deadline: Date.now() + SQL_HAND_IN_MS })
        : gradeAnswer(q.qtype, json(q.correct), response);
    }
  } catch (err) {
    if (isSqlUnavailable(err)) return { is_correct: false, partial_score: NOT_CHECKED };
    /* ungradable: counts as wrong */
  }
  reportFullMarksWrong(g, { where: 'live answer', attemptId: a.id, questionId: qid, kind: json(q.presentation)?.task ?? q.qtype });
  return g;
}

/**
 * A student's hand-in could not be graded: what they handed in replaces the saved live answers, so nothing is
 * lost if the page closes, the teacher ends the test or its time runs out. A saved answer they took back since is
 * emptied; an unfinished one (Phase 1A: the page leaves those out) stays. The same for "I don't know this yet" (Phase 1C):
 * one handed in is saved, one taken back is emptied. True only when everything is saved.
 * answers: (db) => list, read under the lock like in the hand-in: an answer confirmed meanwhile is not put back.
 */
async function keepAnswers(a, answers, page, number) {
  const served = json(a.served_question_ids) ?? [];
  const questions = a.kind === 'evaluation' ? await questionsOf(served) : new Map();
  const counts = await liveCounter(a);
  const keep = async (db, by) => { await keepOn(db, a, await answers(db), { by, served, questions, counts }); number.kept(); return true; };
  return !(await fromActivePage(a, page, keep, number.undo)).over;
}
async function keepOn(db, a, answers, { by, served, questions, counts }) {
  const unsure = new Set(answers.filter((x) => questions.has(x.question_id) && itemKind(questions.get(x.question_id), x.response, x.self_report) === 'unsure').map((x) => x.question_id));
  const given = new Map(answers.filter((x) => isAnswered(x.response) && !unsure.has(x.question_id)).map((x) => [x.question_id, x.response]));
  const [rows] = await db.execute('SELECT question_id, response, self_report FROM test_live_answers WHERE attempt_id = ?', [a.id]);
  const takenBack = new Set(rows.filter((r) => !given.has(Number(r.question_id)) && (r.self_report || counts(r))).map((r) => Number(r.question_id)));
  for (const [i, qid] of served.entries()) {
    if (!given.has(qid) && !unsure.has(qid) && !takenBack.has(qid)) continue;
    // An answer that was already there keeps the marks it has (they are set before `response` changes).
    await db.execute(
      `INSERT INTO test_live_answers (attempt_id, question_id, question_index, response, is_correct, partial_score, self_report, page) VALUES (?, ?, ?, ?, 0, ?, ?, ?)
       ON DUPLICATE KEY UPDATE page = IF(response <=> VALUES(response) AND self_report <=> VALUES(self_report), page, VALUES(page)),
         is_correct = IF(response <=> VALUES(response), is_correct, 0),
         partial_score = IF(response <=> VALUES(response), partial_score, VALUES(partial_score)), response = VALUES(response), self_report = VALUES(self_report)`,
      [a.id, qid, i, JSON.stringify(given.get(qid) ?? null), given.has(qid) ? NOT_CHECKED : 0, unsure.has(qid) ? UNSURE : null, by]);
  }
}

/**
 * For the questions in useSaved what is saved counts, like in "End test": also that it was emptied. Only where nothing was
 * ever saved, what the page has stays. In a hand-in by the timer: where the page has nothing the server does not know. In
 * every hand-in: what the student changed after it, and what was confirmed (numberedHandIn).
 */
async function withSaved(db, a, answers, useSaved) {
  if (!useSaved.length) return answers;
  const served = new Set((json(a.served_question_ids) ?? []).map(Number));
  const given = new Map(answers.map((x) => [x.question_id, x]));
  if (given.size !== answers.length) return answers; // a question twice: refused below, as always
  const [rows] = await db.execute('SELECT question_id, response, self_report FROM test_live_answers WHERE attempt_id = ?', [a.id]);
  const saved = new Map(asHandIn(rows).map((r) => [Number(r.question_id), r]));
  const emptied = new Set(rows.filter((r) => !r.self_report && !isAnswered(json(r.response))).map((r) => Number(r.question_id)));
  for (const qid of useSaved) {
    const s = saved.get(qid); const g = given.get(qid);
    if (!served.has(qid)) continue;
    if (emptied.has(qid)) given.delete(qid);
    if (!s) continue;
    const same = g && (g.self_report ?? null) === (s.self_report ?? null) && isDeepStrictEqual(g.response ?? null, s.response);
    if (!same) given.set(qid, { ...s, question_id: qid });
  }
  return [...given.values()];
}

/**
 * The student hands in. { result, ended }: ended says the server had already decided to hand this test in (the
 * chances to leave the window are used up): then the saved answers count, not what the page sends now.
 * When SQL answers cannot be checked: SQL_GRADING_UNAVAILABLE, the test keeps running and the answers are kept.
 * page: only the page in use hands in what it shows (TEST_MOVED). savedOnly: any page the test is still open on, once the
 * time is up; what is saved counts, nothing from that page. The device in use may be switched off by then.
 * timeLimit: the time (in seconds) after which the page's timer handed in. A teacher may have added time since: TEST_RUNNING.
 * no: the page's number of this hand-in, from the same count as its answers (numbered).
 */
export async function handIn(userId, attemptId, answers, useSaved = [], { page = null, savedOnly = false, timeLimit = null, no = null } = {}) {
  const number = numberedHandIn(Number(attemptId), page, no);
  const a = await attemptRow(Number(attemptId));
  const mine = a && a.user_id === userId && a.status === 'in_progress' && isMonitoredTest(a.kind, a.test_pool);
  if (mine && chancesUsed(a)) {
    const result = await handInLeftWindow(a);
    if (result) return { result, ended: true };
  }
  const mayHandIn = (now) => {
    if (savedOnly ? !timeIsUp(now) : !isActive(now, page)) throw savedOnly ? stillRunning(now) : testMoved();
    if (!savedOnly && timeLimit != null && limitOf(now) > timeLimit && !timeIsUp(now)) throw stillRunning(now);
  };
  if (mine) mayHandIn(a);
  // What is saved is read again when the attempt is locked (assessmentService.handInNow).
  const list = !mine ? answers : (db) => (savedOnly || number.late() ? savedAnswers(db, a.id) : withSaved(db, a, answers, [...useSaved, ...number.newer()]));
  try {
    return { result: await assessmentService.submitAttempt(userId, Number(attemptId), list, mine ? { mayHandIn } : {}), ended: false };
  } catch (err) {
    if (isSqlUnavailable(err) && mine && (savedOnly || await keepAnswers(a, list, page, number).catch((e) => { if (e.code === 'TEST_MOVED') throw e; return false; }))) {
      err.message = "We couldn't finish checking your answer. Your answers are saved. Please try again.";
    }
    throw err;
  }
}

/** The time of a test in seconds, with what a teacher added. null: not timed. */
const limitOf = (a) => (a.time_limit_seconds == null ? null : Number(a.time_limit_seconds) + Number(a.extra_seconds ?? 0));
const stillRunning = (a) => Object.assign(ApiError.conflict('This test is still running.'), { code: 'TEST_RUNNING', time_limit_seconds: limitOf(a) });
const handedIn = () => ApiError.conflict('This test has already been handed in.');
/** It has run out (the server's clock). */
const timeIsUp = (a) => limitOf(a) != null && new Date(a.started_at).getTime() + limitOf(a) * 1000 <= Date.now();

/** Moving to a question (no answer change) only updates "question x of n". */
export async function reportPosition(user, { attemptId, index, page }) {
  const a = await ownActiveAttempt(user.id, { attemptId, page });
  if (a.status !== 'in_progress' || !Number.isInteger(index)) return;
  touch(a.id, { index });
  await track(a, 'viewing', { index });
}

const FOCUS = { lost: 'focus_lost', regained: 'focus_regained' };
export async function reportFocus(user, { attemptId, state, via, page }) {
  const a = await ownActiveAttempt(user.id, { attemptId, page });
  if (a.status !== 'in_progress' || !FOCUS[state]) return;
  touch(a.id);
  await track(a, FOCUS[state], { via: ['visibility', 'blur'].includes(via) ? via : 'blur' });
}

export async function reportIdle(user, { attemptId, state, seconds, page }) {
  const a = await ownActiveAttempt(user.id, { attemptId, page });
  if (a.status !== 'in_progress' || !['idle', 'active'].includes(state)) return;
  if (state === 'active') touch(a.id);
  await track(a, state, state === 'idle' ? { seconds: Math.max(IDLE_AFTER_SECONDS, Math.round(Number(seconds) || IDLE_AFTER_SECONDS)) } : null);
}

/** The student's last test socket closed while the test still runs. */
export async function reportDisconnect(userId, attemptId) {
  const a = await attemptRow(Number(attemptId));
  if (!a || a.user_id !== userId || a.status !== 'in_progress') return;
  if (online(a.id)) return; // another tab of theirs still has it open
  await track(a, 'disconnected');
}

// ---------- class-fix Part 4: tab-switch policy (class tests only) ----------

/** The page must be hidden longer than this for a switch to count. */
export const AWAY_MIN_MS = 2000;
/** Admin notifications for strikes; notificationService fills these in (no import cycle). */
export const strikeHooks = { warned: async () => {}, autoSubmitted: async () => {}, reset: async () => {} };

async function maxWarnings(a) {
  const [[ct]] = await pool.execute('SELECT max_warnings FROM class_tests WHERE id = ?', [a.class_test_id]);
  return ct ? Number(ct.max_warnings) : 2;
}

export async function tabPolicy(attemptId) {
  const a = await attemptRow(Number(attemptId));
  if (!a || a.kind !== 'class_test') return null;
  return { count: Number(a.tab_switches ?? 0), max: await maxWarnings(a), min_away_ms: AWAY_MIN_MS };
}

/** Where the last 'focus_lost' event says the page went away, if it has not come back since. */
async function lastAwaySince(attemptId) {
  const [[e]] = await pool.execute(
    "SELECT type, created_at FROM test_events WHERE attempt_id = ? AND type IN ('focus_lost', 'focus_regained') ORDER BY id DESC LIMIT 1", [attemptId]);
  return e?.type === 'focus_lost' ? new Date(e.created_at).getTime() : null;
}

/**
 * The student's page came back after being hidden for `ms`. Counted on the server per attempt:
 * strikes 1..max are warnings, the next one auto-submits through the normal grader.
 * Returns { counted, count, max, auto_submitted }.
 */
export async function reportAway(user, { attemptId, ms, page }) {
  const a = await ownActiveAttempt(user.id, { attemptId, page });
  if (a.kind !== 'class_test' || a.status !== 'in_progress') return { counted: false };
  let away = Math.round(Number(ms));
  if (!Number.isFinite(away) || away < 0) return { counted: false };
  // If the server saw the page leave, its own clock caps the claim (a 1 s switch stays 1 s).
  const since = await lastAwaySince(a.id);
  if (since != null) away = Math.min(away, Date.now() - since + 1000);
  const max = await maxWarnings(a);
  if (away <= AWAY_MIN_MS) return { counted: false, count: Number(a.tab_switches ?? 0), max };
  const [u] = await pool.execute(
    "UPDATE assessment_attempts SET tab_switches = tab_switches + 1 WHERE id = ? AND status = 'in_progress' AND (active_page IS NULL OR active_page = ?)", [a.id, page ?? '']);
  if (!u.affectedRows) { await ownActiveAttempt(user.id, { attemptId, page }); return { counted: false }; } // moved to another page, or handed in, at this moment
  const [[c]] = await pool.execute('SELECT tab_switches FROM assessment_attempts WHERE id = ?', [a.id]);
  const count = Number(c.tab_switches);
  const name = `${a.first_name ?? ''} ${a.last_name ?? ''}`.trim() || a.email;
  const seconds = Math.round(away / 100) / 10;
  if (count <= max) {
    await track(a, 'tab_switch', { count, of: max, seconds });
    io?.to(attemptRoom(a.id)).emit('test:warning', { attempt_id: a.id, count, max });
    await strikeHooks.warned({ attempt: a, name, count, max, title: a.class_test_title }).catch((err) => console.error('[live] strike notify failed:', err.message));
    return { counted: true, count, max, auto_submitted: false };
  }
  // Chances used up: submit what they have. If that fails now, chancesUsed() keeps the answers as they are and
  // the server's own tick hands the test in (submitExpired).
  const result = await handInLeftWindow({ ...a, tab_switches: count });
  return { counted: true, count, max, auto_submitted: Boolean(result) };
}

/** The student has left the window more often than allowed: the test is over, whether or not it is graded yet. */
const chancesUsed = (a) => a.kind === 'class_test' && Number(a.tab_switches ?? 0) > Number(a.class_test_max_warnings ?? 2);

/** Hands in the saved answers like "End test", with its own reason. null when it was already handed in. */
async function handInLeftWindow(a) {
  const count = Number(a.tab_switches); const max = Number(a.class_test_max_warnings ?? 2);
  let result = null;
  try {
    result = await assessmentService.submitAttempt(a.user_id, a.id, (db) => savedAnswers(db, a.id), {
      mayHandIn: (now) => { if (Number(now.tab_switches) <= max) throw stillRunning(now); }, // a teacher set the warnings back
    });
  } catch (err) {
    if (err?.statusCode !== 409) throw err; // already submitted, or it goes on: nothing more to do
    return null;
  }
  await pool.execute("UPDATE assessment_attempts SET ended_reason = 'left_window' WHERE id = ? AND COALESCE(ended_reason, '') <> 'not_accepted'", [a.id]);
  await track(a, 'auto_submitted', { reason: 'left_window', count, of: max, answered: result?.answered_count ?? 0, score_pct: result?.overall_pct ?? null });
  tellPages(a.id, 'test:ended', { attempt_id: a.id, reason: 'left_window', count, max });
  const name = `${a.first_name ?? ''} ${a.last_name ?? ''}`.trim() || a.email;
  await strikeHooks.autoSubmitted({ attempt: a, name, count, max, title: a.class_test_title }).catch((err) => console.error('[live] strike notify failed:', err.message));
  await clearPresence(a.id);
  return result;
}

/** What the server holds of a running test, as a hand-in. An answer no page could have sent (saved by an older version) counts as none. */
async function savedAnswers(db, attemptId) {
  const [rows] = await db.execute('SELECT question_id, response, self_report FROM test_live_answers WHERE attempt_id = ?', [attemptId]);
  return asHandIn(rows);
}
function asHandIn(rows) {
  return rows.map((r) => (r.self_report === UNSURE ? { question_id: r.question_id, response: null, self_report: UNSURE }
    : { question_id: r.question_id, response: json(r.response) }))
    .filter((r) => r.self_report || (isAnswered(r.response) && !responseProblem(r.response)));
}

/** Admin: set a running class-test attempt's switch count back to 0 (logged as an event). */
export async function resetWarnings(admin, attemptId) {
  const a = await attemptRow(Number(attemptId));
  if (!a || a.kind !== 'class_test') throw ApiError.notFound('Class test attempt not found');
  if (a.status !== 'in_progress') throw ApiError.conflict('This test has already finished');
  const before = Number(a.tab_switches ?? 0);
  const [u] = await pool.execute("UPDATE assessment_attempts SET tab_switches = 0 WHERE id = ? AND status = 'in_progress'", [a.id]);
  if (!u.affectedRows) throw ApiError.conflict('This test has already finished'); // at this moment
  await track(a, 'warnings_reset', { by: admin.email, from: before }, admin.id);
  const max = await maxWarnings(a);
  io?.to(attemptRoom(a.id)).emit('test:warnings-reset', { attempt_id: a.id, count: 0, max });
  return buildCard(a.id);
}

// ---------- REST hooks ----------

export async function onStarted(attemptId, resumed) {
  await tellOlderPages(Number(attemptId)).catch((err) => console.error('[live] older pages not told:', err.message)); // their next message is refused anyway
  await track(Number(attemptId), resumed ? 'resumed' : 'started');
}

export async function onSubmitted(attemptId, result) {
  await track(Number(attemptId), 'submitted', { score_pct: result?.overall_pct ?? null, ...(result?.late ? { late: true, late_by_seconds: result.late_by_seconds } : {}) });
  await clearPresence(attemptId);
  tellOlder(Number(attemptId), 'test:ended', { attempt_id: Number(attemptId), reason: 'submitted' });
}

// ---------- admin actions (both logged as events with the admin as actor) ----------

export async function addTime(admin, attemptId, minutes) {
  const m = Math.round(Number(minutes));
  if (!Number.isFinite(m) || m < 1 || m > MAX_ADD_MINUTES) throw ApiError.badRequest(`Add between 1 and ${MAX_ADD_MINUTES} minutes`);
  const a = await attemptRow(Number(attemptId));
  if (!a || !isMonitoredTest(a.kind, a.test_pool)) throw ApiError.notFound('Test not found');
  if (a.status !== 'in_progress') throw ApiError.conflict('This test has already finished');
  if (a.time_limit_seconds == null) throw ApiError.badRequest('This test is not timed');
  const [u] = await pool.execute("UPDATE assessment_attempts SET extra_seconds = extra_seconds + ? WHERE id = ? AND status = 'in_progress'", [m * 60, a.id]);
  if (!u.affectedRows) throw ApiError.conflict('This test has already finished'); // at this moment
  await track(a, 'time_added', { minutes: m, by: admin.email }, admin.id);
  const card = await buildCard(a.id);
  tellPages(a.id, 'test:time', { attempt_id: a.id, time_limit_seconds: card.time_limit_seconds, added_minutes: m });
  return card;
}

/**
 * class-tests: a class-test attempt whose time ran out while the student's tab was closed (so the
 * runner never auto-submitted) is submitted from its live answers, like "End test" does. The same for one whose
 * chances to leave the window are used up but which could not be graded then. Throws when it cannot be graded
 * now: the attempt keeps running and the next tick tries again.
 */
export async function submitExpired(attemptId) {
  const a = await attemptRow(Number(attemptId));
  if (!a || a.status !== 'in_progress') return null;
  if (chancesUsed(a)) return handInLeftWindow(a);
  let result;
  try {
    result = await assessmentService.submitAttempt(a.user_id, a.id, (db) => savedAnswers(db, a.id), {
      mayHandIn: (now) => { if (!timeIsUp(now)) throw stillRunning(now); }, // a teacher added time
    });
  } catch (err) {
    if (err?.statusCode === 409) return null; // the runner's own auto-submit got there first, or it goes on
    throw err;
  }
  await pool.execute("UPDATE assessment_attempts SET ended_reason = 'time_up' WHERE id = ? AND COALESCE(ended_reason, '') <> 'not_accepted'", [a.id]);
  await track(a, 'time_up', { answered: result.answered_count ?? 0, score_pct: result.overall_pct });
  tellPages(a.id, 'test:ended', { attempt_id: a.id, reason: 'time_up' });
  await clearPresence(a.id);
  return result;
}

export async function endTest(admin, attemptId) {
  const a = await attemptRow(Number(attemptId));
  if (!a || !isMonitoredTest(a.kind, a.test_pool)) throw ApiError.notFound('Test not found');
  if (a.status !== 'in_progress') throw ApiError.conflict('This test has already finished');
  // The normal submit path grades it (grader unchanged), so mastery/evaluation results stay consistent. It also saves
  // who ended the test, in the same transaction.
  const result = await assessmentService.submitAttempt(a.user_id, a.id, (db) => savedAnswers(db, a.id), { endedBy: admin.id }).catch((err) => {
    if (isSqlUnavailable(err)) err.message = 'The answers could not be checked just now. The test is still running and nothing is lost. Please press End test again.';
    throw err;
  });
  await track(a, 'ended_by_admin', { by: admin.email, answered: result.answered_count ?? 0, score_pct: result.overall_pct }, admin.id);
  tellPages(a.id, 'test:ended', { attempt_id: a.id });
  await clearPresence(a.id);
  return buildCard(a.id);
}
