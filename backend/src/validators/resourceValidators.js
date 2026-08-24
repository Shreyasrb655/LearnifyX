import { body } from 'express-validator';

export const createResourceValidator = [
  body('topic_id').isInt().withMessage('topic_id is required and must be an integer'),
  body('title').isString().isLength({ min: 2, max: 300 }).withMessage('Title must be between 2 and 300 characters'),
  body('description').optional().isString(),
  body('resource_type').isIn(['VIDEO', 'ARTICLE', 'PDF', 'NOTES', 'OTHER']).withMessage('Invalid resource type'),
  body('resource_url').isString().withMessage('resource_url is required'),
  body('thumbnail').optional().isString(),
  body('difficulty').optional().isIn(['BEGINNER', 'INTERMEDIATE', 'ADVANCED']),
  body('duration').optional().isInt()
];

export const updateResourceValidator = [
  body('topic_id').optional().isInt(),
  body('title').optional().isString().isLength({ min: 2, max: 300 }),
  body('description').optional().isString(),
  body('resource_type').optional().isIn(['VIDEO', 'ARTICLE', 'PDF', 'NOTES', 'OTHER']),
  body('resource_url').optional().isString(),
  body('thumbnail').optional().isString(),
  body('difficulty').optional().isIn(['BEGINNER', 'INTERMEDIATE', 'ADVANCED']),
  body('duration').optional().isInt()
];
