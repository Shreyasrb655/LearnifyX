import pool from '../config/database.js';
import { textOf } from '../utils/text.js';
import { ApiError } from '../utils/ApiError.js';
import { audienceIds, hooks as classTestHooks } from './classTestService.js';
import { strikeHooks } from './liveTestService.js';

/**
 * class-tests Part 3: notifications (the bell) and teacher announcements.
 * A notification is stored per user (so it is there later) and pushed live over Socket.IO to the
 * user's own room. Types: class_test_scheduled, class_test_starting, result_ready, announcement
 * (+ class_test_cancelled). ref_key makes one notification once-only per user.
 */

export const userRoom = (id) => `user:${id}`;
let io = null;
export function attachIo(server) { io = server; }

const LIST_LIMIT = 30;
const TIME_ZONE = process.env.APP_TIME_ZONE || 'Asia/Kolkata';
const when = (d) => new Intl.DateTimeFormat('en-IN', {
  timeZone: TIME_ZONE, weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', timeZoneName: 'short',
}).format(new Date(d));
const at = (d) => new Intl.DateTimeFormat('en-IN', { timeZone: TIME_ZONE, hour: 'numeric', minute: '2-digit' }).format(new Date(d));

/** Stores one notification for each user and pushes it to their open tabs. Returns how many were stored. */
export async function notify(userIds, { type, title, body = null, link = null, refKey = null }) {
  const ids = [...new Set(userIds)].filter(Number.isInteger);
  if (!ids.length) return 0;
  let stored = 0;
  const fresh = [];
  for (let i = 0; i < ids.length; i += 200) {
    const chunk = ids.slice(i, i + 200);
    // A ref_key already sent to a user is skipped (unique user_id + ref_key, INSERT IGNORE).
    const [had] = refKey ? await pool.query('SELECT user_id FROM notifications WHERE ref_key = ? AND user_id IN (?)', [refKey, chunk]) : [[]];
    const skip = new Set(had.map((r) => r.user_id));
    const todo = chunk.filter((u) => !skip.has(u));
    if (!todo.length) continue;
    const [res] = await pool.query(
      'INSERT IGNORE INTO notifications (user_id, type, title, body, link, ref_key) VALUES ?',
      [todo.map((u) => [u, type, title.slice(0, 200), body?.slice(0, 1000) ?? null, link, refKey])]);
    stored += res.affectedRows;
    fresh.push(...todo);
  }
  const payload = { type, title, body, link, created_at: new Date() };
  for (const u of fresh) io?.to(userRoom(u)).emit('notification:new', payload);
  return stored;
}

export async function listNotifications(userId, limit = LIST_LIMIT) {
  const n = Math.min(100, Math.max(1, Number(limit) || LIST_LIMIT));
  // Read oldest first and turned round here. Read newest first, TiDB's test server fails with error 8133 when another
  // notification is saved at that moment: docs/PHASE1_GITHUB_DATABASE_ERROR.md. The first read is of the index alone.
  const [ids] = await pool.execute('SELECT id FROM notifications WHERE user_id = ? ORDER BY id', [userId]);
  const newest = ids.slice(-n).map((r) => r.id);
  const [items] = newest.length ? await pool.query('SELECT id, type, title, body, link, read_at, created_at FROM notifications WHERE id IN (?) ORDER BY id', [newest]) : [[]];
  items.reverse();
  const [[c]] = await pool.execute('SELECT COUNT(*) AS n FROM notifications WHERE user_id = ? AND read_at IS NULL', [userId]);
  return { unread: Number(c.n), items: items.map((r) => ({ ...r, read: r.read_at != null })) };
}

export async function markRead(userId, id) {
  const [res] = await pool.execute('UPDATE notifications SET read_at = NOW() WHERE id = ? AND user_id = ? AND read_at IS NULL', [Number(id), userId]);
  if (!res.affectedRows) {
    const [[row]] = await pool.execute('SELECT id FROM notifications WHERE id = ? AND user_id = ?', [Number(id), userId]);
    if (!row) throw ApiError.notFound('Notification not found');
  }
  return listNotifications(userId);
}

export async function markAllRead(userId) {
  await pool.execute('UPDATE notifications SET read_at = NOW() WHERE user_id = ? AND read_at IS NULL', [userId]);
  return listNotifications(userId);
}

// ---------- announcements ----------

