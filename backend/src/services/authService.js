import bcrypt from 'bcryptjs';
import { createHash, randomBytes } from 'crypto';
import jwt from 'jsonwebtoken';
import pool from '../config/database.js';
import { env } from '../config/environment.js';
import { ApiError } from '../utils/ApiError.js';
import { emailService } from './emailService.js';
import { deviceSessionService } from './deviceSessionService.js';
import { admitDevice } from './deviceLockService.js';

const SALT_ROUNDS = 12;
const RESET_TOKEN_TTL_MINUTES = 30;

function hashResetToken(token) {
  return createHash('sha256').update(String(token)).digest('hex');
}

async function findLiveReset(token) {
  const [resets] = await pool.execute(
    'SELECT id, email FROM password_resets WHERE token_hash = ? AND expires_at > NOW() LIMIT 1',
    [hashResetToken(token)]
  );

  if (resets.length === 0) {
    throw ApiError.badRequest('This reset link is invalid or has expired. Please request a new one.');
  }

  return resets[0];
}

// Phase 13: every token belongs to a recorded device session (see deviceSessionService).
async function generateToken(user, ctx) {
  const { token } = await deviceSessionService.issue(user, ctx);
  return token;
}

function sanitizeUser(user) {
  const { password_hash, device_hash, ...safe } = user;
  return safe;
}

const USER_PROFILE_SELECT = `
  SELECT u.id, u.name, u.first_name, u.last_name, u.email, u.role, u.created_at,
         u.age, u.usn, u.branch, u.semester, u.cycle,
         sp.education_level, sp.profile_image, sp.bio
  FROM users u
  LEFT JOIN student_profiles sp ON sp.user_id = u.id
  WHERE u.id = ?`;

