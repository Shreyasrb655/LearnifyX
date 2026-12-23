import { body } from 'express-validator';
import { listAtMost } from '../middleware/bodyLimits.js';

export const createQuizValidator = [
  body('topic_id').isInt().withMessage('topic_id must be an integer'),
  body('title').isString().isLength({ min: 2, max: 300 }).withMessage('title must be between 2 and 300 characters'),
  body('description').optional().isString(),
  body('difficulty').isIn(['BEGINNER', 'INTERMEDIATE', 'ADVANCED']).withMessage('difficulty must be BEGINNER, INTERMEDIATE, or ADVANCED'),
  body('time_limit').isInt({ min: 30 }).withMessage('time_limit must be an integer at least 30'),
  body('total_questions').optional().isInt().withMessage('total_questions must be an integer')
];

export const updateQuizValidator = [
  body('topic_id').optional().isInt().withMessage('topic_id must be an integer'),
  body('title').optional().isString().isLength({ min: 2, max: 300 }).withMessage('title must be between 2 and 300 characters'),
  body('description').optional().isString(),
  body('difficulty').optional().isIn(['BEGINNER', 'INTERMEDIATE', 'ADVANCED']).withMessage('difficulty must be BEGINNER, INTERMEDIATE, or ADVANCED'),
  body('time_limit').optional().isInt({ min: 30 }).withMessage('time_limit must be an integer at least 30'),
  body('total_questions').optional().isInt().withMessage('total_questions must be an integer')
];

export const submitQuizValidator = [
  listAtMost('answers', 200, 'A quiz hand-in has at most 200 answers.'),
  body('answers').isArray().withMessage('answers must be an array'),
  body('answers.*.question_id').isInt().withMessage('question_id must be an integer'),
  body('answers.*.selected_option').isIn(['A', 'B', 'C', 'D']).withMessage('selected_option must be one of A, B, C, D'),
  body('answers.*.time_taken').optional().isInt().withMessage('time_taken must be an integer')
];
