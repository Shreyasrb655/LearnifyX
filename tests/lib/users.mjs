// Test people. Each test makes its own; every email ends in @test.local and the database is thrown away.
import assert from 'node:assert/strict';
import { TEST_ADMIN_CODE } from './env.mjs';
import { pool as makePool } from './db.mjs';
import { api } from './client.mjs';

let shared = null;
/** The test process's own connection pool to the test database. */
export const db = () => (shared ??= makePool({}));
/** Reads from another test database from now on (a test with a database of its own). */
export const useDb = (pool) => { shared = pool; };
export const closeDb = async () => { await shared?.end(); shared = null; };

export const PASSWORD = 'Test@12345';
let n = 0;
const run = `${process.pid.toString(36)}${Date.now().toString(36).slice(-4)}`;
export const unique = (tag = 'u') => `${tag}${run}${(n += 1).toString(36)}`.toLowerCase();

export function studentForm(over = {}) {
  const id = unique('s');
  return { first_name: 'Test', last_name: 'Student', email: `${id}@test.local`, password: PASSWORD, age: 20, usn: id.toUpperCase().slice(0, 20), branch: 'ISE', semester: 4, ...over };
}

/**
 * A registered, signed-in student: { id, email, token, password, device_id }.
 * cleared (default): past the evaluation gate, as a student who took the evaluation earlier.
 */
export async function student({ cleared = true, ageDays = 0, ...over } = {}) {
  const form = studentForm(over);
  const r = await api('POST', '/auth/register', { body: form });
  assert.equal(r.status, 201, r.text);
  const { user, token, device_id } = r.json.data;
  if (cleared) await db().execute("UPDATE users SET evaluation_cleared_at = NOW(), evaluation_cleared_by = 'history' WHERE id = ?", [user.id]);
  if (ageDays) await db().execute('UPDATE users SET created_at = ? WHERE id = ?', [new Date(Date.now() - ageDays * 86400e3), user.id]);
  return { id: user.id, email: form.email, password: form.password, name: `${form.first_name} ${form.last_name}`, token, device_id };
}

/** Signs a user in again, on their registered device unless told otherwise. Returns the raw response. */
export const signIn = (u, over = {}) => api('POST', '/auth/login', { body: { email: u.email, password: u.password, device_id: u.device_id, device: 'Test device', ...over } });

export async function admin(over = {}) {
  const form = { role: 'ADMIN', first_name: 'Test', last_name: 'Teacher', email: `${unique('t')}@test.local`, password: PASSWORD, admin_access_code: TEST_ADMIN_CODE, ...over };
  const r = await api('POST', '/auth/register', { body: form });
  assert.equal(r.status, 201, r.text);
  return { id: r.json.data.user.id, email: form.email, password: form.password, token: r.json.data.token };
}

/** A JSON column's value: TiDB's driver returns it already parsed, MariaDB returns the text. */
export const fromJson = (v) => (typeof v === 'string' ? JSON.parse(v) : v);

/** The right answer for a question, built from the stored key (the stand-in for a student who can solve it). */
export async function rightAnswer(questionId) {
  const [[q]] = await db().execute('SELECT qtype, correct, presentation FROM assessment_questions WHERE id = ?', [questionId]);
  const key = fromJson(q.correct);
  if (q.qtype !== 'task') return key;
  const kind = fromJson(q.presentation).task;
  return { task: kind, ...({ agent_run: { actions: key.actions }, search_order: { expand: key.expand, path: key.path }, normalise: { tables: key.tables }, sql_query: { sql: key.sql } })[kind] };
}

/**
 * A serious but wrong response (phase 1A): a real attempt by the evaluation's rule, worth 0 marks.
 * Before phase 1A this was a one-click fragment; fragmentAnswer() keeps that shape.
 */
export async function wrongAnswer(questionId) {
  const [[q]] = await db().execute('SELECT qtype, correct, presentation FROM assessment_questions WHERE id = ?', [questionId]);
  const key = fromJson(q.correct); const p = fromJson(q.presentation);
  if (q.qtype === 'task') {
    if (p.task === 'agent_run') return { task: 'agent_run', actions: key.actions[0] === 'Suck' ? ['Forward', 'Forward'] : ['Suck', 'Suck'] };
    if (p.task === 'search_order') return { task: 'search_order', expand: [key.expand.at(-1), key.expand.at(-2)], path: [] };
    if (p.task === 'normalise') return { task: 'normalise', tables: [[...p.attrs]] }; // "no split needed"
    return { task: 'sql_query', sql: `SELECT ${Array(key.columns + 1).fill('1').join(', ')} FROM ${p.tables[0].name}` };
  }
  if (q.qtype === 'numeric') {
    if (!p?.slider) return { value: Number(key.value) + 1000 };
    const { min, max } = p.slider; // the end of the slider farthest from the answer
    return Math.abs(max - key.value) > Math.abs(key.value - min) ? max : min;
  }
  if (Array.isArray(key)) return [...key].reverse().slice(0, 1);
  return key === 'A' ? 'B' : 'A';
}

/** A one-click fragment: started, not a real attempt (phase 1A). Counted by topic and class tests, not by the evaluation. */
export async function fragmentAnswer(questionId) {
  const [[q]] = await db().execute('SELECT qtype, presentation FROM assessment_questions WHERE id = ?', [questionId]);
  const p = fromJson(q.presentation);
  if (q.qtype !== 'task') return p?.slider ? p.slider.max + p.slider.step : ['ZZ'];
  return { agent_run: () => ({ task: 'agent_run', actions: ['Suck'] }), search_order: () => ({ task: 'search_order', expand: [p.start], path: [] }),
    normalise: () => ({ task: 'normalise', tables: [[p.attrs[0]]] }), sql_query: () => ({ task: 'sql_query', sql: 'SELECT 1' }) }[p.task]();
}

/** Answers for served questions: right(i) decides per question (true, false or 'fragment'); null leaves it unanswered. */
export async function answersFor(questions, right = () => true) {
  const out = [];
  for (const [i, q] of questions.entries()) {
    const r = right(i, q);
    if (r === null) continue;
    const response = r === 'fragment' ? await fragmentAnswer(q.question_id) : r ? await rightAnswer(q.question_id) : await wrongAnswer(q.question_id);
    out.push({ question_id: q.question_id, response, time_taken: 30 });
  }
  return out;
}

/** Every question right as the page sends it: a slider's answer is the position nearest to the stored value. */
export const allRight = async (questions) => (await answersFor(questions)).map((a, i) => {
  const slider = questions[i].presentation?.slider;
  return slider ? { ...a, response: slider.min + Math.round((a.response.value - slider.min) / slider.step) * slider.step } : a;
});
