import { body, param } from 'express-validator';
import { listAtMost } from '../middleware/bodyLimits.js';
import { responseProblem } from '../tasks/logic/limits.js';
import { validSelfReport } from '../tasks/logic/selfReport.js';
import { ApiError } from '../utils/ApiError.js';

export const attemptIdParamValidator = [
  param('attemptId').isInt({ min: 1 }).withMessage('attemptId must be a positive integer').toInt()
];

export const topicIdParamValidator = [
  param('topicId').isInt({ min: 1 }).withMessage('topicId must be a positive integer').toInt()
];

export const topicTestPoolValidator = [
  body('pool').optional({ values: 'null' }).isIn(['standard', 'visual']).withMessage('pool must be standard or visual')
];

const MAX_ANSWERS = 100;
/** The size and shape of the answers, before anything looks at each of them. The student's page shows this message. */
const answersInBounds = (req, res, next) => {
  const answers = req.body?.answers;
  if (!Array.isArray(answers)) return next();
  const problem = answers.map((a) => responseProblem(a?.response)).find(Boolean);
  if (problem) throw ApiError.badRequest(problem);
  return next();
};

export const submitAttemptValidator = [
  listAtMost('answers', MAX_ANSWERS, `A hand-in has at most ${MAX_ANSWERS} answers.`),
  listAtMost('use_saved', MAX_ANSWERS, `use_saved has at most ${MAX_ANSWERS} questions.`),
  answersInBounds,
  body('answers').isArray({ max: MAX_ANSWERS }).withMessage('answers must be an array'),
  body('answers.*.question_id').isInt({ min: 1 }).withMessage('question_id must be a positive integer').toInt(),
  body('answers.*.time_taken').optional({ values: 'null' }).isInt({ min: 0 }).withMessage('time_taken must be a non-negative integer').toInt(),
  // The timer's hand-in: questions whose saved answer counts (liveTestService.withSaved).
  body('use_saved').custom((list) => list == null || (Array.isArray(list) && list.every((id) => Number.isInteger(id) && id > 0))).withMessage('use_saved must be a list of question ids'),
  // Phase 1C: "I don't know this yet". Exactly 'unsure' or nothing (a list holding it is refused too).
  body('answers').custom((list) => !Array.isArray(list) || list.every((a) => validSelfReport(a?.self_report))).withMessage("self_report must be 'unsure' or left out")
];
