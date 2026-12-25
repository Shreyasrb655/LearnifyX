import pool from '../config/database.js';
import { ApiError } from '../utils/ApiError.js';

class TopicService {
  async getBySubject(subjectId, userId) {
    let query = `SELECT * FROM topics WHERE subject_id = ? ORDER BY order_index ASC`;
    const params = [subjectId];

    if (userId) {
      query = `
        SELECT t.*, lp.completion_percentage, lp.average_score, lp.resources_completed, lp.quizzes_completed, lp.last_accessed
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

  /**
   * A topic's published lesson plus the user's mastery for it. 404 unless a published lesson exists.
   */
  async getLesson(id, userId) {
    const [[topic]] = await pool.execute(
      `SELECT t.id, t.name, t.description, t.difficulty, t.order_index,
              s.id AS subject_id, s.name AS subject_name, s.branch, s.semester
       FROM topics t JOIN subjects s ON s.id = t.subject_id
       WHERE t.id = ?`,
      [id]
    );
    if (!topic) throw new ApiError(404, 'Topic not found');

    const [[lesson]] = await pool.execute(
      `SELECT title, summary, body_md, sections, worked_examples, key_points, steps, scene, approaches, source, version, updated_at
       FROM lessons WHERE topic_id = ? AND is_published = 1`,
      [id]
    );
    if (!lesson) throw new ApiError(404, 'No lesson is published for this topic yet');

    const [[mastery]] = await pool.execute(
      `SELECT state, mastery_score, evaluation_score, best_topic_test_score, last_topic_test_score,
              attempts_count, lesson_completed_at, updated_at
       FROM topic_mastery WHERE user_id = ? AND topic_id = ?`,
      [userId, id]
    );
    // Standard (text) and visual topic-test pools are counted apart; each is its own test.
    const [[{ questions, visual }]] = await pool.execute(
      `SELECT 0 AS questions, COUNT(*) AS visual FROM assessment_questions
       WHERE topic_id = ? AND is_active = 1 AND is_evaluation = 0 AND qtype = 'task' AND task_verified = 1`,
      [id]
    );

    const json = (v) => (typeof v === 'string' ? JSON.parse(v) : v) ?? [];
    const num = (v) => (v === null || v === undefined ? null : Number(v));
    return {
      topic,
      lesson: {
        ...lesson,
        sections: json(lesson.sections),
        worked_examples: json(lesson.worked_examples),
        key_points: json(lesson.key_points),
        // Lesson flow steps; null keeps the classic one-page lesson.
        steps: lesson.steps == null ? null : typeof lesson.steps === 'string' ? JSON.parse(lesson.steps) : lesson.steps,
        // Scene lesson (chapters + missions); null keeps the step flow / classic page.
        scene: lesson.scene == null ? null : typeof lesson.scene === 'string' ? JSON.parse(lesson.scene) : lesson.scene,
        // Phase 11 approach content + misconceptions; null = discovery only.
        approaches: lesson.approaches == null ? null : typeof lesson.approaches === 'string' ? JSON.parse(lesson.approaches) : lesson.approaches,
      },
      mastery: mastery
        ? {
            ...mastery,
            mastery_score: num(mastery.mastery_score),
            evaluation_score: num(mastery.evaluation_score),
            best_topic_test_score: num(mastery.best_topic_test_score),
            last_topic_test_score: num(mastery.last_topic_test_score),
          }
        : { state: 'unassessed', mastery_score: null, attempts_count: 0 },
      // question_count: the older text questions, which no test serves any more. Only the visual ones are a topic test.
      test: { question_count: Number(questions), visual_question_count: Number(visual) },
    };
  }
}

export default new TopicService();
