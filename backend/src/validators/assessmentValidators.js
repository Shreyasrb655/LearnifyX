import { body, param } from 'express-validator';

export const attemptIdParamValidator = [
  param('attemptId').isInt({ min: 1 }).withMessage('attemptId must be a positive integer').toInt()
];

export const topicIdParamValidator = [
  param('topicId').isInt({ min: 1 }).withMessage('topicId must be a positive integer').toInt()
];

export const topicTestPoolValidator = [
  body('pool').optional({ values: 'null' }).isIn(['standard', 'visual']).withMessage('pool must be standard or visual')
];

export const submitAttemptValidator = [
  body('answers').isArray({ max: 100 }).withMessage('answers must be an array'),
  body('answers.*.question_id').isInt({ min: 1 }).withMessage('question_id must be a positive integer').toInt(),
  body('answers.*.time_taken').optional({ values: 'null' }).isInt({ min: 0 }).withMessage('time_taken must be a non-negative integer').toInt()
];
