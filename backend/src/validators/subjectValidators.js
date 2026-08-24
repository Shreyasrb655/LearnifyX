import { body } from 'express-validator';

export const createSubjectValidator = [
  body('name')
    .trim()
    .notEmpty().withMessage('Subject name is required')
    .isLength({ min: 2, max: 200 }).withMessage('Name must be 2-200 characters'),
  body('description')
    .optional()
    .isString().withMessage('Description must be a string'),
  body('thumbnail')
    .optional()
    .isString().withMessage('Thumbnail must be a string'),
];

export const updateSubjectValidator = [
  body('name')
    .optional()
    .trim()
    .isLength({ min: 2, max: 200 }).withMessage('Name must be 2-200 characters'),
  body('description')
    .optional()
    .isString().withMessage('Description must be a string'),
  body('thumbnail')
    .optional()
    .isString().withMessage('Thumbnail must be a string'),
];
