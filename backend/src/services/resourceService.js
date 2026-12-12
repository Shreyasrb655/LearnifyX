import pool from '../config/database.js';
import { ApiError } from '../utils/ApiError.js';

class ResourceService {
  async getByTopic(topicId, userId) {
    let query = `SELECT * FROM learning_resources WHERE topic_id = ? ORDER BY created_at ASC`;
    const params = [topicId];

    if (userId) {
      query = `
        SELECT lr.*, IF(rc.id IS NOT NULL, 1, 0) as is_completed, rc.completed_at
        FROM learning_resources lr
        LEFT JOIN resource_completions rc ON lr.id = rc.resource_id AND rc.user_id = ?
        WHERE lr.topic_id = ?
        ORDER BY lr.created_at ASC
      `;
      params.unshift(userId);
    }

    const [rows] = await pool.execute(query, params);
    return rows;
  }

  async getById(id) {
    const [rows] = await pool.execute('SELECT * FROM learning_resources WHERE id = ?', [id]);
    if (rows.length === 0) {
      throw new ApiError(404, 'Resource not found');
    }
    return rows[0];
  }

  async markComplete(userId, resourceId) {
    const resource = await this.getById(resourceId);
    const topicId = resource.topic_id;

    const connection = await pool.getConnection();
    try {
      await connection.beginTransaction();

      // Insert completion ignore if exists
      const [insertResult] = await connection.execute(
        'INSERT IGNORE INTO resource_completions (user_id, resource_id) VALUES (?, ?)',
        [userId, resourceId]
      );

      // If a new row was inserted, update progress
      if (insertResult.affectedRows > 0) {
        // Recalculate progress for this topic
        const [totalRows] = await connection.execute(
          'SELECT COUNT(*) as total FROM learning_resources WHERE topic_id = ?',
          [topicId]
        );
        const totalResources = totalRows[0].total;

        const [completedRows] = await connection.execute(
          `SELECT COUNT(*) as completed FROM resource_completions rc
           JOIN learning_resources lr ON rc.resource_id = lr.id
           WHERE rc.user_id = ? AND lr.topic_id = ?`,
          [userId, topicId]
        );
        const resourcesCompleted = completedRows[0].completed;
        const percentage = totalResources > 0 ? (resourcesCompleted / totalResources) * 100 : 0;
        const status = percentage >= 100 ? 'COMPLETED' : 'IN_PROGRESS';

        await connection.execute(
          `INSERT INTO learning_progress (user_id, topic_id, resources_completed, completion_percentage, last_accessed)
           VALUES (?, ?, ?, ?, NOW())
           ON DUPLICATE KEY UPDATE 
             resources_completed = VALUES(resources_completed),
             completion_percentage = VALUES(completion_percentage),
             last_accessed = NOW()`,
          [userId, topicId, resourcesCompleted, percentage]
        );
      }

      await connection.commit();
      return { success: true };
    } catch (error) {
      await connection.rollback();
      throw error;
    } finally {
      connection.release();
    }
  }

  async create(data) {
    const { topic_id, title, description, resource_type, resource_url, thumbnail, difficulty, duration } = data;
    const [result] = await pool.execute(
      `INSERT INTO learning_resources (topic_id, title, description, resource_type, resource_url, thumbnail, difficulty, duration)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [topic_id, title, description || null, resource_type, resource_url, thumbnail || null, difficulty || 'BEGINNER', duration || null]
    );
    return { id: result.insertId, ...data };
  }

  async update(id, data) {
    const updates = [];
    const params = [];
    
    const fields = ['topic_id', 'title', 'description', 'resource_type', 'resource_url', 'thumbnail', 'difficulty', 'duration'];
    for (const field of fields) {
      if (data[field] !== undefined) {
        updates.push(`${field} = ?`);
        params.push(data[field]);
      }
    }

    if (updates.length === 0) return this.getById(id);

    params.push(id);
    await pool.execute(
      `UPDATE learning_resources SET ${updates.join(', ')} WHERE id = ?`,
      params
    );

    return this.getById(id);
  }

  async delete(id) {
    const [result] = await pool.execute('DELETE FROM learning_resources WHERE id = ?', [id]);
    if (result.affectedRows === 0) {
      throw new ApiError(404, 'Resource not found');
    }
    return { id };
  }
}

export default new ResourceService();
