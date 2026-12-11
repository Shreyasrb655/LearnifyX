import { createHash, randomBytes } from 'crypto';
import pool from '../config/database.js';
import { ApiError } from '../utils/ApiError.js';
import { notify } from './notificationService.js';

// logic-fixes 3.2: one device per student. At the first login the browser gets a random id (kept in
// localStorage and an httpOnly cookie); only its hash is stored. A login with any other id is refused
// until a teacher resets the device. One active session: a new login ends the older ones.
// Teacher and admin accounts are never locked. The whole thing can be switched off (default on).

export const REFUSED_MESSAGE = 'This account is registered to another device. Ask your teacher to reset it.';
export const DEVICE_ID = /^[A-Za-z0-9-]{16,128}$/;
const SETTING = 'device_lock';
const hash = (id) => createHash('sha256').update(id).digest('hex');

export async function deviceLockEnabled() {
  const [[row]] = await pool.execute('SELECT value FROM app_settings WHERE name = ?', [SETTING]);
  return row?.value !== 'off';
}

async function log(userId, type, { label = null, ip = null, actorId = null } = {}) {
  await pool.execute(
    'INSERT INTO device_lock_events (user_id, type, device_label, ip, actor_id) VALUES (?, ?, ?, ?, ?)',
    [userId, type, label, ip, actorId]);
}

async function tellTeachers(user, label) {
  const [admins] = await pool.query("SELECT id FROM users WHERE role = 'ADMIN'");
  const who = user.name || user.email;
  await notify(admins.map((a) => a.id), {
    type: 'device_refused',
    title: `${who}: login refused on another device`,
    body: `Tried from ${label}. Reset the device on the Students page if this was really them.`,
    link: '/admin/students',
    refKey: `dev:${user.id}:${Math.floor(Date.now() / 60000)}`,
  });
}

async function endSessions(userId) {
  await pool.execute("UPDATE user_sessions SET revoked_at = NOW(), revoked_reason = 'new_login' WHERE user_id = ? AND revoked_at IS NULL", [userId]);
  // Also ends tokens that have no session row (issued before device sessions existed).
  await pool.execute('UPDATE users SET token_version = token_version + 1 WHERE id = ?', [userId]);
}

/**
 * Called once the password is right, before a token is issued. Returns the device id this browser
 * should keep (null when the lock does not apply), or throws 403 for another device.
 * device: { ids: [from the page, from the cookie], label, ip }
 */
export async function admitDevice(user, device) {
  if (user.role !== 'STUDENT' || !(await deviceLockEnabled())) return null;
  const { ids = [], label = 'Unknown device', ip = null } = device;
  const read = async () => (await pool.execute('SELECT device_hash FROM users WHERE id = ?', [user.id]))[0][0]?.device_hash ?? null;
  let registered = await read();
  let id = null;
  if (!registered) {
    id = ids[0] ?? randomBytes(32).toString('hex');
    const [res] = await pool.execute(
      'UPDATE users SET device_hash = ?, device_label = ?, device_registered_at = ? WHERE id = ? AND device_hash IS NULL',
      [hash(id), label.slice(0, 120), new Date(), user.id]);
    if (res.affectedRows) await log(user.id, 'registered', { label, ip });
    else { registered = await read(); id = null; } // two first logins at once: the other one won
  }
  if (!id) {
    id = ids.find((x) => hash(x) === registered) ?? null;
    if (!id) {
      await log(user.id, 'refused', { label, ip });
      await tellTeachers(user, label).catch((err) => console.error('[device-lock] notify failed:', err.message));
      throw ApiError.forbidden(REFUSED_MESSAGE);
    }
  }
  await endSessions(user.id);
  return id;
}

// ---------- teacher / admin ----------

export async function deviceLockSettings() {
  const [recent] = await pool.query(
    `SELECT e.id, e.user_id, u.name, u.email, e.type, e.device_label, e.created_at
       FROM device_lock_events e JOIN users u ON u.id = e.user_id
      WHERE e.type IN ('refused', 'reset') ORDER BY e.id DESC LIMIT 20`);
  return { enabled: await deviceLockEnabled(), recent };
}

export async function setDeviceLock(admin, enabled) {
  if (typeof enabled !== 'boolean') throw ApiError.badRequest('enabled must be true or false');
  await pool.execute(
    'INSERT INTO app_settings (name, value) VALUES (?, ?) ON DUPLICATE KEY UPDATE value = VALUES(value)',
    [SETTING, enabled ? 'on' : 'off']);
  await log(admin.id, enabled ? 'lock_on' : 'lock_off', { actorId: admin.id });
  return { enabled };
}

/** The student registers again at their next login; the old device is signed out. */
export async function resetDevice(admin, studentId) {
  const [[u]] = await pool.execute('SELECT id, role, device_label FROM users WHERE id = ?', [Number(studentId) || 0]);
  if (!u || u.role !== 'STUDENT') throw ApiError.notFound('Student not found');
  await pool.execute('UPDATE users SET device_hash = NULL, device_label = NULL, device_registered_at = NULL WHERE id = ?', [u.id]);
  await endSessions(u.id);
  await log(u.id, 'reset', { label: u.device_label, actorId: admin.id });
  return { id: u.id };
}
