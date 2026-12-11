import pool from '../config/database.js';
import { bandOf, evaluationStart } from './personalise/profileRules.js';

// Final pass A2: one rule for "a topic whose only evidence is the evaluation". Such a topic shows the
// evaluation's starting level everywhere (evaluation result, dashboard, roadmap, topic page, admin pages),
// and knowledge tracing takes over once the student has any other graded answer on it (a topic test).
// The ML service applies the same rule with the same query (ml-service/app/kt/starts.py).
//
// Per (student, topic): the evaluation score (topic_mastery.evaluation_score, the share of the answered
// tasks right), how many tasks of the latest accepted evaluation were answered on the topic (`items`) and
// how many were fully right, and how many other graded answers KT has on it (`other`, class tests excluded,
// as KT excludes them).
const STARTS_SQL = `
SELECT tm.user_id, tm.topic_id, tm.evaluation_score,
       COALESCE(e.n, 0) AS items, COALESCE(e.c, 0) AS correct, COALESCE(o.n, 0) AS other
  FROM topic_mastery tm
  LEFT JOIN (
    SELECT at.user_id, a.topic_id, COUNT(*) AS n, SUM(CASE WHEN a.is_correct = 1 THEN 1 ELSE 0 END) AS c
      FROM assessment_answers a
      JOIN assessment_attempts at ON at.id = a.attempt_id
      JOIN (SELECT user_id, MAX(id) AS id FROM assessment_attempts
             WHERE kind = 'evaluation' AND status = 'completed' AND user_id IN (?) GROUP BY user_id) le ON le.id = at.id
     WHERE a.response IS NOT NULL
     GROUP BY at.user_id, a.topic_id) e ON e.user_id = tm.user_id AND e.topic_id = tm.topic_id
  LEFT JOIN (
    SELECT at.user_id, a.topic_id, COUNT(*) AS n
      FROM assessment_answers a
      JOIN assessment_attempts at ON at.id = a.attempt_id
     WHERE at.status = 'completed' AND at.kind NOT IN ('evaluation', 'class_test') AND a.is_correct IS NOT NULL AND at.user_id IN (?)
     GROUP BY at.user_id, a.topic_id) o ON o.user_id = tm.user_id AND o.topic_id = tm.topic_id
 WHERE tm.evaluation_score IS NOT NULL AND tm.user_id IN (?)`;

const r1 = (v) => Math.round(v * 10) / 10;

/** { knowledge, level } a topic starts at from its evaluation score and answered task count. */
export function startFrom(evaluationScore, items) {
  const knowledge = r1(evaluationStart(evaluationScore, items));
  return { knowledge, level: bandOf(knowledge) };
}

/** Map(userId -> Map(topicId -> { knowledge, level, score, items, correct })) for topics still on the evaluation. */
export async function evaluationStartsFor(userIds, conn = pool) {
  const ids = [...new Set(userIds.map(Number))].filter((n) => Number.isInteger(n) && n > 0);
  const out = new Map();
  if (!ids.length) return out;
  const [rows] = await conn.query(STARTS_SQL, [ids, ids, ids]);
  for (const r of rows) {
    if (Number(r.items) < 1 || Number(r.other) > 0) continue;
    const u = Number(r.user_id);
    if (!out.has(u)) out.set(u, new Map());
    out.get(u).set(Number(r.topic_id), {
      ...startFrom(Number(r.evaluation_score), Number(r.items)),
      score: Number(r.evaluation_score), items: Number(r.items), correct: Number(r.correct),
    });
  }
  return out;
}

/** Map(topicId -> start) for one student. */
export async function evaluationStartsOf(userId, conn = pool) {
  return (await evaluationStartsFor([userId], conn)).get(Number(userId)) ?? new Map();
}
