import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import pool from '../config/database.js';
import { env } from '../config/environment.js';
import { ApiError } from '../utils/ApiError.js';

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

export const authService = {
  async register({ name, email, password }) {
    // Check duplicate email
    const [existing] = await pool.execute(
      'SELECT id FROM users WHERE email = ?', [email]
    );
    if (existing.length > 0) {
      throw ApiError.conflict('An account with this email already exists');
    }

    // Hash password
    const password_hash = await bcrypt.hash(password, SALT_ROUNDS);

    // Insert user
    const [result] = await pool.execute(
      'INSERT INTO users (name, email, password_hash, role) VALUES (?, ?, ?, ?)',
      [name, email, password_hash, 'STUDENT']
    );

    const userId = result.insertId;

    // Create student profile
    await pool.execute(
      'INSERT INTO student_profiles (user_id) VALUES (?)',
      [userId]
    );

    // Fetch the created user
    const [users] = await pool.execute(
      'SELECT id, name, email, role, created_at FROM users WHERE id = ?',
      [userId]
    );

    const user = users[0];
    const token = generateToken(user);

    return { user, token };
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
    const [users] = await pool.execute(
      `SELECT u.id, u.name, u.email, u.role, u.created_at,
              sp.education_level, sp.profile_image, sp.bio
       FROM users u
       LEFT JOIN student_profiles sp ON sp.user_id = u.id
       WHERE u.id = ?`,
      [userId]
    );

    if (users.length === 0) {
      throw ApiError.notFound('User not found');
    }

    return users[0];
  },
};
