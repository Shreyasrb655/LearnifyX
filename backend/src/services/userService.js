import pool from '../config/database.js';
import { ApiError } from '../utils/ApiError.js';

class UserService {
  async getProfile(userId) {
    const [users] = await pool.execute(
      `SELECT u.id, u.name, u.email, u.role, u.created_at, u.updated_at,
              sp.education_level, sp.bio, sp.profile_image
       FROM users u
       LEFT JOIN student_profiles sp ON u.id = sp.user_id
       WHERE u.id = ?`,
      [userId]
    );
    
    if (users.length === 0) {
      throw new ApiError(404, 'User not found');
    }
    
    return users[0];
  }

  async updateProfile(userId, data) {
    const { education_level, bio, profile_image, name, email } = data;
    
    if (name || email) {
      const updates = [];
      const values = [];
      if (name) { updates.push('name = ?'); values.push(name); }
      if (email) { updates.push('email = ?'); values.push(email); }
      values.push(userId);
      await pool.execute(`UPDATE users SET ${updates.join(', ')} WHERE id = ?`, values);
    }
    
    const [result] = await pool.execute(
      `UPDATE student_profiles 
       SET education_level = COALESCE(?, education_level),
           bio = COALESCE(?, bio),
           profile_image = COALESCE(?, profile_image)
       WHERE user_id = ?`,
      [education_level || null, bio || null, profile_image || null, userId]
    );
    
    if (result.affectedRows === 0) {
      // Check if profile exists
      const [profiles] = await pool.execute('SELECT * FROM student_profiles WHERE user_id = ?', [userId]);
      if (profiles.length === 0) {
        await pool.execute(
          'INSERT INTO student_profiles (user_id, education_level, bio, profile_image) VALUES (?, ?, ?, ?)',
          [userId, education_level || null, bio || null, profile_image || null]
        );
      }
    }
    
    return this.getProfile(userId);
  }

  async getAllStudents(page = 1, limit = 10) {
    const offset = (page - 1) * limit;
    
    // In mysql2 execute, numbers are cast properly if the types are set, otherwise toString avoids syntax errors
    const [students] = await pool.execute(
      `SELECT u.id, u.name, u.email, u.created_at, sp.education_level, sp.bio, sp.profile_image
       FROM users u
       LEFT JOIN student_profiles sp ON u.id = sp.user_id
       WHERE u.role = 'STUDENT'
       ORDER BY u.created_at DESC
       LIMIT ? OFFSET ?`,
      [String(limit), String(offset)]
    );
    
    const [countResult] = await pool.execute('SELECT COUNT(*) as total FROM users WHERE role = "STUDENT"');
    const total = countResult[0].total;
    
    return {
      students,
      pagination: {
        total,
        page,
        limit,
        totalPages: Math.ceil(total / limit)
      }
    };
  }

  async getStudentById(id) {
    const [users] = await pool.execute(
      `SELECT u.id, u.name, u.email, u.role, u.created_at, 
              sp.education_level, sp.bio, sp.profile_image
       FROM users u
       LEFT JOIN student_profiles sp ON u.id = sp.user_id
       WHERE u.id = ? AND u.role = 'STUDENT'`,
      [id]
    );
    
    if (users.length === 0) {
      throw new ApiError(404, 'Student not found');
    }
    
    return users[0];
  }

  async deleteStudent(id) {
    const [result] = await pool.execute(
      'DELETE FROM users WHERE id = ? AND role = "STUDENT"',
      [id]
    );
    
    if (result.affectedRows === 0) {
      throw new ApiError(404, 'Student not found');
    }
    
    return { success: true, message: 'Student deleted successfully' };
  }
}

export const userService = new UserService();
