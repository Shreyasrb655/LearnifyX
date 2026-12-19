import { body, query } from 'express-validator';
import { BRANCHES, CYCLES } from './authValidators.js';

export const createSubjectValidator = [
  body('name')
    .isString().withMessage('Subject name must be text')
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
    .isString().withMessage('Subject name must be text')
    .trim()
    .isLength({ min: 2, max: 200 }).withMessage('Name must be 2-200 characters'),
  body('description')
    .optional()
    .isString().withMessage('Description must be a string'),
  body('thumbnail')
    .optional()
    .isString().withMessage('Thumbnail must be a string'),
];

// Public lookup used during signup: subjects for a branch + semester (+ cycle for semesters 1-2).
export const subjectsBySelectionValidator = [
  query('branch')
    .trim()
    .notEmpty().withMessage('Branch is required').bail()
    .isIn(BRANCHES).withMessage(`Branch must be one of: ${BRANCHES.join(', ')}`),
  query('semester')
    .notEmpty().withMessage('Semester is required').bail()
    .isInt({ min: 1, max: 8 }).withMessage('Semester must be a whole number from 1 to 8')
    .toInt(),
  query('cycle')
    .custom((cycle, { req }) => {
      const semester = Number(req.query.semester);
      if (semester === 1 || semester === 2) {
        if (!cycle) throw new Error('Cycle is required for semesters 1 and 2');
        if (!CYCLES.includes(cycle)) throw new Error(`Cycle must be one of: ${CYCLES.join(', ')}`);
      }
      return true;
    }),
];
