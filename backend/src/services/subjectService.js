import pool from '../config/database.js';
import { ApiError } from '../utils/ApiError.js';

export const subjectService = {
  /**
   * Get all subjects with topic count and optional user progress.
   */
  async getAll(userId = null) {
    // final-pass B11: a counted subquery, not "s.* ... GROUP BY s.id", so it passes ONLY_FULL_GROUP_BY
    // on any server (local MariaDB refused it with that mode on).
    let query = `
      SELECT s.*, (SELECT COUNT(*) FROM topics t WHERE t.subject_id = s.id) AS topic_count
      FROM subjects s
      ORDER BY s.name
    `;

    const [subjects] = await pool.execute(query);

    if (userId) {
      // Attach average progress per subject for this user
      const [progress] = await pool.execute(
        `SELECT t.subject_id,
                COALESCE(AVG(lp.completion_percentage), 0) as avg_completion,
                COALESCE(AVG(lp.average_score), 0) as avg_score
         FROM topics t
         LEFT JOIN learning_progress lp ON lp.topic_id = t.id AND lp.user_id = ?
         GROUP BY t.subject_id`,
        [userId]
      );

      const progressMap = {};
      for (const p of progress) {
        progressMap[p.subject_id] = {
          avg_completion: Math.round(parseFloat(p.avg_completion) * 100) / 100,
          avg_score: Math.round(parseFloat(p.avg_score) * 100) / 100,
        };
      }

      return subjects.map((s) => ({
        ...s,
        progress: progressMap[s.id] || { avg_completion: 0, avg_score: 0 },
      }));
    }

    return subjects;
  },

  /**
   * Get the subjects for a branch + semester selection.
   * Semesters 1-2 are stored per cycle (semester IS NULL); 3-8 per semester (cycle IS NULL).
   */
  async getBySelection({ branch, semester, cycle }) {
    const [subjects] = semester <= 2
      ? await pool.execute(
          `SELECT id, name, is_elective FROM subjects
           WHERE branch = ? AND semester IS NULL AND cycle = ?
           ORDER BY is_elective, name`,
          [branch, cycle]
        )
      : await pool.execute(
          `SELECT id, name, is_elective FROM subjects
           WHERE branch = ? AND semester = ? AND cycle IS NULL
           ORDER BY is_elective, name`,
          [branch, semester]
        );

    return subjects;
  },

  /**
   * The student's own subjects (their branch + semester, or cycle for sem 1-2), each with its
   * topics and what content exists per topic. Mastery is joined client-side from /assessments/mastery.
   */
  async getMine(userId) {
    const [[user]] = await pool.execute('SELECT branch, semester, cycle FROM users WHERE id = ?', [userId]);
    if (!user?.branch || !user?.semester) {
      return { branch: user?.branch ?? null, semester: user?.semester ?? null, subjects: [] };
    }
    const subjects = await this.getBySelection(user);
    for (const s of subjects) s.topics = await this.topicsWithContent(s.id);
    return { branch: user.branch, semester: user.semester, subjects };
  },

  /**
   * One subject's header fields plus topicsWithContent.
   */
  async getWithTopics(id) {
    const [[subject]] = await pool.execute(
      'SELECT id, name, description, branch, semester FROM subjects WHERE id = ?', [id]
    );
    if (!subject) throw ApiError.notFound('Subject not found');
    subject.topics = await this.topicsWithContent(id);
    return subject;
  },

  /**
   * A subject's topics with has_lesson (a published lesson exists) and question_count (active
   * assessment questions, i.e. whether a topic test can start).
   */
  async topicsWithContent(subjectId) {
    const [topics] = await pool.execute(
      `SELECT t.id, t.name, t.description, t.difficulty, t.order_index,
              EXISTS (SELECT 1 FROM lessons l WHERE l.topic_id = t.id AND l.is_published = 1) AS has_lesson,
              (SELECT COUNT(*) FROM assessment_questions q WHERE q.topic_id = t.id AND q.is_active = 1 AND q.is_evaluation = 0 AND q.qtype = 'task' AND q.task_verified = 1) AS question_count
       FROM topics t WHERE t.subject_id = ?
       ORDER BY t.order_index, t.id`,
      [subjectId]
    );
    return topics.map((t) => ({ ...t, has_lesson: Boolean(t.has_lesson), question_count: Number(t.question_count) }));
  },

  /**
   * Get a subject by ID with its topics and optional user progress.
   */
  async getById(id, userId = null) {
    const [subjects] = await pool.execute(
      'SELECT * FROM subjects WHERE id = ?', [id]
    );

    if (subjects.length === 0) {
      throw ApiError.notFound('Subject not found');
    }

    const subject = subjects[0];

    // Get topics
    let topicQuery = 'SELECT * FROM topics WHERE subject_id = ? ORDER BY order_index';
    const [topics] = await pool.execute(topicQuery, [id]);

    if (userId) {
      const [progress] = await pool.execute(
        `SELECT topic_id, completion_percentage, average_score, resources_completed, quizzes_completed
         FROM learning_progress WHERE user_id = ? AND topic_id IN (
           SELECT id FROM topics WHERE subject_id = ?
         )`,
        [userId, id]
      );

      const progressMap = {};
      for (const p of progress) {
        progressMap[p.topic_id] = p;
      }

      subject.topics = topics.map((t) => ({
        ...t,
        progress: progressMap[t.id] || null,
      }));
    } else {
      subject.topics = topics;
    }

    return subject;
  },

  /**
   * Create a new subject.
   */
  async create({ name, description, thumbnail }) {
    const [result] = await pool.execute(
      'INSERT INTO subjects (name, description, thumbnail) VALUES (?, ?, ?)',
      [name, description || null, thumbnail || null]
    );

    const [subjects] = await pool.execute(
      'SELECT * FROM subjects WHERE id = ?', [result.insertId]
    );

    return subjects[0];
  },

  /**
   * Update a subject.
   */
  async update(id, data) {
    const [existing] = await pool.execute(
      'SELECT id FROM subjects WHERE id = ?', [id]
    );

    if (existing.length === 0) {
      throw ApiError.notFound('Subject not found');
    }

    const fields = [];
    const values = [];

    if (data.name !== undefined) { fields.push('name = ?'); values.push(data.name); }
    if (data.description !== undefined) { fields.push('description = ?'); values.push(data.description); }
    if (data.thumbnail !== undefined) { fields.push('thumbnail = ?'); values.push(data.thumbnail); }

    if (fields.length === 0) {
      throw ApiError.badRequest('No fields to update');
    }

    values.push(id);
    await pool.execute(
      `UPDATE subjects SET ${fields.join(', ')} WHERE id = ?`,
      values
    );

    const [subjects] = await pool.execute('SELECT * FROM subjects WHERE id = ?', [id]);
    return subjects[0];
  },

  /**
   * Delete a subject.
   */
  async delete(id) {
    const [existing] = await pool.execute('SELECT id FROM subjects WHERE id = ?', [id]);
    if (existing.length === 0) {
      throw ApiError.notFound('Subject not found');
    }

    await pool.execute('DELETE FROM subjects WHERE id = ?', [id]);
    return { id };
  },
};
