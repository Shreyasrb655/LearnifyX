import { randomBytes } from 'crypto';
import jwt from 'jsonwebtoken';
import pool from '../config/database.js';
import { env } from '../config/environment.js';
import { describeUserAgent } from '../utils/userAgent.js';

// Phase 13 A2: one user_sessions row per login. The JWT carries sid (session id) and tv (the
// user's token_version at sign-in). A token is valid only while its row is unrevoked and tv still
// matches, so "log out this device" (revoke the row) and "log out all other devices" (revoke the
// rows + bump token_version, which also kills pre-Phase-13 tokens) take effect on the next request.

const ACTIVE_TOUCH_SECONDS = 30; // last_active_at is written at most this often per session

function clientIp(req) {
  const ip = req?.ip || req?.socket?.remoteAddress || '';
  const clean = String(ip).replace(/^::ffff:/, '');
  if (clean === '::1' || clean === '127.0.0.1') return 'localhost';
  return clean.slice(0, 64) || null;
}

export function requestContext(req) {
  return {
    userAgent: String(req?.headers?.['user-agent'] || '').slice(0, 512),
    ip: clientIp(req),
  };
}

function signToken(user, sid, tv) {
  return jwt.sign(
    { id: user.id, email: user.email, role: user.role, sid, tv },
    env.JWT_SECRET,
    { expiresIn: env.JWT_EXPIRES_IN }
  );
}

export const deviceSessionService = {
  /** Records a login and returns its token. */
  async issue(user, ctx = {}) {
    const [[row]] = await pool.execute('SELECT token_version FROM users WHERE id = ?', [user.id]);
    const tv = row?.token_version ?? 0;
    const sid = randomBytes(16).toString('hex');
    const token = signToken(user, sid, tv);
    const { exp } = jwt.decode(token);
    const { label, type } = describeUserAgent(ctx.userAgent);
    await pool.execute(
      `INSERT INTO user_sessions (id, user_id, device_label, device_type, user_agent, ip, expires_at)
       VALUES (?, ?, ?, ?, ?, ?, FROM_UNIXTIME(?))`,
      [sid, user.id, label, type, ctx.userAgent || null, ctx.ip || null, exp]
    );
    return { token, sid };
  },

  /**
   * Checks a verified JWT payload against the DB. Returns { role } (the account's role now, which is what
   * counts, not the one written in the token) when valid, else { problem }.
   * Tokens from before Phase 13 have no sid: they pass only while token_version is still 0.
   */
  async check(decoded, ctx = {}) {
    if (!decoded.sid) {
      const [[u]] = await pool.execute('SELECT token_version, role FROM users WHERE id = ?', [decoded.id]);
      if (!u) return { problem: 'user_missing' };
      return u.token_version === 0 ? { role: u.role } : { problem: 'token_version' };
    }
    const [[r]] = await pool.execute(
      `SELECT u.token_version, u.role, s.id AS found_sid, s.revoked_at
         FROM users u LEFT JOIN user_sessions s ON s.id = ? AND s.user_id = u.id
        WHERE u.id = ?`,
      [decoded.sid, decoded.id]
    );
    if (!r) return { problem: 'user_missing' };
    if ((decoded.tv ?? 0) !== r.token_version) return { problem: 'token_version' };
    if (!r.found_sid) return { problem: 'unknown_session' };
    if (r.revoked_at) return { problem: 'revoked' };
    // Fire-and-forget activity stamp, throttled in SQL.
    pool.execute(
      `UPDATE user_sessions SET last_active_at = NOW(), ip = COALESCE(?, ip)
        WHERE id = ? AND last_active_at < NOW() - INTERVAL ${ACTIVE_TOUCH_SECONDS} SECOND`,
      [ctx.ip || null, decoded.sid]
    ).catch(() => {});
    return { role: r.role };
  },

  async list(userId, currentSid) {
    const [rows] = await pool.execute(
      `SELECT id, device_label, device_type, user_agent, ip, created_at, last_active_at
         FROM user_sessions
        WHERE user_id = ? AND revoked_at IS NULL AND expires_at > NOW()
        ORDER BY last_active_at DESC`,
      [userId]
    );
    // Labels are re-derived from the stored User-Agent, so older rows get today's wording too.
    return rows.map(({ user_agent, ...r }) => {
      const fresh = user_agent ? describeUserAgent(user_agent) : null;
      return { ...r, device_label: fresh?.label ?? r.device_label, device_type: fresh?.type ?? r.device_type, current: r.id === currentSid };
    });
  },

  async revoke(userId, sid, reason = 'logout') {
    const [res] = await pool.execute(
      `UPDATE user_sessions SET revoked_at = NOW(), revoked_reason = ?
        WHERE id = ? AND user_id = ? AND revoked_at IS NULL`,
      [reason, sid, userId]
    );
    return res.affectedRows;
  },

  /** Revokes every other session, bumps token_version, and re-signs the current session. */
  async revokeOthers(user, currentSid, ctx = {}) {
    const [res] = await pool.execute(
      `UPDATE user_sessions SET revoked_at = NOW(), revoked_reason = 'logout_others'
        WHERE user_id = ? AND revoked_at IS NULL AND id <> ?`,
      [user.id, currentSid || '']
    );
    await pool.execute('UPDATE users SET token_version = token_version + 1 WHERE id = ?', [user.id]);
    const [[row]] = await pool.execute('SELECT token_version FROM users WHERE id = ?', [user.id]);
    let token = null;
    if (currentSid) {
      token = signToken(user, currentSid, row.token_version);
      const { exp } = jwt.decode(token);
      await pool.execute('UPDATE user_sessions SET expires_at = FROM_UNIXTIME(?) WHERE id = ?', [exp, currentSid]);
    }
    else {
      // A pre-Phase-13 token has no session row: give this device one so it stays signed in.
      ({ token } = await this.issue(user, ctx));
    }
    return { revoked: res.affectedRows, token };
  },
};
