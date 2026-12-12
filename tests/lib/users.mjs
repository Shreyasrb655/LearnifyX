// Test people. Each test makes its own; every email ends in @test.local and the database is thrown away.
import assert from 'node:assert/strict';
import { TEST_ADMIN_CODE } from './env.mjs';
import { pool as makePool } from './db.mjs';
import { api } from './client.mjs';

let shared = null;
/** The test process's own connection pool to the test database. */
export const db = () => (shared ??= makePool({}));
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

const J = (v) => (typeof v === 'string' ? JSON.parse(v) : v);

/** The right answer for a question, built from the stored key (the stand-in for a student who can solve it). */
export async function rightAnswer(questionId) {
  const [[q]] = await db().execute('SELECT qtype, correct, presentation FROM assessment_questions WHERE id = ?', [questionId]);
  const key = J(q.correct);
  if (q.qtype !== 'task') return key;
  const kind = J(q.presentation).task;
  return { task: kind, ...({ agent_run: { actions: key.actions }, search_order: { expand: key.expand, path: key.path }, normalise: { tables: key.tables }, sql_query: { sql: key.sql } })[kind] };
}

/** An answered but wrong response. */
export async function wrongAnswer(questionId) {
  const [[q]] = await db().execute('SELECT qtype, correct, presentation FROM assessment_questions WHERE id = ?', [questionId]);
  const key = J(q.correct);
  if (q.qtype === 'task') {
    const p = J(q.presentation);
    if (p.task === 'agent_run') return { task: 'agent_run', actions: [key.actions[0] === 'Suck' ? 'Left' : 'Suck'] };
    if (p.task === 'search_order') return { task: 'search_order', expand: [key.expand.at(-1)], path: [] };
    if (p.task === 'normalise') return { task: 'normalise', tables: [[p.attrs[0]]] };
    return { task: 'sql_query', sql: 'SELECT 1 AS wrong' };
  }
  if (q.qtype === 'numeric') return { value: Number(key.value) + 1000 };
  if (Array.isArray(key)) return [...key].reverse().slice(0, 1);
  return key === 'A' ? 'B' : 'A';
}

/** Answers for served questions: right(i) decides per question; null leaves it unanswered. */
export async function answersFor(questions, right = () => true) {
  const out = [];
  for (const [i, q] of questions.entries()) {
    const r = right(i, q);
    if (r === null) continue;
    out.push({ question_id: q.question_id, response: r ? await rightAnswer(q.question_id) : await wrongAnswer(q.question_id), time_taken: 30 });
  }
  return out;
}
