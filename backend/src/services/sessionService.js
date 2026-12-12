import pool from '../config/database.js';
import { ApiError } from '../utils/ApiError.js';
import { parseId } from '../utils/idParams.js';

class SessionService {
  async startSession(userId, rawTopicId) {
    const topicId = parseId(rawTopicId, 'topic_id');
    const [[topic]] = await pool.execute('SELECT id FROM topics WHERE id = ?', [topicId]);
    if (!topic) throw new ApiError(404, 'Topic not found');
    const [result] = await pool.execute(
      `INSERT INTO learning_sessions (user_id, topic_id, started_at) VALUES (?, ?, NOW())`,
      [userId, topicId]
    );

    // Initialize or update learning progress
    await pool.execute(
      `INSERT INTO learning_progress (user_id, topic_id, last_accessed)
       VALUES (?, ?, NOW())
       ON DUPLICATE KEY UPDATE last_accessed = NOW()`,
      [userId, topicId]
    );

    return result.insertId;
  }

  async endSession(sessionId, userId) {
    const [sessions] = await pool.execute(
      `SELECT id, topic_id, started_at, ended_at FROM learning_sessions WHERE id = ? AND user_id = ?`,
      [sessionId, userId]
    );

    if (sessions.length === 0) {
      throw new ApiError(404, 'Session not found');
    }

    const session = sessions[0];
    if (session.ended_at) {
      throw new ApiError(400, 'Session already ended');
    }

    const [result] = await pool.execute(
      `UPDATE learning_sessions 
       SET ended_at = NOW(), 
           duration = TIMESTAMPDIFF(SECOND, started_at, NOW()) 
       WHERE id = ?`,
      [sessionId]
    );

    await pool.execute(
      `UPDATE learning_progress SET last_accessed = NOW() WHERE user_id = ? AND topic_id = ?`,
      [userId, session.topic_id]
    );

    return true;
  }
}

export default new SessionService();
