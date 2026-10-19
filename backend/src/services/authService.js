import bcrypt from 'bcryptjs';
import { randomInt } from 'crypto';
import jwt from 'jsonwebtoken';
import pool from '../config/database.js';
import { env } from '../config/environment.js';
import { ApiError } from '../utils/ApiError.js';
import { emailService } from './emailService.js';

const SALT_ROUNDS = 12;

function generateToken(user) {
  return jwt.sign(
    { id: user.id, email: user.email, role: user.role },
    env.JWT_SECRET,
    { expiresIn: env.JWT_EXPIRES_IN }
  );
}

function sanitizeUser(user) {
  const { password_hash, ...safe } = user;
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
  async register({ first_name, last_name, email, password, age, usn, branch, semester, cycle }) {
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
      const token = generateToken(user);

      return { user, token };
    } catch (error) {
      await connection.rollback();
      throw error;
    } finally {
      connection.release();
    }
  },

  async login({ email, password }) {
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

    const token = generateToken(user);

    return { user: sanitizeUser(user), token };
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

    if (!emailService.isConfigured()) {
      throw ApiError.internal(
        'Email service is not configured. Please set SMTP_HOST, SMTP_USER, SMTP_PASS, and MAIL_FROM.'
      );
    }

    const [users] = await pool.execute('SELECT id, name FROM users WHERE email = ?', [normalizedEmail]);
    if (users.length === 0) {
      // Don't leak that the user doesn't exist, just return success
      return { message: 'If an account exists with that email, a password reset code has been sent.' };
    }

    const user = users[0];
    const code = randomInt(100000, 1000000).toString();
    const expiresAt = new Date(Date.now() + 15 * 60 * 1000); // 15 minutes

    await pool.execute(
      'DELETE FROM password_resets WHERE email = ? OR expires_at <= NOW()',
      [normalizedEmail]
    );

    await pool.execute(
      'INSERT INTO password_resets (email, reset_code, expires_at) VALUES (?, ?, ?)',
      [normalizedEmail, code, expiresAt]
    );

    try {
      await emailService.sendPasswordResetCode({
        to: normalizedEmail,
        name: user.name,
        code,
      });
    } catch (error) {
      await pool.execute(
        'DELETE FROM password_resets WHERE email = ? AND reset_code = ?',
        [normalizedEmail, code]
      );
      console.error('Failed to send password reset email:', error.message);
      throw ApiError.internal('Unable to send password reset code. Please try again later.');
    }

    return { message: 'If an account exists with that email, a password reset code has been sent.' };
  },

  async verifyResetCode(email, code) {
    const normalizedEmail = String(email || '').trim().toLowerCase();
    const normalizedCode = String(code || '').trim();

    const [resets] = await pool.execute(
      'SELECT id FROM password_resets WHERE email = ? AND reset_code = ? AND expires_at > NOW() ORDER BY created_at DESC LIMIT 1',
      [normalizedEmail, normalizedCode]
    );

    if (resets.length === 0) {
      throw ApiError.badRequest('Invalid or expired reset code');
    }

    return { valid: true };
  },

  async resetPassword(email, code, newPassword) {
    const normalizedEmail = String(email || '').trim().toLowerCase();
    const normalizedCode = String(code || '').trim();

    const [resets] = await pool.execute(
      'SELECT id FROM password_resets WHERE email = ? AND reset_code = ? AND expires_at > NOW() ORDER BY created_at DESC LIMIT 1',
      [normalizedEmail, normalizedCode]
    );

    if (resets.length === 0) {
      throw ApiError.badRequest('Invalid or expired reset code');
    }

    const password_hash = await bcrypt.hash(newPassword, SALT_ROUNDS);

    await pool.execute('UPDATE users SET password_hash = ? WHERE email = ?', [password_hash, normalizedEmail]);

    // Delete all reset codes for this email
    await pool.execute('DELETE FROM password_resets WHERE email = ?', [normalizedEmail]);

    return { message: 'Password has been reset successfully' };
  },
};
