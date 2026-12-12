import pool from '../config/database.js';
import { getPerformanceLabel } from '../config/performance.js';
import { sqlInt } from '../utils/sqlInt.js';

/**
 * Performance analysis service.
 * Calculates student performance metrics from raw quiz data.
 */

export const performanceService = {
  /**
   * Get overall performance overview for a student.
   */
  async getOverview(userId) {
    // Overall quiz stats
    const [quizStats] = await pool.execute(
      `SELECT 
        COUNT(*) as total_attempts,
        COALESCE(AVG(percentage), 0) as overall_average,
        COALESCE(MAX(percentage), 0) as best_score,
        COUNT(DISTINCT quiz_id) as quizzes_attempted
       FROM quiz_attempts WHERE user_id = ?`,
      [userId]
    );

    // Total learning time
    const [timeStats] = await pool.execute(
      `SELECT COALESCE(SUM(duration), 0) as total_learning_time
       FROM learning_sessions WHERE user_id = ?`,
      [userId]
    );

    // Subjects and topics studied
    const [studyStats] = await pool.execute(
      `SELECT 
        COUNT(DISTINCT t.subject_id) as subjects_studied,
        COUNT(DISTINCT qa.quiz_id) as quizzes_completed,
        COUNT(DISTINCT t.id) as topics_studied
       FROM quiz_attempts qa
       JOIN quizzes q ON qa.quiz_id = q.id
       JOIN topics t ON q.topic_id = t.id
       WHERE qa.user_id = ?`,
      [userId]
    );

    const overallAvg = parseFloat(quizStats[0].overall_average) || 0;

    return {
      overall_average: Math.round(overallAvg * 100) / 100,
      best_score: parseFloat(quizStats[0].best_score) || 0,
      total_attempts: quizStats[0].total_attempts,
      quizzes_attempted: quizStats[0].quizzes_attempted,
      quizzes_completed: studyStats[0].quizzes_completed,
      total_learning_time: timeStats[0].total_learning_time,
      subjects_studied: studyStats[0].subjects_studied,
      topics_studied: studyStats[0].topics_studied,
      performance_label: getPerformanceLabel(overallAvg),
    };
  },

  /**
   * Get per-topic performance breakdown.
   */
  async getTopicPerformance(userId) {
    const [rows] = await pool.execute(
      `SELECT 
        t.id as topic_id,
        t.name as topic_name,
        s.name as subject_name,
        COALESCE(AVG(qa.percentage), 0) as average_score,
        COALESCE(MAX(qa.percentage), 0) as best_score,
        COUNT(qa.id) as attempt_count,
        MAX(qa.completed_at) as latest_attempt_date
       FROM quiz_attempts qa
       JOIN quizzes q ON qa.quiz_id = q.id
       JOIN topics t ON q.topic_id = t.id
       JOIN subjects s ON t.subject_id = s.id
       WHERE qa.user_id = ?
       GROUP BY t.id, t.name, s.name
       ORDER BY average_score ASC`,
      [userId]
    );

    return rows.map((row) => ({
      ...row,
      average_score: Math.round(parseFloat(row.average_score) * 100) / 100,
      best_score: parseFloat(row.best_score),
      performance_label: getPerformanceLabel(parseFloat(row.average_score)),
    }));
  },

  /**
   * Get recent performance trends.
   */
  async getTrends(userId, limit = 10) {
    const [rows] = await pool.execute(
      `SELECT 
        qa.id as attempt_id,
        qz.title as quiz_title,
        t.name as topic_name,
        s.name as subject_name,
        qa.percentage,
        qa.correct_answers,
        qa.total_questions,
        qa.time_taken,
        qa.completed_at
       FROM quiz_attempts qa
       JOIN quizzes qz ON qa.quiz_id = qz.id
       JOIN topics t ON qz.topic_id = t.id
       JOIN subjects s ON t.subject_id = s.id
       WHERE qa.user_id = ?
       ORDER BY qa.completed_at DESC
       LIMIT ${sqlInt(limit, { min: 1, max: 500, fallback: 10 })}`,
      [userId]
    );

    return rows;
  },
};
