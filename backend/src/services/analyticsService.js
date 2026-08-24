import pool from '../config/database.js';

class AnalyticsService {
  async getOverview() {
    const [[students]] = await pool.execute('SELECT COUNT(*) as count FROM users WHERE role = ?', ['STUDENT']);
    const [[subjects]] = await pool.execute('SELECT COUNT(*) as count FROM subjects');
    const [[topics]] = await pool.execute('SELECT COUNT(*) as count FROM topics');
    const [[quizzes]] = await pool.execute('SELECT COUNT(*) as count FROM quizzes');
    const [[resources]] = await pool.execute('SELECT COUNT(*) as count FROM learning_resources');
    const [[quizAttempts]] = await pool.execute('SELECT COUNT(*) as count FROM quiz_attempts');
    const [[activeSessions]] = await pool.execute('SELECT COUNT(*) as count FROM learning_sessions WHERE DATE(started_at) = CURDATE()');

    return {
      total_students: students.count,
      total_subjects: subjects.count,
      total_topics: topics.count,
      total_quizzes: quizzes.count,
      total_resources: resources.count,
      total_quizzes_taken: quizAttempts.count,
      active_sessions_today: activeSessions.count
    };
  }

  async getPerformanceAnalytics() {
    const [[avgScore]] = await pool.execute('SELECT AVG(percentage) as average_score FROM quiz_attempts WHERE completed_at IS NOT NULL');
    const [[highestScore]] = await pool.execute('SELECT MAX(percentage) as highest_score FROM quiz_attempts WHERE completed_at IS NOT NULL');
    const [[lowestScore]] = await pool.execute('SELECT MIN(percentage) as lowest_score FROM quiz_attempts WHERE completed_at IS NOT NULL');

    const [mostAttemptedQuizzes] = await pool.execute(`
      SELECT q.id, q.title, COUNT(qa.id) as count 
      FROM quizzes q 
      JOIN quiz_attempts qa ON q.id = qa.quiz_id 
      GROUP BY q.id, q.title 
      ORDER BY count DESC 
      LIMIT 1
    `);
    const mostAttemptedQuiz = mostAttemptedQuizzes.length ? mostAttemptedQuizzes[0] : null;

    const [mostDifficultTopics] = await pool.execute(`
      SELECT t.id, t.name, AVG(qa.percentage) as avg_score
      FROM topics t
      JOIN quizzes q ON t.id = q.topic_id
      JOIN quiz_attempts qa ON q.id = qa.quiz_id
      WHERE qa.completed_at IS NOT NULL
      GROUP BY t.id, t.name
      ORDER BY avg_score ASC
      LIMIT 5
    `);

    const [mostPopularSubjects] = await pool.execute(`
      SELECT s.id, s.name, COUNT(qa.id) as attempt_count
      FROM subjects s
      JOIN topics t ON s.id = t.subject_id
      JOIN quizzes q ON t.id = q.topic_id
      JOIN quiz_attempts qa ON q.id = qa.quiz_id
      GROUP BY s.id, s.name
      ORDER BY attempt_count DESC
    `);

    const [[activeStudents]] = await pool.execute(`
      SELECT COUNT(DISTINCT user_id) as count
      FROM quiz_attempts
      WHERE started_at >= NOW() - INTERVAL 30 DAY
    `);

    return {
      average_score: avgScore?.average_score || 0,
      highest_score: highestScore?.highest_score || 0,
      lowest_score: lowestScore?.lowest_score || 0,
      most_attempted_quiz: mostAttemptedQuiz,
      most_difficult_topics: mostDifficultTopics,
      most_popular_subjects: mostPopularSubjects,
      active_students: activeStudents.count
    };
  }

  async getTrends() {
    const [dailyAttempts] = await pool.execute(`
      SELECT DATE(started_at) as date, COUNT(*) as count
      FROM quiz_attempts
      WHERE started_at >= NOW() - INTERVAL 30 DAY
      GROUP BY DATE(started_at)
      ORDER BY date ASC
    `);

    const [dailyRegistrations] = await pool.execute(`
      SELECT DATE(created_at) as date, COUNT(*) as count
      FROM users
      WHERE created_at >= NOW() - INTERVAL 30 DAY
      GROUP BY DATE(created_at)
      ORDER BY date ASC
    `);

    return {
      daily_attempts: dailyAttempts,
      daily_registrations: dailyRegistrations
    };
  }
}

export default new AnalyticsService();
