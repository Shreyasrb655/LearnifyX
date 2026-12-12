import pool from '../config/database.js';
import { ApiError } from '../utils/ApiError.js';
import { RecommendationService } from './RecommendationService.js';
import { evaluationStartsOf } from '../services/evaluationStarts.js';

const START_LABEL = { weak: 'Weak', developing: 'Developing', strong: 'Strong' };

export class RuleBasedRecommendationService extends RecommendationService {
  /**
   * Recommends topics from the student's own subjects (branch + semester, or cycle for sem 1-2)
   * that have a published lesson and are not yet assessed or still developing, least progressed
   * first. Weak topics are left out: the dashboard's "Topics to focus on" already lists them.
   * Phase 13 B: among topics with no topic test yet, the evaluation's starting level orders them
   * (weakest first) and the reason says so.
   */
  async generateRecommendations(userId) {
    const starts = await evaluationStartsOf(userId);
    const conn = await pool.getConnection();
    try {
      await conn.beginTransaction();
      const list = await this.rebuild(conn, userId, starts);
      await conn.commit();
      return list;
    } catch (err) {
      await conn.rollback();
      throw err;
    } finally {
      conn.release();
    }
  }

  // The lock on the student's row makes two pages opened at the same moment rebuild one after the other
  // (they used to insert the same topics several times).
  async rebuild(conn, userId, starts) {
    const [[user]] = await conn.execute('SELECT branch, semester, cycle FROM users WHERE id = ? FOR UPDATE', [userId]);

    // Clear old non-dismissed recommendations; dismissed ones stay so they aren't regenerated
    await conn.execute(
      `DELETE FROM recommendations WHERE user_id = ? AND is_dismissed = 0`,
      [userId]
    );
    if (!user?.branch || !user?.semester) return [];

    const [subjectFilter, subjectParams] = user.semester <= 2
      ? ['s.semester IS NULL AND s.cycle = ?', [user.cycle]]
      : ['s.semester = ? AND s.cycle IS NULL', [user.semester]];

    const [candidates] = await conn.execute(
      `SELECT t.id AS topic_id, s.name AS subject_name,
              tm.state, COALESCE(tm.mastery_score, 0) AS mastery_score, tm.evaluation_score
       FROM topics t
       JOIN subjects s ON s.id = t.subject_id
       LEFT JOIN topic_mastery tm ON tm.topic_id = t.id AND tm.user_id = ?
       WHERE s.branch = ? AND ${subjectFilter}
         AND EXISTS (SELECT 1 FROM lessons l WHERE l.topic_id = t.id AND l.is_published = 1)
         AND (tm.state IS NULL OR tm.state IN ('unassessed', 'developing'))
         AND NOT EXISTS (SELECT 1 FROM recommendations d
                         WHERE d.user_id = ? AND d.topic_id = t.id AND d.is_dismissed = 1)
       ORDER BY mastery_score ASC, COALESCE(tm.evaluation_score, 101) ASC, s.name, t.order_index, t.id
       LIMIT 6`,
      [userId, user.branch, ...subjectParams, userId]
    );

    const recommendations = candidates.map((c, i) => {
      const developing = c.state === 'developing';
      const start = !developing ? starts.get(Number(c.topic_id))?.level ?? null : null;
      return {
        user_id: userId,
        topic_id: c.topic_id,
        type: developing ? 'REVIEW' : 'CONTINUE_LEARNING',
        reason: developing
          ? 'Revisit the lesson, then retake the topic test.'
          : start
            ? `Starting level ${START_LABEL[start]}, from your evaluation test. Learn the lesson, then take the topic test.`
            : 'Learn the lesson, then take the topic test.',
        // Keeps the least-progressed-first order when read back
        priority: candidates.length - i,
      };
    });

    for (const rec of recommendations) {
      await conn.execute(
        `INSERT INTO recommendations (user_id, topic_id, resource_id, recommendation_type, reason, priority)
         VALUES (?, ?, NULL, ?, ?, ?)`,
        [rec.user_id, rec.topic_id, rec.type, rec.reason, rec.priority]
      );
    }

    return recommendations;
  }

  async getRecommendations(userId) {
    const [recommendations] = await pool.execute(
      `SELECT r.*, t.name AS topic_name, s.name AS subject_name,
              tm.state AS mastery_state, tm.mastery_score
       FROM recommendations r
       JOIN topics t ON r.topic_id = t.id
       JOIN subjects s ON s.id = t.subject_id
       LEFT JOIN topic_mastery tm ON tm.topic_id = r.topic_id AND tm.user_id = r.user_id
       WHERE r.user_id = ? AND r.is_dismissed = 0
       ORDER BY r.priority DESC`,
      [userId]
    );
    return recommendations;
  }

  async dismissRecommendation(recommendationId, userId) {
    const [result] = await pool.execute(
      `UPDATE recommendations 
       SET is_dismissed = 1 
       WHERE id = ? AND user_id = ?`,
      [recommendationId, userId]
    );

    if (result.affectedRows === 0) {
      throw new ApiError(404, 'Recommendation not found');
    }
    return true;
  }
}
