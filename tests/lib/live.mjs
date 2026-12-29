// Socket.IO helpers for the live-test suite.
import { createRequire } from 'node:module';
import path from 'node:path';
import { BACKEND } from './env.mjs';
import { ok } from './client.mjs';
import { db } from './users.mjs';

const { io } = createRequire(path.join(BACKEND, 'package.json'))('socket.io-client');
const open = new Set();

/** Connects as this token's user; resolves once connected, rejects with the server's reason. */
export function connect(token, { base = process.env.TEST_API_URL, ...options } = {}) {
  const s = io(base, { auth: { token }, transports: ['websocket'], reconnection: false, forceNew: true, ...options });
  open.add(s);
  s.seen = [];
  s.onAny((event, payload) => s.seen.push({ event, payload }));
  return new Promise((res, rej) => { s.once('connect', () => res(s)); s.once('connect_error', (e) => { s.close(); rej(e); }); });
}
export const closeSockets = () => { for (const s of open) s.close(); open.clear(); };

export const ask = (s, event, payload) => new Promise((res) => s.timeout(8000).emit(event, payload, (err, r) => res(err ? { ok: false, message: 'timeout' } : r)));

/** Resolves with the payload of the first event (past or coming) that satisfies `pred`. */
export function until(s, event, pred = () => true, { ms = 8000, from = 0 } = {}) {
  const old = s.seen.slice(from).find((e) => e.event === event && pred(e.payload));
  if (old) return Promise.resolve(old.payload);
  return new Promise((res, rej) => {
    const on = (p) => { if (pred(p)) { clearTimeout(t); s.off(event, on); res(p); } };
    const t = setTimeout(() => { s.off(event, on); rej(new Error(`no matching ${event} within ${ms} ms`)); }, ms);
    s.on(event, on);
  });
}
/** The newest card the teacher's socket has for an attempt, waiting until it satisfies `pred`. */
export const card = async (monitor, attemptId, pred = () => true, opts) =>
  (await until(monitor, 'live:card', (p) => p.card.attempt_id === attemptId && pred(p.card, p.cause), opts)).card;

/** A class test over SQL (4 tasks) and ER modelling (2 tasks); starts now unless told otherwise. */
export const classTest = (a, over = {}) => ok('POST', '/admin/class-tests', { token: a.token, body: {
  title: 'Week 5 check', subject_id: 410, topic_ids: [42, 43], task_count: 4, duration_minutes: 10, starts_at: new Date().toISOString(), branch: 'ISE', semester: 4, ...over } });

/** The window of a class test closes: its results are open. Returns what the student u is told about the attempt now. */
export async function openResults(ct, u, attemptId) {
  await db().execute('UPDATE class_tests SET starts_at = starts_at - INTERVAL 1 DAY WHERE id = ?', [ct.id]);
  return ok('GET', `/assessments/${attemptId}`, { token: u.token });
}
