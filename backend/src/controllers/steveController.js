import pool from '../config/database.js';
import { catchAsync } from '../utils/catchAsync.js';
import { ApiResponse } from '../utils/ApiResponse.js';
import { ApiError } from '../utils/ApiError.js';
import { askSteve, knowledgeToBrief, knowledgeToContext, lessonToContext, onlyCurrentTopics } from '../services/steveService.js';
import { assessmentService } from '../services/assessmentService.js';
import { ktState } from '../services/ktRequests.js';
import { ktStateOrFallback } from '../services/ktStateStore.js';
import { eligibleTopics } from '../services/roadmapService.js';

// Personalizing is a nice-to-have, so a slow ML service must not hold up the reply.
const KNOWLEDGE_TIMEOUT_MS = 2500;

async function getPublishedLesson(topicId) {
  const [[lesson]] = await pool.execute(
    `SELECT title, summary, sections, worked_examples, key_points
     FROM lessons WHERE topic_id = ? AND is_published = 1`,
    [topicId]
  );
  if (!lesson) throw ApiError.notFound('Steve has no lesson for this topic yet');
  return lesson;
}

/**
 * The student's knowledge state from the Progress Report's service.
 * The ML service also lists topics answered in an earlier branch or semester; Steve names current ones only.
 * While the ML service sleeps he knows the saved state, as the pages do.
 * null during a running test (no coaching mid-test) and on ANY failure, so Steve answers as usual.
 */
async function getKnowledgeState(user) {
  if (user.role !== 'STUDENT') return null;
  try {
    if (await assessmentService.hasActiveAttempt(user.id)) return null;
    const [state, current] = await Promise.all([
      ktStateOrFallback(user.id, () => ktState(user.id, { timeoutMs: KNOWLEDGE_TIMEOUT_MS })), eligibleTopics(user.id)]);
    return onlyCurrentTopics(state, current.map((t) => t.topic_id));
  } catch (err) {
    console.warn(`Steve: no student context: ${err?.message ?? err}`);
    return null;
  }
}

// With topic_id: grounded in that topic's lesson. Without: general study-buddy chat.
export const chat = catchAsync(async (req, res) => {
  const { topic_id, message, history = [] } = req.body;
  const lesson = topic_id ? await getPublishedLesson(topic_id) : null;
  const { text, modelUsed } = await askSteve({
    groundingContext: lesson ? lessonToContext(lesson) : '',
    studentContext: knowledgeToContext(await getKnowledgeState(req.user)),
    history,
    userMessage: message,
    profile: 'chat',
  });
  ApiResponse.success(res, { reply: text, modelUsed }, 'Steve replied');
});

// Facts for the lesson opener. No AI call: it runs on every lesson open.
export const brief = catchAsync(async (req, res) => {
  const state = await getKnowledgeState(req.user);
  ApiResponse.success(res, knowledgeToBrief(state, Number(req.query.topic_id)), 'Steve brief');
});

export const hint = catchAsync(async (req, res) => {
  const { question_id, message } = req.body;
  // The answer key is deliberately not selected, so it can never reach the model.
  const [[question]] = await pool.execute(
    'SELECT topic_id, qtype, prompt, options, is_evaluation FROM assessment_questions WHERE id = ? AND is_active = 1',
    [question_id]
  );
  if (!question) throw ApiError.notFound('Question not found');
  // The evaluation is a diagnostic: no help on its questions.
  if (question.is_evaluation) throw ApiError.forbidden('Hints are off during the evaluation');
  const lesson = await getPublishedLesson(question.topic_id);

  const options = typeof question.options === 'string' ? JSON.parse(question.options) : question.options;
  const questionText = [
    `Question (${question.qtype}): ${question.prompt}`,
    ...(options ?? []).map((o) => `${o.key}. ${o.text}`),
  ].join('\n');

  const { text, modelUsed } = await askSteve({
    groundingContext: lessonToContext(lesson),
    userMessage:
      `The learner is working on this test question and wants a HINT:\n\n${questionText}\n\n` +
      (message ? `The learner says: "${message}"\n\n` : '') +
      'Give a short hint only. Do NOT state the answer, the correct option letter, or the final value. ' +
      'Point them to the idea in the lesson that will help them work it out themselves.',
    profile: 'hint',
  });
  ApiResponse.success(res, { hint: text, modelUsed }, 'Steve hint');
});
