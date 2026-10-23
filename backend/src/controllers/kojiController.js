import pool from '../config/database.js';
import { catchAsync } from '../utils/catchAsync.js';
import { ApiResponse } from '../utils/ApiResponse.js';
import { ApiError } from '../utils/ApiError.js';
import { askKoji, lessonToContext } from '../services/kojiService.js';

async function getPublishedLesson(topicId) {
  const [[lesson]] = await pool.execute(
    `SELECT title, summary, sections, worked_examples, key_points
     FROM lessons WHERE topic_id = ? AND is_published = 1`,
    [topicId]
  );
  if (!lesson) throw ApiError.notFound('Koji has no lesson for this topic yet');
  return lesson;
}

export const chat = catchAsync(async (req, res) => {
  const { topic_id, message, history = [] } = req.body;
  const lesson = await getPublishedLesson(topic_id);
  const { text, modelUsed } = await askKoji({
    groundingContext: lessonToContext(lesson),
    history,
    userMessage: message,
    profile: 'chat',
  });
  ApiResponse.success(res, { reply: text, modelUsed }, 'Koji replied');
});

export const hint = catchAsync(async (req, res) => {
  const { question_id, message } = req.body;
  // The answer key is deliberately not selected, so it can never reach the model.
  const [[question]] = await pool.execute(
    'SELECT topic_id, qtype, prompt, options FROM assessment_questions WHERE id = ? AND is_active = 1',
    [question_id]
  );
  if (!question) throw ApiError.notFound('Question not found');
  const lesson = await getPublishedLesson(question.topic_id);

  const options = typeof question.options === 'string' ? JSON.parse(question.options) : question.options;
  const questionText = [
    `Question (${question.qtype}): ${question.prompt}`,
    ...(options ?? []).map((o) => `${o.key}. ${o.text}`),
  ].join('\n');

  const { text, modelUsed } = await askKoji({
    groundingContext: lessonToContext(lesson),
    userMessage:
      `The learner is working on this test question and wants a HINT:\n\n${questionText}\n\n` +
      (message ? `The learner says: "${message}"\n\n` : '') +
      'Give a short hint only. Do NOT state the answer, the correct option letter, or the final value. ' +
      'Point them to the idea in the lesson that will help them work it out themselves.',
    profile: 'hint',
  });
  ApiResponse.success(res, { hint: text, modelUsed }, 'Koji hint');
});
