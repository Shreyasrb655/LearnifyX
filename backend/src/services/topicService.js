import pool from '../config/database.js';
import { ApiError } from '../utils/ApiError.js';

class TopicService {
  async getBySubject(subjectId, userId) {
    let query = `SELECT * FROM topics WHERE subject_id = ? ORDER BY order_index ASC`;
    const params = [subjectId];

    if (userId) {
      query = `
        SELECT t.*, lp.completion_percentage, lp.status as progress_status, lp.score, lp.resources_completed, lp.total_resources, lp.last_accessed_at
        FROM topics t
        LEFT JOIN learning_progress lp ON t.id = lp.topic_id AND lp.user_id = ?
        WHERE t.subject_id = ?
        ORDER BY t.order_index ASC
      `;
      params.unshift(userId);
    }

    const [rows] = await pool.execute(query, params);
    return rows;
  }

  async getById(id, userId) {
    const [topics] = await pool.execute('SELECT * FROM topics WHERE id = ?', [id]);
    if (topics.length === 0) {
      throw new ApiError(404, 'Topic not found');
    }
    const topic = topics[0];

    // Get resources
    let resourceQuery = `SELECT * FROM learning_resources WHERE topic_id = ? ORDER BY created_at ASC`;
    const resourceParams = [id];

    if (userId) {
      resourceQuery = `
        SELECT lr.*, IF(rc.id IS NOT NULL, 1, 0) as is_completed, rc.completed_at
        FROM learning_resources lr
        LEFT JOIN resource_completions rc ON lr.id = rc.resource_id AND rc.user_id = ?
        WHERE lr.topic_id = ?
        ORDER BY lr.created_at ASC
      `;
      resourceParams.unshift(userId);
    }

    const [resources] = await pool.execute(resourceQuery, resourceParams);
    topic.learning_resources = resources;

    // Get quizzes (stub - assuming quizzes table exists or similar logic)
    const [quizzes] = await pool.execute('SELECT * FROM quizzes WHERE topic_id = ?', [id]);
    topic.quizzes = quizzes;

    // Include overall progress if userId is provided
    if (userId) {
      const [progress] = await pool.execute('SELECT * FROM learning_progress WHERE topic_id = ? AND user_id = ?', [id, userId]);
      topic.learning_progress = progress.length > 0 ? progress[0] : null;
    }

    return topic;
  }

  async create(data) {
    const { subject_id, name, description, difficulty, order_index } = data;
    const [result] = await pool.execute(
      'INSERT INTO topics (subject_id, name, description, difficulty, order_index) VALUES (?, ?, ?, ?, ?)',
      [subject_id, name, description || null, difficulty || 'BEGINNER', order_index || 0]
    );
    return { id: result.insertId, ...data };
  }

  async update(id, data) {
    const updates = [];
    const params = [];
    
    const fields = ['subject_id', 'name', 'description', 'difficulty', 'order_index'];
    for (const field of fields) {
      if (data[field] !== undefined) {
        updates.push(`${field} = ?`);
        params.push(data[field]);
      }
    }

    if (updates.length === 0) return this.getById(id);

    params.push(id);
    await pool.execute(
      `UPDATE topics SET ${updates.join(', ')} WHERE id = ?`,
      params
    );

    return this.getById(id);
  }

  async delete(id) {
    const [result] = await pool.execute('DELETE FROM topics WHERE id = ?', [id]);
    if (result.affectedRows === 0) {
      throw new ApiError(404, 'Topic not found');
    }
    return { id };
  }
}

export default new TopicService();