export async function sendAnnouncement(admin, body) {
  const title = textOf(body.title).trim();
  const message = textOf(body.body).trim();
  if (title.length < 3 || title.length > 120) throw ApiError.badRequest('Give the announcement a title (3-120 characters)');
  if (message.length < 1 || message.length > 500) throw ApiError.badRequest('Write a message (up to 500 characters)');
  const branch = body.branch ? String(body.branch).trim() : null;
  const semester = body.semester ? Number(body.semester) : null;
  if (semester != null && (!Number.isInteger(semester) || semester < 1 || semester > 8)) throw ApiError.badRequest('Semester must be 1-8');
  const ids = await audienceIds(branch, semester);
  if (!ids.length) throw ApiError.badRequest('No students in that audience');
  const [ins] = await pool.execute(
    'INSERT INTO announcements (title, body, branch, semester, recipients, sent_by) VALUES (?, ?, ?, ?, ?, ?)',
    [title, message, branch, semester, ids.length, admin.id]);
  await notify(ids, { type: 'announcement', title, body: message, link: null, refKey: `an:${ins.insertId}` });
  return { id: ins.insertId, title, body: message, branch, semester, recipients: ids.length, created_at: new Date() };
}

export async function listAnnouncements() {
  const [rows] = await pool.query(
    `SELECT a.id, a.title, a.body, a.branch, a.semester, a.recipients, a.created_at, u.email AS sent_by,
            (SELECT COUNT(*) FROM notifications n WHERE n.ref_key = CONCAT('an:', a.id) AND n.read_at IS NOT NULL) AS read_count
       FROM announcements a LEFT JOIN users u ON u.id = a.sent_by ORDER BY a.id DESC LIMIT 50`);
  return rows.map((r) => ({ ...r, read_count: Number(r.read_count) }));
}

// ---------- class-test notifications (hooked into classTestService) ----------

const link = (ct) => `/class-tests/${ct.id}`;

classTestHooks.scheduled = async (ct, updated) => {
  const ids = await audienceIds(ct.branch, ct.semester);
  await notify(ids, {
    type: 'class_test_scheduled',
    title: `${updated ? 'Class test changed' : 'Class test scheduled'}: ${ct.title}`,
    body: `${ct.subject_name} · ${when(ct.starts_at)} · ${ct.duration_minutes} min`,
    link: link(ct),
  });
};
classTestHooks.cancelled = async (ct) => {
  const ids = await audienceIds(ct.branch, ct.semester);
  await notify(ids, { type: 'class_test_cancelled', title: `Class test cancelled: ${ct.title}`, body: `It was set for ${when(ct.starts_at)}.`, link: null, refKey: `ct:${ct.id}:cancel` });
};
classTestHooks.starting = async (ct) => {
  const ids = await audienceIds(ct.branch, ct.semester);
  const ends = new Date(new Date(ct.starts_at).getTime() + Number(ct.duration_minutes) * 60000);
  await notify(ids, { type: 'class_test_starting', title: `Live now: ${ct.title}`, body: `Join before ${at(ends)}. Tap to join.`, link: link(ct), refKey: `ct:${ct.id}:start` });
};
classTestHooks.resultsReady = async (ct, userIds) => {
  await notify(userIds, { type: 'result_ready', title: `Result ready: ${ct.title}`, body: 'See how you did.', link: link(ct), refKey: `ct:${ct.id}:result` });
};

// ---------- class-fix Part 4: tab-switch strikes, to every admin (hooked into liveTestService) ----------

async function adminIds() {
  const [rows] = await pool.query("SELECT id FROM users WHERE role = 'ADMIN'");
  return rows.map((r) => r.id);
}
const liveLink = (a) => `/admin/live-tests?classTest=${a.class_test_id}`;

strikeHooks.warned = async ({ attempt, name, count, max, title }) => {
  await notify(await adminIds(), {
    type: 'tab_switch',
    title: `${name} left the test window (${count} of ${max})`,
    body: `${title}: ${count === max ? 'final warning shown' : `warning ${count} of ${max} shown`}.`,
    link: liveLink(attempt),
    refKey: `ts:${attempt.id}:${count}:${Date.now()}`,
  });
};
strikeHooks.autoSubmitted = async ({ attempt, name, count, title }) => {
  await notify(await adminIds(), {
    type: 'tab_switch_submitted',
    title: `${name}: auto-submitted (left ${count} times)`,
    body: `${title}: the test was submitted with the answers so far.`,
    link: liveLink(attempt),
    refKey: `ts:${attempt.id}:submitted`,
  });
};
