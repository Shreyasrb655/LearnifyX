import pool from '../config/database.js';
import { ApiError } from '../utils/ApiError.js';
import { deleteUserSideRows } from './userCleanup.js';
import { beginnerStudents } from './evaluationGate.js';
import { paging } from '../utils/sqlInt.js';

/** 404 unless this is a student's id (a teacher's id is not one). */
export async function requireStudent(id) {
  const [[u]] = await pool.execute("SELECT id FROM users WHERE id = ? AND role = 'STUDENT'", [id]);
  if (!u) throw new ApiError(404, 'Student not found');
}

class UserService {
  async getProfile(userId) {
    const [users] = await pool.execute(
      `SELECT u.id, u.name, u.first_name, u.last_name, u.email, u.role, u.created_at, u.updated_at,
              u.usn, u.branch, u.semester,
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
    const { education_level, bio, profile_image, first_name, last_name, email } = data;
    let { name } = data;
    // USN, branch and semester come from signup and are deliberately not editable here.

    if (first_name || last_name) {
      const [[current]] = await pool.execute('SELECT first_name, last_name FROM users WHERE id = ?', [userId]);
      const first = first_name || current?.first_name || '';
      const last = last_name || current?.last_name || '';
      // Keep the legacy single-name column in sync
      name = `${first} ${last}`.trim();
    }

    if (name || email || first_name || last_name) {
      const updates = [];
      const values = [];
      if (first_name) { updates.push('first_name = ?'); values.push(first_name); }
      if (last_name) { updates.push('last_name = ?'); values.push(last_name); }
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

  async getAllStudents(rawPage = 1, rawLimit = 10) {
    const { page, limit, offset } = paging(rawPage, rawLimit);
    
    // LIMIT / OFFSET are inlined integers: TiDB rejects bound LIMIT parameters (live Students page, 12 Dec).
    const [students] = await pool.execute(
      `SELECT u.id, u.name, u.email, u.created_at, sp.education_level, sp.bio, sp.profile_image,
              u.is_synthetic, u.device_label, u.device_registered_at,
              (SELECT COUNT(*) FROM device_lock_events e WHERE e.user_id = u.id AND e.type = 'refused') AS refused_logins
       FROM users u
       LEFT JOIN student_profiles sp ON u.id = sp.user_id
       WHERE u.role = 'STUDENT'
       ORDER BY u.is_synthetic, u.created_at DESC, u.id DESC
       LIMIT ${limit} OFFSET ${offset}`
    );
    
    const [countResult] = await pool.execute("SELECT COUNT(*) as total FROM users WHERE role = 'STUDENT'");
    const total = countResult[0].total;
    const beginners = await beginnerStudents(students.map((s) => s.id));
    
    return {
      students: students.map((s) => ({ ...s, beginner_access: beginners.has(Number(s.id)) })),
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
    const conn = await pool.getConnection();
    try {
      await conn.beginTransaction();
      const [result] = await conn.execute("DELETE FROM users WHERE id = ? AND role = 'STUDENT'", [id]);
      if (result.affectedRows === 0) throw new ApiError(404, 'Student not found');
      // decision 5: the saved knowledge state and the device-lock log go too (no FK cascade there)
      await deleteUserSideRows(conn, [id]);
      await conn.commit();
    } catch (err) {
      await conn.rollback();
      throw err;
    } finally {
      conn.release();
    }
    return { success: true, message: 'Student deleted successfully' };
  }
}

export const userService = new UserService();
