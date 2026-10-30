import pool from '../config/database.js';

// Topic tests live in assessment_attempts (quiz_attempts is the legacy flow). Synthetic students are included.
const COMPLETED_TOPIC_TESTS = "SELECT COUNT(*) as count FROM assessment_attempts WHERE kind = 'topic' AND status = 'completed'";
const DIFFICULT_BELOW_PCT = 60;

class AnalyticsService {
  async getOverview() {
    const [[students]] = await pool.execute('SELECT COUNT(*) as count FROM users WHERE role = ?', ['STUDENT']);
    const [[subjects]] = await pool.execute('SELECT COUNT(*) as count FROM subjects');
    const [[topics]] = await pool.execute('SELECT COUNT(*) as count FROM topics');
    const [[quizzes]] = await pool.execute('SELECT COUNT(*) as count FROM quizzes');
    const [[resources]] = await pool.execute('SELECT COUNT(*) as count FROM learning_resources');
    const [[quizAttempts]] = await pool.execute(COMPLETED_TOPIC_TESTS);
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

    // Ranked on the diagnostic score, students' first sight of a topic. Topic-test averages all sit at 60%+ because
    // retakes lift them, and mastery_score averages would count unassessed rows as 0.
    const [difficultTopics] = await pool.execute(`
      SELECT t.id, t.name, AVG(m.evaluation_score) as avg_score
      FROM topic_mastery m
      JOIN topics t ON t.id = m.topic_id
      WHERE m.evaluation_score IS NOT NULL
      GROUP BY t.id, t.name
      HAVING avg_score < ?
      ORDER BY avg_score ASC
      LIMIT 5
    `, [DIFFICULT_BELOW_PCT]);

    const [popularResources] = await pool.execute(`
      SELECT r.id, r.title, r.resource_type as type, COUNT(c.id) as completions
      FROM resource_completions c
      JOIN learning_resources r ON r.id = c.resource_id
      GROUP BY r.id, r.title, r.resource_type
      ORDER BY completions DESC
      LIMIT 5
    `);

    return {
      difficult_topics: difficultTopics,
      popular_resources: popularResources,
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

    const [activeStudentsList] = await pool.execute(`
      SELECT u.id, u.name, u.email, COUNT(a.id) as quizzes_taken, AVG(a.score_pct) as avg_score
      FROM users u
      JOIN assessment_attempts a ON a.user_id = u.id
      WHERE u.role = 'STUDENT' AND a.kind = 'topic' AND a.status = 'completed'
      GROUP BY u.id, u.name, u.email
      ORDER BY quizzes_taken DESC, avg_score DESC
      LIMIT 10
    `);

    return {
      active_students: activeStudentsList,
      daily_attempts: dailyAttempts,
      daily_registrations: dailyRegistrations
    };
  }
}

export default new AnalyticsService();
