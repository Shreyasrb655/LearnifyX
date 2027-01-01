import { randomInt } from 'node:crypto';
import pool from '../config/database.js';
import { withTransaction } from '../utils/transaction.js';
import { ApiError } from '../utils/ApiError.js';
import { markEvaluationCleared, forgetEvaluationGate } from './evaluationGate.js';
import { BAND, LEVEL_NAME, PER_TOPIC, doneTopics, levelsOf, nextQuestion } from '../subjectEvaluation/rules.js';
import { SUBJECTS, ideaOf, isAnswer, isRight, questionFor } from '../subjectEvaluation/tasks.js';

// The new evaluation test: one per subject, in its own table. Nothing here is read by mastery, knowledge tracing, XP or
// the at-risk model, so its result can not become part of the learning score. A lesson asks it for one thing: the level.
// Off unless SUBJECT_EVALUATION=on. Then no route exists, no table is made and nothing below is ever called.
export const SUBJECT_EVALUATION = process.env.SUBJECT_EVALUATION === 'on';

let ready = null;
/** The table of this demo. Before the feature goes live it becomes a numbered migration. */
export const ensureTable = () => (ready ??= pool.query(
  `CREATE TABLE IF NOT EXISTS subject_evaluations (
     id INT AUTO_INCREMENT PRIMARY KEY, user_id INT NOT NULL, subject_id INT NOT NULL, seed INT NOT NULL,
     status VARCHAR(12) NOT NULL DEFAULT 'in_progress', topic_ids TEXT NOT NULL, answers TEXT NOT NULL, levels TEXT NULL,
     started_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP, completed_at DATETIME NULL,
     KEY idx_se_user (user_id, subject_id, status)) DEFAULT CHARSET=utf8mb4`).catch((err) => { ready = null; throw err; }));

const json = (v) => (v == null ? null : typeof v === 'string' ? JSON.parse(v) : v);

/** The student's own subjects that have the new evaluation, with their topics in the order of the course. */
async function subjectsOf(userId, conn = pool) {
  const [rows] = await conn.query(
    `SELECT s.id AS subject_id, s.name AS subject, t.id, t.name FROM users u
       JOIN subjects s ON s.branch = u.branch AND s.semester = u.semester JOIN topics t ON t.subject_id = s.id
      WHERE u.id = ? AND s.name IN (?) ORDER BY s.name, t.order_index, t.id`, [userId, Object.keys(SUBJECTS)]);
  const out = new Map();
  for (const r of rows) {
    if (!SUBJECTS[r.subject][r.name]) continue; // a topic without questions is not asked and gets no level
    if (!out.has(r.subject_id)) out.set(r.subject_id, { id: r.subject_id, name: r.subject, topics: [] });
    out.get(r.subject_id).topics.push({ id: r.id, name: r.name });
  }
  return [...out.values()];
}
export const hasSubjectEvaluation = async (userId) => (await subjectsOf(userId)).length > 0;

/** What the page sees: the next question without its answer and without the seed it was made from, never whether the last one was right. */
function view(row, subject) {
  const ids = json(row.topic_ids); const answers = json(row.answers); const next = nextQuestion(ids, answers);
  const name = (id) => subject.topics.find((t) => t.id === id)?.name;
  const base = { id: row.id, subject_id: subject.id, subject: subject.name, answered: answers.length, topics_total: ids.length, topics_done: doneTopics(ids, answers), topic_names: ids.map(name), status: row.status };
  if (row.status === 'completed') return { ...base, result: resultOf(row, subject) };
  return { ...base, question: { topic: name(next.topic), no: next.no + 1, of: PER_TOPIC, ...questionFor(name(next.topic), next.no, row.seed) } };
}
function resultOf(row, subject) {
  const levels = json(row.levels); const answers = json(row.answers); const ids = json(row.topic_ids);
  return { completed_at: row.completed_at, topics: subject.topics.filter((t) => ids.includes(t.id)).map((t) => { const mine = answers.filter((a) => a.topic === t.id); const idea = (a, n) => ideaOf(t.name, n);
    return { topic_id: t.id, name: t.name, level: levels[t.id], level_name: LEVEL_NAME[levels[t.id]], right: mine.filter((a) => a.mark === 'right').length, asked: mine.length, known: mine.map((a, n) => (a.mark === 'right' ? idea(a, n) : null)).filter(Boolean), learn: mine.map((a, n) => (a.mark === 'right' ? null : idea(a, n))).filter(Boolean) }; }) };
}

export async function overview(userId) {
  await ensureTable();
  const subjects = await subjectsOf(userId);
  const [rows] = await pool.query('SELECT * FROM subject_evaluations WHERE user_id = ? ORDER BY id', [userId]);
  return { subjects: subjects.map((s) => { const mine = rows.filter((r) => r.subject_id === s.id); const open = mine.findLast((r) => r.status === 'in_progress'); const done = mine.findLast((r) => r.status === 'completed');
    return { id: s.id, name: s.name, topics: s.topics.length, max_questions: s.topics.length * PER_TOPIC, state: open ? 'in_progress' : done ? 'done' : 'new', answered: open ? json(open.answers).length : 0, result: done ? resultOf(done, s) : null }; }) };
}

async function subjectFor(userId, subjectId, conn) {
  const s = (await subjectsOf(userId, conn)).find((x) => x.id === Number(subjectId));
  if (!s) throw ApiError.notFound('This subject has no evaluation test for you');
  return s;
}

