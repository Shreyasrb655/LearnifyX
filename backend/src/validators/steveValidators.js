import { body, query } from 'express-validator';
import { listAtMost } from '../middleware/bodyLimits.js';

export const steveChatValidator = [
  listAtMost('history', 50, 'history must be an array of at most 50 messages'),
  body('topic_id').optional({ values: 'null' }).isInt({ min: 1 }).withMessage('topic_id must be a positive integer'),
  body('message').isString().trim().isLength({ min: 1, max: 2000 }).withMessage('message must be between 1 and 2000 characters'),
  body('history').optional().isArray({ max: 50 }).withMessage('history must be an array'),
  body('history.*.role').optional().isIn(['user', 'assistant', 'model']).withMessage('history role must be user, assistant or model'),
  body('history.*.text').optional().isString().isLength({ max: 4000 }).withMessage('history text must be a string')
];

export const steveBriefValidator = [
  query('topic_id').isInt({ min: 1 }).toInt().withMessage('topic_id must be a positive integer')
];

export const steveHintValidator = [
  body('question_id').isInt({ min: 1 }).withMessage('question_id must be a positive integer'),
  body('message').optional().isString().trim().isLength({ max: 2000 }).withMessage('message must be at most 2000 characters')
];
