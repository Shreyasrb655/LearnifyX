import { body } from 'express-validator';

export const createTopicValidator = [
  body('subject_id').isInt().withMessage('subject_id is required and must be an integer'),
  body('name').isString().isLength({ min: 2, max: 200 }).withMessage('Name must be between 2 and 200 characters'),
  body('description').optional().isString(),
  body('difficulty').optional().isIn(['BEGINNER', 'INTERMEDIATE', 'ADVANCED']).withMessage('Difficulty must be BEGINNER, INTERMEDIATE, or ADVANCED'),
  body('order_index').optional().isInt().withMessage('order_index must be an integer')
];

export const updateTopicValidator = [
  body('subject_id').optional().isInt(),
  body('name').optional().isString().isLength({ min: 2, max: 200 }),
  body('description').optional().isString(),
  body('difficulty').optional().isIn(['BEGINNER', 'INTERMEDIATE', 'ADVANCED']),
  body('order_index').optional().isInt()
];
