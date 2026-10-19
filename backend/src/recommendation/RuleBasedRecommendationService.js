import pool from '../config/database.js';
import { ApiError } from '../utils/ApiError.js';
import { RecommendationService } from './RecommendationService.js';

export class RuleBasedRecommendationService extends RecommendationService {
  async generateRecommendations(userId) {
    // 1. Get all topics and the student's performance on them (if any)
    const [topicPerformance] = await pool.execute(
      `SELECT 
        t.id as topic_id,
        t.name as topic_name,
        AVG(qa.percentage) as average_score,
        COUNT(qa.id) as attempt_count
       FROM topics t
       LEFT JOIN quizzes q ON q.topic_id = t.id
       LEFT JOIN quiz_attempts qa ON qa.quiz_id = q.id AND qa.user_id = ? AND qa.completed_at IS NOT NULL
       GROUP BY t.id, t.name`,
      [userId]
    );

    // 2. Clear old non-dismissed recommendations
    await pool.execute(
      `DELETE FROM recommendations WHERE user_id = ? AND is_dismissed = 0`,
      [userId]
    );

    // 2b. Fetch previously dismissed recommendations to prevent regeneration
    const [dismissedRows] = await pool.execute(
      `SELECT topic_id, resource_id FROM recommendations WHERE user_id = ? AND is_dismissed = 1`,
      [userId]
    );
    const dismissedSet = new Set(dismissedRows.map(r => `${r.topic_id}-${r.resource_id}`));

    const newRecommendations = [];

    // 3. Pre-fetch all learning resources to avoid N+1 query problem
    const [allResources] = await pool.execute(
      `SELECT id, title, difficulty, topic_id FROM learning_resources`
    );
    const resourceLookup = {};
    for (const r of allResources) {
      if (!resourceLookup[r.topic_id]) resourceLookup[r.topic_id] = {};
      resourceLookup[r.topic_id][r.difficulty] = r;
      if (!resourceLookup[r.topic_id]['FALLBACK']) resourceLookup[r.topic_id]['FALLBACK'] = r;
    }

    // 4. Evaluate each topic
    for (const perf of topicPerformance) {
      let avgScore = perf.average_score !== null ? parseFloat(perf.average_score) : null;
      
      let intentDifficulty = 'BEGINNER';
      let basePriority = 0;
      let studentStatus = '';

      if (avgScore === null) {
        intentDifficulty = 'BEGINNER';
        studentStatus = 'UNATTEMPTED';
        basePriority = 90;
      } else if (avgScore < 50) {
        intentDifficulty = 'BEGINNER';
        studentStatus = 'WEAK';
        basePriority = 100 - avgScore;
      } else if (avgScore >= 50 && avgScore < 75) {
        intentDifficulty = 'INTERMEDIATE';
        studentStatus = 'GOOD';
        basePriority = 50 - (avgScore - 50);
      } else {
        intentDifficulty = 'ADVANCED';
        studentStatus = 'STRONG';
        basePriority = 25 - (avgScore - 75);
      }

      let isFallback = false;
      let actualResource = resourceLookup[perf.topic_id]?.[intentDifficulty];
      
      if (!actualResource) {
        actualResource = resourceLookup[perf.topic_id]?.['FALLBACK'];
        isFallback = true;
      }

      if (actualResource) {
        // Skip if the user has already dismissed this exact resource recommendation
        if (dismissedSet.has(`${perf.topic_id}-${actualResource.id}`)) {
          continue;
        }
        
        const actualDiff = actualResource.difficulty;
        let finalReason = '';

        if (studentStatus === 'UNATTEMPTED') {
          if (actualDiff === 'BEGINNER') finalReason = 'New topic! Start with beginner fundamentals.';
          else if (actualDiff === 'INTERMEDIATE') finalReason = 'New topic! Dive into intermediate material (Beginner unavailable).';
          else finalReason = 'New topic! Advanced preview (Beginner unavailable).';
        } else if (studentStatus === 'WEAK') {
          if (actualDiff === 'BEGINNER') finalReason = 'Score below 50% - review fundamentals.';
          else if (actualDiff === 'INTERMEDIATE') finalReason = 'Score below 50% - try this intermediate guide (Beginner unavailable).';
          else finalReason = 'Score below 50% - advanced material (Beginner unavailable).';
        } else if (studentStatus === 'GOOD') {
          if (actualDiff === 'INTERMEDIATE') finalReason = 'Good progress - try intermediate content.';
          else if (actualDiff === 'BEGINNER') finalReason = 'Good progress - review some beginner concepts.';
          else finalReason = 'Good progress - try this advanced challenge.';
        } else if (studentStatus === 'STRONG') {
          if (actualDiff === 'ADVANCED') finalReason = 'Strong performance - challenge yourself.';
          else if (actualDiff === 'INTERMEDIATE') finalReason = 'Strong performance - review intermediate topics.';
          else finalReason = 'Strong performance - quick beginner review.';
        }

        newRecommendations.push({
          user_id: userId,
          topic_id: perf.topic_id,
          resource_id: actualResource.id,
          type: studentStatus === 'WEAK' ? 'WEAK_TOPIC' : (studentStatus === 'UNATTEMPTED' ? 'CONTINUE_LEARNING' : 'RESOURCE'),
          reason: finalReason,
          priority: isFallback ? basePriority - 5 : basePriority
        });
      }
    }

    // 5. Prioritize (sort descending by priority)
    newRecommendations.sort((a, b) => b.priority - a.priority);

    // BACKEND DECISION: Cap to Top 8 recommendations
    const topRecommendations = newRecommendations.slice(0, 8);

    // 6. Insert recommendations
    for (const rec of topRecommendations) {
      await pool.execute(
        `INSERT INTO recommendations (user_id, topic_id, resource_id, recommendation_type, reason, priority)
         VALUES (?, ?, ?, ?, ?, ?)`,
        [rec.user_id, rec.topic_id, rec.resource_id, rec.type, rec.reason, rec.priority]
      );
    }

    return topRecommendations;
  }

  async getRecommendations(userId) {
    const [recommendations] = await pool.execute(
      `SELECT r.*, t.name as topic_name, lr.title as resource_title, lr.resource_type, lr.difficulty, lr.duration, lr.resource_url
       FROM recommendations r
       LEFT JOIN topics t ON r.topic_id = t.id
       LEFT JOIN learning_resources lr ON r.resource_id = lr.id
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
