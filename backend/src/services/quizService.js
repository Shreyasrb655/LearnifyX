import pool from '../config/database.js';
import { ApiError } from '../utils/ApiError.js';
import { env } from '../config/environment.js';
import { paging } from '../utils/sqlInt.js';
import { parseId } from '../utils/idParams.js';

// The only columns a request may change: the keys become SQL, so nothing else is let through.
const QUIZ_FIELDS = ['topic_id', 'title', 'description', 'difficulty', 'time_limit', 'total_questions'];
const QUESTION_FIELDS = ['question_text', 'option_a', 'option_b', 'option_c', 'option_d', 'correct_option', 'difficulty', 'explanation'];
async function updateRow(table, fields, id, data, missing) {
  const keys = fields.filter((k) => data[k] !== undefined);
  if (keys.length) await pool.execute(`UPDATE ${table} SET ${keys.map((k) => `${k} = ?`).join(', ')} WHERE id = ?`, [...keys.map((k) => data[k]), id]);
  const [[row]] = await pool.execute(`SELECT * FROM ${table} WHERE id = ?`, [id]);
  if (!row) throw new ApiError(404, missing);
  return row;
}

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

  submitQuiz: async (userId, quizId, rawAttemptId, answers) => {
    const attemptId = parseId(rawAttemptId, 'attemptId');
    const conn = await pool.getConnection();
    try {
      await conn.beginTransaction();
      // The row lock makes a second submit of the same attempt wait, then find it completed.
      const [[attempt]] = await conn.execute(
        'SELECT completed_at, TIMESTAMPDIFF(SECOND, started_at, NOW()) AS seconds FROM quiz_attempts WHERE id = ? AND user_id = ? AND quiz_id = ? FOR UPDATE',
        [attemptId, userId, quizId]);
      if (!attempt) throw new ApiError(404, 'Quiz attempt not found or invalid');
      if (attempt.completed_at) throw new ApiError(400, 'Quiz attempt already completed');

      const [[quiz]] = await conn.execute('SELECT time_limit, topic_id FROM quizzes WHERE id = ?', [quizId]);
      if (attempt.seconds > quiz.time_limit + (env.QUIZ_TIMER_GRACE_SECONDS || 10)) throw new ApiError(400, 'Quiz time limit exceeded');

      const [questions] = await conn.execute('SELECT id, correct_option FROM questions WHERE quiz_id = ?', [quizId]);
      const key = new Map(questions.map((q) => [q.id, q.correct_option]));
      const ids = answers.map((a) => Number(a.question_id));
      if (ids.some((id) => !key.has(id))) throw new ApiError(400, 'An answer is for a question that is not in this quiz');
      if (new Set(ids).size !== ids.length) throw new ApiError(400, 'A question is answered twice');

      let correct = 0;
      for (const a of answers) {
        const isCorrect = key.get(Number(a.question_id)) === a.selected_option;
        if (isCorrect) correct += 1;
        await conn.execute(
          'INSERT INTO quiz_answers (attempt_id, question_id, selected_option, is_correct, time_taken) VALUES (?, ?, ?, ?, ?)',
          [attemptId, a.question_id, a.selected_option, isCorrect, a.time_taken || 0]);
      }

      const total = questions.length;
      const percentage = total > 0 ? (correct / total) * 100 : 0;
      await conn.execute(
        'UPDATE quiz_attempts SET completed_at = NOW(), score = ?, percentage = ?, correct_answers = ?, wrong_answers = ?, total_questions = ? WHERE id = ?',
        [correct, percentage, correct, total - correct, total, attemptId]);
      // average_score is assigned first: it uses the count from before this quiz.
      await conn.execute(
        `INSERT INTO learning_progress (user_id, topic_id, quizzes_completed, average_score) VALUES (?, ?, 1, ?)
         ON DUPLICATE KEY UPDATE average_score = (average_score * quizzes_completed + VALUES(average_score)) / (quizzes_completed + 1),
           quizzes_completed = quizzes_completed + 1`,
        [userId, quiz.topic_id, percentage]);
      await conn.commit();
    } catch (err) {
      await conn.rollback();
      throw err;
    } finally {
      conn.release();
    }
    const [[done]] = await pool.execute('SELECT * FROM quiz_attempts WHERE id = ?', [attemptId]);
    return done;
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

  getHistory: async (userId, rawPage, rawLimit) => {
    const { page, limit, offset } = paging(rawPage, rawLimit);
    const [rows] = await pool.execute(`
      SELECT qa.*, q.title as quiz_title, t.name as topic_name, s.name as subject_name
      FROM quiz_attempts qa
      JOIN quizzes q ON qa.quiz_id = q.id
      JOIN topics t ON q.topic_id = t.id
      JOIN subjects s ON t.subject_id = s.id
      WHERE qa.user_id = ?
      ORDER BY qa.started_at DESC, qa.id DESC
      LIMIT ${limit} OFFSET ${offset}
    `, [userId]);
    
    const [countRows] = await pool.execute('SELECT COUNT(*) as total FROM quiz_attempts WHERE user_id = ?', [userId]);
    
    return {
      data: rows,
      total: countRows[0].total,
      page,
      limit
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

  update: (id, data) => updateRow('quizzes', QUIZ_FIELDS, id, data, 'Quiz not found'),

  delete: async (id) => {
    const [r] = await pool.execute('DELETE FROM quizzes WHERE id = ?', [id]);
    if (r.affectedRows === 0) throw new ApiError(404, 'Quiz not found');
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

  updateQuestion: (id, data) => updateRow('questions', QUESTION_FIELDS, id, data, 'Question not found'),

  deleteQuestion: async (id) => {
    const [q] = await pool.execute('SELECT quiz_id FROM questions WHERE id = ?', [id]);
    if (q.length === 0) throw new ApiError(404, 'Question not found');
    await pool.execute('DELETE FROM questions WHERE id = ?', [id]);
    await pool.execute('UPDATE quizzes SET total_questions = GREATEST(total_questions - 1, 0) WHERE id = ?', [q[0].quiz_id]);
    return true;
  },

  getQuestions: async (quizId) => {
    const [questions] = await pool.execute('SELECT * FROM questions WHERE quiz_id = ?', [quizId]);
    return questions;
  }
};