export const authService = {
  async register({ first_name, last_name, email, password, age, usn, branch, semester, cycle }, ctx = {}) {
    // Check duplicate email
    const [existing] = await pool.execute(
      'SELECT id FROM users WHERE email = ?', [email]
    );
    if (existing.length > 0) {
      throw ApiError.conflict('An account with this email already exists');
    }

    // Check duplicate USN
    const [existingUsn] = await pool.execute(
      'SELECT id FROM users WHERE usn = ?', [usn]
    );
    if (existingUsn.length > 0) {
      throw ApiError.conflict('This USN is already registered');
    }

    // Hash password
    const password_hash = await bcrypt.hash(password, SALT_ROUNDS);

    // Keep the legacy single-name column populated for code that still reads it
    const name = `${first_name} ${last_name}`;
    // Cycle only applies to semesters 1-2
    const userCycle = semester <= 2 ? cycle : null;

    const connection = await pool.getConnection();
    try {
      await connection.beginTransaction();

      // Insert user
      const [result] = await connection.execute(
        `INSERT INTO users
           (name, first_name, last_name, email, password_hash, role, age, usn, branch, semester, cycle)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [name, first_name, last_name, email, password_hash, 'STUDENT', age, usn, branch, semester, userCycle]
      );

      const userId = result.insertId;

      // Create an empty student profile (profile endpoints read it via JOIN)
      await connection.execute(
        'INSERT INTO student_profiles (user_id) VALUES (?)',
        [userId]
      );

      await connection.commit();

      // Fetch the created user
      const [users] = await pool.execute(USER_PROFILE_SELECT, [userId]);

      if (users.length === 0) {
        throw ApiError.notFound('User not found');
      }

      const user = users[0];
      // logic-fixes 3.2: signing up is the first login (ctx.device is absent when a teacher adds a student).
      const deviceId = ctx.device ? await admitDevice(user, ctx.device) : null;
      const token = await generateToken(user, ctx);

      return { user, token, ...(deviceId && { device_id: deviceId }) };
    } catch (error) {
      await connection.rollback();
      throw error;
    } finally {
      connection.release();
    }
  },

  // Separate from register so the unvalidated callers of register can never reach the ADMIN role.
  // The access code is checked by requireAdminCode before this runs.
  async registerAdmin({ first_name, last_name, email, password }, ctx = {}) {
    const [existing] = await pool.execute(
      'SELECT id FROM users WHERE email = ?', [email]
    );
    if (existing.length > 0) {
      throw ApiError.conflict('An account with this email already exists');
    }

    const password_hash = await bcrypt.hash(password, SALT_ROUNDS);
    const name = `${first_name} ${last_name}`;

    const [result] = await pool.execute(
      `INSERT INTO users (name, first_name, last_name, email, password_hash, role)
       VALUES (?, ?, ?, ?, ?, 'ADMIN')`,
      [name, first_name, last_name, email, password_hash]
    );

    const [users] = await pool.execute(USER_PROFILE_SELECT, [result.insertId]);
    const user = users[0];

    return { user, token: await generateToken(user, ctx) };
  },

  async login({ email, password }, ctx = {}) {
    // Find user
    const [users] = await pool.execute(
      'SELECT * FROM users WHERE email = ?', [email]
    );
    if (users.length === 0) {
      throw ApiError.unauthorized('Invalid email or password');
    }

    const user = users[0];

    // Verify password
    const isMatch = await bcrypt.compare(password, user.password_hash);
    if (!isMatch) {
      throw ApiError.unauthorized('Invalid email or password');
    }

    // logic-fixes 3.2: one device per student, checked only after the password is right.
    const deviceId = ctx.device ? await admitDevice(user, ctx.device) : null;
    const token = await generateToken(user, ctx);

    return { user: sanitizeUser(user), token, ...(deviceId && { device_id: deviceId }) };
  },

  async getMe(userId) {
    const [users] = await pool.execute(USER_PROFILE_SELECT, [userId]);

    if (users.length === 0) {
      throw ApiError.notFound('User not found');
    }

    return users[0];
  },

  async forgotPassword(email) {
    const normalizedEmail = String(email || '').trim().toLowerCase();
    if (!normalizedEmail) {
      throw ApiError.badRequest('Email is required');
    }

    const genericResponse = {
      message: 'If an account exists with that email, a password reset link has been sent.',
    };

    const [users] = await pool.execute('SELECT id, name FROM users WHERE email = ?', [normalizedEmail]);
    if (users.length === 0) {
      // Don't leak that the user doesn't exist, just return success
      return genericResponse;
    }

    const user = users[0];
    // The raw token only ever lives in the emailed link; the table keeps its hash.
    const token = randomBytes(32).toString('hex');
    const tokenHash = hashResetToken(token);
    const expiresAt = new Date(Date.now() + RESET_TOKEN_TTL_MINUTES * 60 * 1000);

    // One live link per account: a new request replaces any earlier one.
    await pool.execute(
      'DELETE FROM password_resets WHERE email = ? OR expires_at <= NOW()',
      [normalizedEmail]
    );

    await pool.execute(
      'INSERT INTO password_resets (email, token_hash, expires_at) VALUES (?, ?, ?)',
      [normalizedEmail, tokenHash, expiresAt]
    );

    const resetUrl = `${env.FRONTEND_URL}/reset-password?token=${token}`;

    try {
      await emailService.sendPasswordResetLink({
        to: normalizedEmail,
        name: user.name,
        resetUrl,
        expiresInMinutes: RESET_TOKEN_TTL_MINUTES,
      });
    } catch (error) {
      await pool.execute('DELETE FROM password_resets WHERE token_hash = ?', [tokenHash]);
      console.error('Failed to send password reset email:', error.message);
      throw ApiError.internal('Unable to send the password reset email. Please try again later.');
    }

    return genericResponse;
  },

  async verifyResetToken(token) {
    await findLiveReset(token);
    return { valid: true };
  },

  async resetPassword(token, newPassword) {
    const reset = await findLiveReset(token);

    const password_hash = await bcrypt.hash(newPassword, SALT_ROUNDS);

    // final-pass B8: a new password signs out every device (sessions revoked, token_version bumped),
    // so whoever knew the old password is not left signed in.
    await pool.execute('UPDATE users SET password_hash = ?, token_version = token_version + 1 WHERE email = ?', [password_hash, reset.email]);
    await pool.execute(
      `UPDATE user_sessions SET revoked_at = NOW(), revoked_reason = 'password_reset'
        WHERE revoked_at IS NULL AND user_id = (SELECT id FROM users WHERE email = ?)`, [reset.email]);

    // The link is single use: drop it and anything else outstanding for this account.
    await pool.execute('DELETE FROM password_resets WHERE email = ?', [reset.email]);

    return { message: 'Password has been reset successfully' };
  },
};
