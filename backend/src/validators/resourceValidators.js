import { body } from 'express-validator';

// Students open this link, so only web addresses are stored (never javascript: or data:).
const webLink = (chain) => chain.isString().isLength({ max: 1000 }).isURL({ protocols: ['http', 'https'], require_protocol: true, require_tld: false })
  .withMessage('resource_url must be a web address starting with http:// or https://');

export const createResourceValidator = [
  body('topic_id').isInt().withMessage('topic_id is required and must be an integer'),
  body('title').isString().isLength({ min: 2, max: 300 }).withMessage('Title must be between 2 and 300 characters'),
  body('description').optional().isString(),
  body('resource_type').isIn(['VIDEO', 'ARTICLE', 'PDF', 'NOTES', 'OTHER']).withMessage('Invalid resource type'),
  webLink(body('resource_url')),
  body('thumbnail').optional().isString(),
  body('difficulty').optional().isIn(['BEGINNER', 'INTERMEDIATE', 'ADVANCED']),
  body('duration').optional().isInt()
];

export const updateResourceValidator = [
  body('topic_id').optional().isInt(),
  body('title').optional().isString().isLength({ min: 2, max: 300 }),
  body('description').optional().isString(),
  body('resource_type').optional().isIn(['VIDEO', 'ARTICLE', 'PDF', 'NOTES', 'OTHER']),
  webLink(body('resource_url').optional()),
  body('thumbnail').optional().isString(),
  body('difficulty').optional().isIn(['BEGINNER', 'INTERMEDIATE', 'ADVANCED']),
  body('duration').optional().isInt()
];