/** Starts the test, or goes on with the one that is open. Two tabs get the same test. */
export async function start(userId, subjectId) {
  await ensureTable();
  return withTransaction(async (conn) => {
    await conn.execute('SELECT id FROM users WHERE id = ? FOR UPDATE', [userId]);
    const s = await subjectFor(userId, subjectId, conn);
    const [[open]] = await conn.execute("SELECT * FROM subject_evaluations WHERE user_id = ? AND subject_id = ? AND status = 'in_progress' ORDER BY id DESC LIMIT 1", [userId, s.id]);
    if (open) return view(open, s);
    const [ins] = await conn.execute('INSERT INTO subject_evaluations (user_id, subject_id, seed, topic_ids, answers) VALUES (?, ?, ?, ?, ?)', [userId, s.id, randomInt(1, 2 ** 31 - 1), JSON.stringify(s.topics.map((t) => t.id)), '[]']);
    const [[row]] = await conn.execute('SELECT * FROM subject_evaluations WHERE id = ?', [ins.insertId]);
    return view(row, s);
  });
}

async function complete(conn, row, answers, userId) {
  const levels = levelsOf(json(row.topic_ids), answers);
  await conn.execute("UPDATE subject_evaluations SET status = 'completed', answers = ?, levels = ?, completed_at = NOW() WHERE id = ?", [JSON.stringify(answers), JSON.stringify(levels), row.id]);
  await markEvaluationCleared(conn, userId); // the lessons open, as after the present evaluation
}

async function locked(conn, userId, id) {
  const [[row]] = await conn.execute('SELECT * FROM subject_evaluations WHERE id = ? FOR UPDATE', [id]);
  if (!row || row.user_id !== userId) throw ApiError.notFound('Evaluation test not found');
  return { row, s: await subjectFor(userId, row.subject_id, conn) };
}

/**
 * One answer. answered: how many answers the page knew of. If the server has more, this one was sent twice or comes from an
 * old tab: nothing is saved and the page gets the question that is really next (changed: true).
 */
export async function answer(userId, id, { answered, response, unsure }) {
  await ensureTable();
  return withTransaction(async (conn) => {
    const { row, s } = await locked(conn, userId, id); const answers = json(row.answers);
    if (row.status !== 'in_progress' || answered !== answers.length) return { ...view(row, s), changed: true };
    const ids = json(row.topic_ids); const next = nextQuestion(ids, answers); const name = s.topics.find((t) => t.id === next.topic).name; let mark = 'unsure';
    if (unsure !== true) { if (!isAnswer(questionFor(name, next.no, row.seed), response)) throw ApiError.badRequest('Give an answer first, or press "I don\'t know this"'); mark = isRight(name, next.no, row.seed, response) ? 'right' : 'wrong'; }
    answers.push({ topic: next.topic, mark, ...(mark === 'unsure' ? {} : { response }) });
    if (nextQuestion(ids, answers)) await conn.execute('UPDATE subject_evaluations SET answers = ? WHERE id = ?', [JSON.stringify(answers), row.id]); else await complete(conn, row, answers, userId);
    const [[now]] = await conn.execute('SELECT * FROM subject_evaluations WHERE id = ?', [row.id]);
    return view(now, s);
  });
}

/**
 * Ends the test early. Topics that were not reached count as "doesn't know it yet". answered: the number of answers the student saw when
 * they confirmed it. If another tab has gone on since then, nothing ends: the page gets the newest state (changed: true) and asks again.
 */
export async function finish(userId, id, answered) {
  await ensureTable();
  return withTransaction(async (conn) => { const { row, s } = await locked(conn, userId, id); const answers = json(row.answers); if (row.status === 'in_progress') { if (answered !== answers.length) return { ...view(row, s), changed: true }; await complete(conn, row, answers, userId); } const [[now]] = await conn.execute('SELECT * FROM subject_evaluations WHERE id = ?', [row.id]); return view(now, s); });
}

/** { topic id: "Average", … } from the newest finished tests. The pages show it where there is no learning score yet. */
export async function levelsNow(userId) {
  await ensureTable();
  const [rows] = await pool.query("SELECT levels FROM subject_evaluations WHERE user_id = ? AND status = 'completed' ORDER BY id", [userId]);
  return Object.fromEntries(Object.entries(Object.assign({}, ...rows.map((r) => json(r.levels)))).map(([id, l]) => [id, LEVEL_NAME[l]]));
}

/** The level of one topic from the newest finished test: { level, band } or null. It counts until the student takes a topic test there. */
export async function teachingLevel(userId, topicId) {
  if (!SUBJECT_EVALUATION) return null;
  await ensureTable();
  const [rows] = await pool.execute(
    `SELECT e.levels FROM subject_evaluations e WHERE e.user_id = ? AND e.status = 'completed'
       AND NOT EXISTS (SELECT 1 FROM assessment_attempts a WHERE a.user_id = e.user_id AND a.kind = 'topic' AND a.topic_id = ? AND a.status = 'completed' AND a.completed_at >= e.completed_at)
     ORDER BY e.id DESC`, [userId, topicId]);
  for (const r of rows) { const level = json(r.levels)?.[topicId]; if (level) return { level, name: LEVEL_NAME[level], band: BAND[level] }; }
  return null;
}
export const afterCommit = (userId) => forgetEvaluationGate(userId);
