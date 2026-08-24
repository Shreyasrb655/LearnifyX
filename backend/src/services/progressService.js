import pool from '../config/database.js';

/**
 * Progress tracking service.
 * Provides overall and topic-level progress for students.
 */

export const progressService = {
  /**
   * Get overall progress grouped by subject.
   */
  async getOverallProgress(userId) {
    const [rows] = await pool.execute(
      `SELECT 
        s.id as subject_id,
        s.name as subject_name,
        COUNT(DISTINCT t.id) as total_topics,
        COUNT(DISTINCT lp.topic_id) as topics_with_progress,
        COALESCE(AVG(lp.completion_percentage), 0) as overall_completion,
        COALESCE(AVG(lp.average_score), 0) as average_score
       FROM subjects s
       JOIN topics t ON t.subject_id = s.id
       LEFT JOIN learning_progress lp ON lp.topic_id = t.id AND lp.user_id = ?
       GROUP BY s.id, s.name
       ORDER BY s.name`,
      [userId]
    );

    return rows.map((row) => ({
      ...row,
      overall_completion: Math.round(parseFloat(row.overall_completion) * 100) / 100,
      average_score: Math.round(parseFloat(row.average_score) * 100) / 100,
    }));
  },

  /**
   * Get per-topic progress details.
   */
  async getTopicProgress(userId) {
    const [rows] = await pool.execute(
      `SELECT 
        lp.id,
        lp.topic_id,
        t.name as topic_name,
        s.name as subject_name,
        lp.completion_percentage,
        lp.resources_completed,
        lp.quizzes_completed,
        lp.average_score,
        lp.last_accessed,
        lp.updated_at
       FROM learning_progress lp
       JOIN topics t ON lp.topic_id = t.id
       JOIN subjects s ON t.subject_id = s.id
       WHERE lp.user_id = ?
       ORDER BY lp.last_accessed DESC`,
      [userId]
    );

    return rows;
  },
};
