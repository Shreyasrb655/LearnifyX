import { body } from 'express-validator';

export const createQuestionValidator = [
  body('quiz_id').isInt().withMessage('quiz_id must be an integer'),
  body('question_text').isString().isLength({ min: 5 }).withMessage('question_text must be at least 5 characters long'),
  body('option_a').isString().isLength({ min: 1 }).withMessage('option_a is required'),
  body('option_b').isString().isLength({ min: 1 }).withMessage('option_b is required'),
  body('option_c').isString().isLength({ min: 1 }).withMessage('option_c is required'),
  body('option_d').isString().isLength({ min: 1 }).withMessage('option_d is required'),
  body('correct_option').isIn(['A', 'B', 'C', 'D']).withMessage('correct_option must be one of A, B, C, D'),
  body('difficulty').optional().isIn(['EASY', 'MEDIUM', 'HARD']).withMessage('difficulty must be EASY, MEDIUM, or HARD'),
  body('explanation').optional().isString()
];

export const updateQuestionValidator = [
  body('quiz_id').optional().isInt().withMessage('quiz_id must be an integer'),
  body('question_text').optional().isString().isLength({ min: 5 }).withMessage('question_text must be at least 5 characters long'),
  body('option_a').optional().isString().isLength({ min: 1 }).withMessage('option_a is required'),
  body('option_b').optional().isString().isLength({ min: 1 }).withMessage('option_b is required'),
  body('option_c').optional().isString().isLength({ min: 1 }).withMessage('option_c is required'),
  body('option_d').optional().isString().isLength({ min: 1 }).withMessage('option_d is required'),
  body('correct_option').optional().isIn(['A', 'B', 'C', 'D']).withMessage('correct_option must be one of A, B, C, D'),
  body('difficulty').optional().isIn(['EASY', 'MEDIUM', 'HARD']).withMessage('difficulty must be EASY, MEDIUM, or HARD'),
  body('explanation').optional().isString()
];
