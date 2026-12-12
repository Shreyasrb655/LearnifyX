import pool from '../config/database.js';
import { textOf } from '../utils/text.js';
import { ApiError } from '../utils/ApiError.js';

// logic-fixes 3.4: teacher -> student messages during a live test, to one student (attempt_id) or to
// everyone in a class test (class_test_id, so a late joiner gets it too). Students cannot reply.
// Rows live only as long as the test does. The text is stored as typed and is escaped where it is
// shown (React renders it as text, never as HTML).

export const MAX_MESSAGE = 300;

export function cleanMessage(body) {
  // eslint-disable-next-line no-control-regex
  const text = textOf(body).replace(/[\u0000-\u0009\u000B-\u001F\u007F]/g, ' ').trim();
  if (!text) throw ApiError.badRequest('Write a message first');
  if (text.length > MAX_MESSAGE) throw ApiError.badRequest(`A message can be at most ${MAX_MESSAGE} characters`);
  return text;
}

/** The messages one attempt can see, oldest first, with its own delivered/seen times. */
export async function messagesFor(attempt) {
  const [rows] = await pool.execute(
    `SELECT m.id, m.attempt_id, m.body, m.created_at, r.delivered_at, r.seen_at
       FROM test_messages m
       LEFT JOIN test_message_receipts r ON r.message_id = m.id AND r.attempt_id = ?
      WHERE m.attempt_id = ? OR (m.attempt_id IS NULL AND m.class_test_id = ?)
      ORDER BY m.id`,
    [attempt.id, attempt.id, attempt.class_test_id ?? 0]);
  return rows.map((r) => ({ id: r.id, body: r.body, at: r.created_at, to_all: r.attempt_id == null, delivered_at: r.delivered_at, seen_at: r.seen_at }));
}

export async function addMessage({ senderId, attemptId = null, classTestId = null, body }) {
  const [ins] = await pool.execute(
    'INSERT INTO test_messages (class_test_id, attempt_id, sender_id, body) VALUES (?, ?, ?, ?)',
    [classTestId, attemptId, senderId, body]);
  return { id: ins.insertId, body, at: new Date(), to_all: attemptId == null, delivered_at: null, seen_at: null };
}

export async function markReceipts(attemptId, ids, state) {
  const now = new Date();
  for (const id of ids) {
    await pool.execute(
      `INSERT INTO test_message_receipts (message_id, attempt_id, delivered_at, seen_at) VALUES (?, ?, ?, ?)
       ON DUPLICATE KEY UPDATE delivered_at = COALESCE(delivered_at, VALUES(delivered_at)), seen_at = COALESCE(seen_at, VALUES(seen_at))`,
      [id, attemptId, now, state === 'seen' ? now : null]);
  }
}

export async function clearAttemptMessages(attemptId) {
  await pool.execute('DELETE FROM test_message_receipts WHERE attempt_id = ?', [attemptId]);
  await pool.execute('DELETE FROM test_messages WHERE attempt_id = ?', [attemptId]);
}

export async function clearClassTestMessages(classTestId) {
  await pool.execute('DELETE FROM test_message_receipts WHERE message_id IN (SELECT id FROM test_messages WHERE class_test_id = ?)', [classTestId]);
  await pool.execute('DELETE FROM test_messages WHERE class_test_id = ?', [classTestId]);
}
