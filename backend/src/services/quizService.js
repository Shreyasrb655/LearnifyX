import pool from '../config/database.js';
import { ApiError } from '../utils/ApiError.js';
import { env } from '../config/environment.js';
import { sqlInt } from '../utils/sqlInt.js';

export const quizService = {
  getByTopic: async (topicId, userId) => {
    let query = 'SELECT q.* FROM quizzes q';
    let params = [];
    if (topicId) {
      query += ' WHERE q.topic_id = ?';
      params.push(topicId);
    }
    
    if (userId) {
      // final-pass B11: aggregated in a derived table, so ONLY_FULL_GROUP_BY passes on any server.
      query = `SELECT q.*, COALESCE(qa.attempt_count, 0) AS attempt_count, qa.best_score FROM quizzes q
        LEFT JOIN (SELECT quiz_id, COUNT(*) AS attempt_count, MAX(score) AS best_score FROM quiz_attempts WHERE user_id = ? GROUP BY quiz_id) qa ON qa.quiz_id = q.id`;
      params = [userId];
      if (topicId) {
        query += ' WHERE q.topic_id = ?';
        params.push(topicId);
      }
    }
    
    const [rows] = await pool.execute(query, params);
    return rows;
  },

  getById: async (id) => {
    const [quizzes] = await pool.execute('SELECT * FROM quizzes WHERE id = ?', [id]);
    if (quizzes.length === 0) throw new ApiError(404, 'Quiz not found');
    const quiz = quizzes[0];
    
    const [questions] = await pool.execute(
      'SELECT id, quiz_id, question_text, option_a, option_b, option_c, option_d, difficulty FROM questions WHERE quiz_id = ?',
      [id]
    );
    quiz.questions = questions;
    return quiz;
  },

  getByIdFull: async (id) => {
    const [quizzes] = await pool.execute('SELECT * FROM quizzes WHERE id = ?', [id]);
    if (quizzes.length === 0) throw new ApiError(404, 'Quiz not found');
    const quiz = quizzes[0];
    
    const [questions] = await pool.execute('SELECT * FROM questions WHERE quiz_id = ?', [id]);
    quiz.questions = questions;
    return quiz;
  },

  startQuiz: async (userId, quizId) => {
    const [quizzes] = await pool.execute('SELECT id FROM quizzes WHERE id = ?', [quizId]);
    if (quizzes.length === 0) throw new ApiError(404, 'Quiz not found');
    
    const [attempts] = await pool.execute('SELECT COUNT(*) as count FROM quiz_attempts WHERE user_id = ? AND quiz_id = ?', [userId, quizId]);
    const attemptNumber = attempts[0].count + 1;
    
    const [result] = await pool.execute(
      'INSERT INTO quiz_attempts (user_id, quiz_id, attempt_number, started_at) VALUES (?, ?, ?, NOW())',
      [userId, quizId, attemptNumber]
    );
    
    const [newAttempt] = await pool.execute('SELECT id, started_at FROM quiz_attempts WHERE id = ?', [result.insertId]);
    return newAttempt[0];
  },

  submitQuiz: async (userId, quizId, attemptId, answers) => {
    const [attempts] = await pool.execute('SELECT * FROM quiz_attempts WHERE id = ? AND user_id = ? AND quiz_id = ?', [attemptId, userId, quizId]);
    if (attempts.length === 0) throw new ApiError(404, 'Quiz attempt not found or invalid');
    const attempt = attempts[0];
    if (attempt.completed_at) throw new ApiError(400, 'Quiz attempt already completed');

    const [quizzes] = await pool.execute('SELECT time_limit, topic_id FROM quizzes WHERE id = ?', [quizId]);
    if (quizzes.length === 0) throw new ApiError(404, 'Quiz not found');
    const quiz = quizzes[0];
    
    const timeLimit = quiz.time_limit;
    const graceSeconds = env.QUIZ_TIMER_GRACE_SECONDS || 10;
    
    const [[{ actual_duration }]] = await pool.execute('SELECT TIMESTAMPDIFF(SECOND, started_at, NOW()) as actual_duration FROM quiz_attempts WHERE id = ?', [attemptId]);
    
    if (actual_duration > timeLimit + graceSeconds) {
      throw new ApiError(400, 'Quiz time limit exceeded');
    }

    const [questions] = await pool.execute('SELECT id, correct_option FROM questions WHERE quiz_id = ?', [quizId]);
    const questionsMap = questions.reduce((acc, q) => {
      acc[q.id] = q.correct_option;
      return acc;
    }, {});

    let correctAnswersCount = 0;
    
    for (const ans of answers) {
      const correctOption = questionsMap[ans.question_id];
      const isCorrect = correctOption === ans.selected_option;
      if (isCorrect) correctAnswersCount++;
      
      await pool.execute(
        'INSERT INTO quiz_answers (attempt_id, question_id, selected_option, is_correct, time_taken) VALUES (?, ?, ?, ?, ?)',
        [attemptId, ans.question_id, ans.selected_option, isCorrect, ans.time_taken || 0]
      );
    }

    const totalQuestions = questions.length;
    const wrongAnswersCount = totalQuestions - correctAnswersCount;
    const score = correctAnswersCount;
    const percentage = totalQuestions > 0 ? (correctAnswersCount / totalQuestions) * 100 : 0;

    await pool.execute(
      'UPDATE quiz_attempts SET completed_at = NOW(), score = ?, percentage = ?, correct_answers = ?, wrong_answers = ?, total_questions = ? WHERE id = ?',
      [score, percentage, correctAnswersCount, wrongAnswersCount, totalQuestions, attemptId]
    );

    const [progress] = await pool.execute('SELECT id, quizzes_completed, average_score FROM learning_progress WHERE user_id = ? AND topic_id = ?', [userId, quiz.topic_id]);
    if (progress.length > 0) {
      const p = progress[0];
      const newCompleted = p.quizzes_completed + 1;
      const newAvgScore = ((p.average_score * p.quizzes_completed) + percentage) / newCompleted;
      await pool.execute('UPDATE learning_progress SET quizzes_completed = ?, average_score = ? WHERE id = ?', [newCompleted, newAvgScore, p.id]);
    } else {
      await pool.execute('INSERT INTO learning_progress (user_id, topic_id, quizzes_completed, average_score) VALUES (?, ?, ?, ?)', [userId, quiz.topic_id, 1, percentage]);
    }

    const [finalAttempt] = await pool.execute('SELECT * FROM quiz_attempts WHERE id = ?', [attemptId]);
    return finalAttempt[0];
  },

  getAttemptResult: async (attemptId, userId) => {
    const [attempts] = await pool.execute('SELECT * FROM quiz_attempts WHERE id = ? AND user_id = ?', [attemptId, userId]);
    if (attempts.length === 0) throw new ApiError(404, 'Quiz attempt not found');
    const attempt = attempts[0];
    
    const [answers] = await pool.execute(`
      SELECT qa.*, q.question_text, q.option_a, q.option_b, q.option_c, q.option_d, q.correct_option, q.explanation
      FROM quiz_answers qa
      JOIN questions q ON qa.question_id = q.id
      WHERE qa.attempt_id = ?
    `, [attemptId]);
    
    attempt.answers = answers;
    return attempt;
  },

  getHistory: async (userId, page = 1, limit = 10) => {
    const offset = (page - 1) * limit;
    const [rows] = await pool.execute(`
      SELECT qa.*, q.title as quiz_title, t.name as topic_name, s.name as subject_name
      FROM quiz_attempts qa
      JOIN quizzes q ON qa.quiz_id = q.id
      JOIN topics t ON q.topic_id = t.id
      JOIN subjects s ON t.subject_id = s.id
      WHERE qa.user_id = ?
      ORDER BY qa.started_at DESC
      LIMIT ${sqlInt(limit, { min: 1, max: 500, fallback: 10 })} OFFSET ${sqlInt(offset)}
    `, [userId]);
    
    const [countRows] = await pool.execute('SELECT COUNT(*) as total FROM quiz_attempts WHERE user_id = ?', [userId]);
    
    return {
      data: rows,
      total: countRows[0].total,
      page: parseInt(page, 10),
      limit: parseInt(limit, 10)
    };
  },

  create: async (data) => {
    const { topic_id, title, description, difficulty, time_limit, total_questions } = data;
    const [result] = await pool.execute(
      'INSERT INTO quizzes (topic_id, title, description, difficulty, time_limit, total_questions) VALUES (?, ?, ?, ?, ?, ?)',
      [topic_id, title, description || null, difficulty, time_limit, total_questions || 0]
    );
    const [newQuiz] = await pool.execute('SELECT * FROM quizzes WHERE id = ?', [result.insertId]);
    return newQuiz[0];
  },

  update: async (id, data) => {
    const updates = [];
    const params = [];
    for (const [key, value] of Object.entries(data)) {
      if (value !== undefined) {
        updates.push(`${key} = ?`);
        params.push(value);
      }
    }
    if (updates.length === 0) return true;
    params.push(id);
    await pool.execute(`UPDATE quizzes SET ${updates.join(', ')} WHERE id = ?`, params);
    const [updated] = await pool.execute('SELECT * FROM quizzes WHERE id = ?', [id]);
    return updated[0];
  },

  delete: async (id) => {
    await pool.execute('DELETE FROM quizzes WHERE id = ?', [id]);
    return true;
  },

  createQuestion: async (data) => {
    const { quiz_id, question_text, option_a, option_b, option_c, option_d, correct_option, difficulty, explanation } = data;
    const [result] = await pool.execute(
      'INSERT INTO questions (quiz_id, question_text, option_a, option_b, option_c, option_d, correct_option, difficulty, explanation) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
      [quiz_id, question_text, option_a, option_b, option_c, option_d, correct_option, difficulty || 'MEDIUM', explanation || null]
    );
    await pool.execute('UPDATE quizzes SET total_questions = total_questions + 1 WHERE id = ?', [quiz_id]);
    const [newQuestion] = await pool.execute('SELECT * FROM questions WHERE id = ?', [result.insertId]);
    return newQuestion[0];
  },

  updateQuestion: async (id, data) => {
    const updates = [];
    const params = [];
    for (const [key, value] of Object.entries(data)) {
      if (value !== undefined && key !== 'quiz_id') {
        updates.push(`${key} = ?`);
        params.push(value);
      }
    }
    if (updates.length === 0) return true;
    params.push(id);
    await pool.execute(`UPDATE questions SET ${updates.join(', ')} WHERE id = ?`, params);
    const [updated] = await pool.execute('SELECT * FROM questions WHERE id = ?', [id]);
    return updated[0];
  },

  deleteQuestion: async (id) => {
    const [q] = await pool.execute('SELECT quiz_id FROM questions WHERE id = ?', [id]);
    if (q.length > 0) {
      await pool.execute('DELETE FROM questions WHERE id = ?', [id]);
      await pool.execute('UPDATE quizzes SET total_questions = total_questions - 1 WHERE id = ?', [q[0].quiz_id]);
    }
    return true;
  },

  getQuestions: async (quizId) => {
    const [questions] = await pool.execute('SELECT * FROM questions WHERE quiz_id = ?', [quizId]);
    return questions;
  }
};
